const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

const {
  computeSnoozeUntil,
  deriveReminderState,
  getDayBoundsInTimeZone,
} = require("../utils/reminders");

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const hasLiveDb = Boolean(process.env.MONGO_URI && process.env.JWT_SECRET);

describe("Reminder lifecycle, snooze & timezone utilities (offline)", () => {
  it("categorizes Overdue, Due Today, Upcoming, Snoozed, Completed & Dismissed in Asia/Kolkata and America/New_York", () => {
    // 2026-06-15T20:00:00Z = 2026-06-16 01:30 IST (already June 16 in Kolkata!)
    //                       = 2026-06-15 16:00 EDT (still June 15 in New York!)
    const now = new Date("2026-06-15T20:00:00.000Z");
    const istBounds = getDayBoundsInTimeZone(now, "Asia/Kolkata");
    const nyBounds = getDayBoundsInTimeZone(now, "America/New_York");
    assert.equal(istBounds.todayKey, "2026-06-16");
    assert.equal(nyBounds.todayKey, "2026-06-15");

    const rem = {
      status: "Pending",
      priority: "High",
      dueAt: new Date("2026-06-15T16:00:00.000Z"), // June 15 21:30 IST / June 15 12:00 EDT
      snoozedUntil: null,
    };
    assert.equal(deriveReminderState(rem, now, "Asia/Kolkata").displayState, "Overdue");
    assert.equal(deriveReminderState(rem, now, "America/New_York").displayState, "Due Today");

    const snoozed = { ...rem, snoozedUntil: new Date("2026-06-16T04:00:00.000Z") };
    assert.equal(deriveReminderState(snoozed, now, "Asia/Kolkata").displayState, "Snoozed");

    const completed = { ...rem, status: "Completed" };
    assert.equal(deriveReminderState(completed, now, "Asia/Kolkata").displayState, "Completed");

    const dismissed = { ...rem, status: "Dismissed" };
    assert.equal(deriveReminderState(dismissed, now, "Asia/Kolkata").displayState, "Dismissed");
  });

  it("computes Tomorrow snooze at 09:00 local time across DST boundaries", () => {
    // 2026-03-07 15:00 EST -> tomorrow is 2026-03-08 (DST spring-forward day in NY!) 09:00 EDT = 13:00Z
    const beforeSpring = new Date("2026-03-07T20:00:00.000Z");
    const nyTomorrow = computeSnoozeUntil({
      preset: "tomorrow",
      timezone: "America/New_York",
      now: beforeSpring,
    });
    assert.equal(nyTomorrow.valid, true);
    assert.equal(nyTomorrow.date.toISOString(), "2026-03-08T13:00:00.000Z");

    // Asia/Kolkata tomorrow 09:00 IST = 03:30Z
    const istNow = new Date("2026-06-15T19:00:00.000Z"); // already June 16 00:30 IST
    const istTomorrow = computeSnoozeUntil({
      preset: "tomorrow",
      timezone: "Asia/Kolkata",
      now: istNow,
    });
    assert.equal(istTomorrow.valid, true);
    assert.equal(istTomorrow.date.toISOString(), "2026-06-17T03:30:00.000Z");

    // Custom past snooze rejected
    const pastCustom = computeSnoozeUntil({
      preset: "custom",
      customDate: "2020-01-01",
      customTime: "09:00",
      timezone: "UTC",
      now: istNow,
    });
    assert.equal(pastCustom.valid, false);
  });
});

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair] = raw.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      const name = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      if (!val) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }
  get(name) {
    return this.cookies.get(name) || null;
  }
  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }
}

describe(
  "Reminders, auto-sync, notifications, isolation & cascade delete integration",
  { skip: !hasLiveDb ? "MONGO_URI or JWT_SECRET not configured" : false },
  () => {
    let httpServer;
    let baseUrl;
    const runId = Date.now();
    const userAEmail = `rem-a-${runId}@example.com`;
    const userBEmail = `rem-b-${runId}@example.com`;
    const password = "ReminderTestPassword!2026";
    const createdUserIds = [];

    const req = async (jar, method, urlPath, { body, skipCsrf = false } = {}) => {
      const headers = {};
      if (jar && jar.header()) headers.Cookie = jar.header();
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (!skipCsrf && jar && ["POST", "PATCH", "DELETE"].includes(method) && jar.get("ct_csrf")) {
        headers["X-CSRF-Token"] = jar.get("ct_csrf");
      }
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (jar) jar.capture(res);
      return { status: res.status, json: await res.json(), headers: res.headers };
    };

    before(async () => {
      await mongoose.connect(process.env.MONGO_URI);
      const { Reminder } = require("../models/Reminder");
      const { Notification } = require("../models/Notification");
      const { Interview } = require("../models/Interview");
      const { StatusHistory } = require("../models/StatusHistory");
      await Promise.all([Reminder.init(), Notification.init(), Interview.init(), StatusHistory.init()]);
      const { createApp } = require("../server");
      const app = createApp({ serveClient: false });
      await new Promise((resolve) => {
        httpServer = app.listen(0, "127.0.0.1", () => {
          baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
          resolve();
        });
      });
    });

    after(async () => {
      const userObjIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
      if (userObjIds.length > 0) {
        await mongoose.connection.collection("notifications").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("reminders").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("interviews").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("status_history").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("job_applications").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("refresh_sessions").deleteMany({ user: { $in: userObjIds } });
        await mongoose.connection.collection("users").deleteMany({ _id: { $in: userObjIds } });
      }
      if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
      await mongoose.connection.close();
    });

    it("enforces authentication and CSRF on reminder and notification endpoints", async () => {
      const fakeId = "507f1f77bcf86cd799439011";
      assert.equal((await req(new CookieJar(), "GET", "/api/reminders")).status, 401);
      assert.equal((await req(new CookieJar(), "GET", "/api/reminders/summary")).status, 401);
      assert.equal((await req(new CookieJar(), "GET", "/api/notifications")).status, 401);
      assert.equal(
        (await req(new CookieJar(), "POST", "/api/reminders", { body: {}, skipCsrf: true })).status,
        403
      );
      assert.equal(
        (await req(new CookieJar(), "POST", "/api/notifications/reconcile", { skipCsrf: true })).status,
        403
      );
      assert.equal(
        (await req(new CookieJar(), "PATCH", `/api/reminders/${fakeId}/complete`, { body: {}, skipCsrf: true })).status,
        403
      );
    });

    it("handles standalone/linked CRUD, concurrency, snooze, auto-follow-up & interview sync, notifications, isolation, and cascade delete", async () => {
      const jarA = new CookieJar();
      await req(jarA, "GET", "/api/auth/csrf");
      const regA = await req(jarA, "POST", "/api/auth/register", {
        body: { name: "Reminder A", email: userAEmail, password },
      });
      createdUserIds.push(regA.json.data.user.id);

      const jarB = new CookieJar();
      await req(jarB, "GET", "/api/auth/csrf");
      const regB = await req(jarB, "POST", "/api/auth/register", {
        body: { name: "Reminder B", email: userBEmail, password },
      });
      createdUserIds.push(regB.json.data.user.id);

      // 1. Standalone reminder (2 days ago — within 90-day retention window)
      const twoDaysAgoKey = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
      const pastRem = await req(jarA, "POST", "/api/reminders", {
        body: {
          title: "Send portfolio link",
          type: "Recruiter Follow-up",
          priority: "High",
          date: twoDaysAgoKey,
          time: "09:00",
          timezone: "Asia/Kolkata",
        },
      });
      assert.equal(pastRem.status, 201);
      assert.ok(pastRem.headers.get("cache-control")?.includes("no-store"));
      assert.ok(pastRem.json.warnings.some((w) => w.code === "PAST_DUE"));
      const remId = pastRem.json.data._id;
      const originalDueAt = pastRem.json.data.dueAt;

      // Cross-user read/update/delete return 404
      assert.equal((await req(jarB, "GET", `/api/reminders/${remId}`)).status, 404);
      assert.equal(
        (await req(jarB, "PATCH", `/api/reminders/${remId}`, { body: { title: "Hack", expectedVersion: 0 } })).status,
        404
      );
      assert.equal((await req(jarB, "DELETE", `/api/reminders/${remId}`)).status, 404);

      // Missing expectedVersion rejected with 400
      assert.equal(
        (await req(jarA, "PATCH", `/api/reminders/${remId}`, { body: { title: "No guard" } })).status,
        400
      );
      assert.equal(
        (await req(jarA, "PATCH", `/api/reminders/${remId}/complete`, { body: { action: "complete" } })).status,
        400
      );
      assert.equal(
        (await req(jarA, "PATCH", `/api/reminders/${remId}/snooze`, { body: { preset: "1h" } })).status,
        400
      );

      // Snooze preserves original dueAt and increments version
      const snoozeRes = await req(jarA, "PATCH", `/api/reminders/${remId}/snooze`, {
        body: { preset: "1h", timezone: "Asia/Kolkata", expectedVersion: 0 },
      });
      assert.equal(snoozeRes.status, 200);
      assert.equal(snoozeRes.json.data.dueAt, originalDueAt);
      assert.equal(snoozeRes.json.data.displayState, "Snoozed");
      assert.equal(snoozeRes.json.data.version, 1);

      // Stale version returns 409
      assert.equal(
        (await req(jarA, "PATCH", `/api/reminders/${remId}/complete`, { body: { action: "complete", expectedVersion: 0 } })).status,
        409
      );

      // Complete & reopen
      const doneRes = await req(jarA, "PATCH", `/api/reminders/${remId}/complete`, {
        body: { action: "complete", expectedVersion: 1 },
      });
      assert.equal(doneRes.status, 200);
      assert.equal(doneRes.json.data.status, "Completed");

      const reopenRes = await req(jarA, "PATCH", `/api/reminders/${remId}/complete`, {
        body: { action: "reopen", expectedVersion: 2 },
      });
      assert.equal(reopenRes.status, 200);
      assert.equal(reopenRes.json.data.status, "Pending");

      // Concurrent notification reconciliation creates exactly ONE notification (no duplicates!)
      const [rec1, rec2] = await Promise.all([
        req(jarA, "POST", "/api/notifications/reconcile"),
        req(jarA, "POST", "/api/notifications/reconcile"),
      ]);
      assert.equal(rec1.status, 200);
      assert.equal(rec2.status, 200);
      const notifs = await req(jarA, "GET", "/api/notifications");
      assert.equal(notifs.status, 200);
      assert.equal(notifs.json.data.unreadCount, 1);
      const notifId = notifs.json.data.items[0]._id;

      // Cross-user notification mark-read returns 404
      assert.equal((await req(jarB, "PATCH", `/api/notifications/${notifId}/read`)).status, 404);
      const readRes = await req(jarA, "PATCH", `/api/notifications/${notifId}/read`);
      assert.equal(readRes.status, 200);
      assert.equal(readRes.json.data.unreadCount, 0);

      // 2. Application follow-up auto-sync (single source of truth)
      const appRes = await req(jarA, "POST", "/api/applications", {
        body: {
          company: "SyncCorp",
          role: "Senior Eng",
          status: "Applied",
          workMode: "Remote",
          nextFollowUpDate: "2028-06-10",
        },
      });
      assert.equal(appRes.status, 201);
      const appId = appRes.json.data._id;

      // Cross-user cannot link reminder to User A's app
      assert.equal(
        (
          await req(jarB, "POST", "/api/reminders", {
            body: { title: "Cross", application: appId, date: "2028-06-01", time: "09:00", timezone: "UTC" },
          })
        ).status,
        404
      );

      let appRems = await req(jarA, "GET", `/api/reminders?application=${appId}`);
      assert.equal(appRems.json.pagination.total, 1);
      const followUpRem = appRems.json.data[0];
      assert.equal(followUpRem.source, "application_followup");

      // Completing follow-up reminder does NOT mutate JobApplication.nextFollowUpDate,
      // AND excludes that settled follow-up from Dashboard & Analytics counts
      const statsBefore = await req(jarA, "GET", "/api/applications/stats");
      assert.equal(statsBefore.json.data.upcomingFollowUps, 1);

      await req(jarA, "PATCH", `/api/reminders/${followUpRem._id}/complete`, {
        body: { action: "complete", expectedVersion: followUpRem.version },
      });
      const appAfterComplete = await req(jarA, "GET", `/api/applications/${appId}`);
      assert.ok(appAfterComplete.json.data.nextFollowUpDate);

      const statsAfter = await req(jarA, "GET", "/api/applications/stats");
      assert.equal(statsAfter.json.data.upcomingFollowUps, 0);
      const analyticsAfter = await req(jarA, "GET", "/api/applications/analytics");
      assert.equal(analyticsAfter.json.data.followUps.upcomingCount, 0);

      // Reconciling again preserves user's completion (same sourceDateKey)
      await req(jarA, "POST", "/api/reminders/reconcile");
      assert.equal((await req(jarA, "GET", `/api/reminders/${followUpRem._id}`)).json.data.status, "Completed");

      // Changing nextFollowUpDate reopens & updates reminder AND restores Dashboard count
      await req(jarA, "PATCH", `/api/applications/${appId}`, {
        body: { nextFollowUpDate: "2028-06-20" },
      });
      const updatedFollowUp = (await req(jarA, "GET", `/api/reminders/${followUpRem._id}`)).json.data;
      assert.equal(updatedFollowUp.status, "Pending");
      assert.equal(updatedFollowUp.sourceDateKey, "2028-06-20");
      assert.equal(updatedFollowUp.dueAt, "2028-06-20T09:00:00.000Z"); // 09:00 UTC date-only convention
      const statsRestored = await req(jarA, "GET", "/api/applications/stats");
      assert.equal(statsRestored.json.data.upcomingFollowUps, 1);

      // Closing application (Rejected) dismisses pending auto-reminder
      await req(jarA, "PATCH", `/api/applications/${appId}/status`, {
        body: { status: "Rejected", expectedStatus: "Applied" },
      });
      assert.equal((await req(jarA, "GET", `/api/reminders/${followUpRem._id}`)).json.data.status, "Dismissed");

      // Reopening application restores reminder to Pending
      await req(jarA, "PATCH", `/api/applications/${appId}/status`, {
        body: { status: "Interview", expectedStatus: "Rejected" },
      });
      assert.equal((await req(jarA, "GET", `/api/reminders/${followUpRem._id}`)).json.data.status, "Pending");

      // 3. Interview auto-reminders (24h prep + 1h reminder)
      const ivRes = await req(jarA, "POST", "/api/interviews", {
        body: {
          application: appId,
          title: "System Design",
          roundNumber: 2,
          interviewType: "System Design",
          date: "2028-07-15",
          startTime: "15:00",
          endTime: "16:00",
          timezone: "UTC",
          meetingMode: "Online",
        },
      });
      assert.equal(ivRes.status, 201);
      const ivId = ivRes.json.data._id;

      // Cross-record consistency check: app + mismatched interview rejected
      const app2Res = await req(jarA, "POST", "/api/applications", {
        body: { company: "OtherCo", role: "Dev", status: "Saved", workMode: "Hybrid" },
      });
      const app2Id = app2Res.json.data._id;
      assert.equal(
        (
          await req(jarA, "POST", "/api/reminders", {
            body: {
              title: "Mismatch",
              application: app2Id,
              interview: ivId,
              date: "2028-07-10",
              time: "09:00",
              timezone: "UTC",
            },
          })
        ).status,
        400
      );

      let ivRems = await req(jarA, "GET", `/api/reminders?interview=${ivId}`);
      assert.equal(ivRems.json.pagination.total, 2); // 24h prep + 1h reminder

      // Rescheduling interview updates both reminders
      await req(jarA, "PATCH", `/api/interviews/${ivId}`, {
        body: { date: "2028-07-20", startTime: "15:00", endTime: "16:00", timezone: "UTC", expectedVersion: 0 },
      });
      ivRems = await req(jarA, "GET", `/api/reminders?interview=${ivId}`);
      assert.ok(ivRems.json.data.every((r) => r.dueAt.startsWith("2028-07-")));

      // Cancelling interview dismisses both reminders
      await req(jarA, "PATCH", `/api/interviews/${ivId}`, {
        body: { status: "Cancelled", expectedVersion: 1 },
      });
      ivRems = await req(jarA, "GET", `/api/reminders?interview=${ivId}`);
      assert.ok(ivRems.json.data.every((r) => r.status === "Dismissed"));

      // Deleting application atomically cascade-deletes interviews, reminders & notifications
      const delApp = await req(jarA, "DELETE", `/api/applications/${appId}`);
      assert.equal(delApp.status, 200);
      assert.equal(
        await mongoose.connection.collection("reminders").countDocuments({ application: new mongoose.Types.ObjectId(appId) }),
        0
      );
      assert.equal(
        await mongoose.connection.collection("interviews").countDocuments({ _id: new mongoose.Types.ObjectId(ivId) }),
        0
      );

      // Summary endpoint reports accurate counts & smart suggestions
      const summary = await req(jarA, "GET", "/api/reminders/summary?tz=Asia/Kolkata");
      assert.equal(summary.status, 200);
      assert.equal(summary.json.data.counts.overdue, 1);

      // 4. 90-day retention: reminder older than 90 days stays Overdue in summary,
      // but reconciliation does NOT repeatedly recreate an expired notification
      const oldRem = await req(jarA, "POST", "/api/reminders", {
        body: {
          title: "Ancient overdue task",
          type: "Custom",
          priority: "Low",
          date: "2020-05-01",
          time: "09:00",
          timezone: "UTC",
        },
      });
      const oldRemId = oldRem.json.data._id;
      await req(jarA, "POST", "/api/notifications/reconcile");
      await req(jarA, "POST", "/api/notifications/reconcile");
      assert.equal(
        await mongoose.connection.collection("notifications").countDocuments({
          reminder: new mongoose.Types.ObjectId(oldRemId),
        }),
        0,
        "Expired (>90d) reminders must not recreate pruned notifications"
      );
      const summaryWithOld = await req(jarA, "GET", "/api/reminders/summary?tz=UTC");
      assert.equal(summaryWithOld.json.data.counts.overdue, 2);

      // 5. Legacy application concurrent backfill creates exactly ONE reminder
      const legacyInsert = await mongoose.connection.collection("job_applications").insertOne({
        owner: new mongoose.Types.ObjectId(regA.json.data.user.id),
        company: "LegacyFollowCo",
        role: "Backend Dev",
        status: "Applied",
        workMode: "Remote",
        nextFollowUpDate: new Date("2028-08-01T00:00:00.000Z"),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await Promise.all([
        req(jarA, "POST", "/api/reminders/reconcile"),
        req(jarA, "POST", "/api/reminders/reconcile"),
      ]);
      assert.equal(
        await mongoose.connection.collection("reminders").countDocuments({
          application: legacyInsert.insertedId,
        }),
        1,
        "Concurrent legacy backfill must produce exactly one reminder"
      );

      // Deleting standalone reminder removes its notification too
      await req(jarA, "DELETE", `/api/reminders/${remId}`);
      assert.equal(
        await mongoose.connection.collection("notifications").countDocuments({ reminder: new mongoose.Types.ObjectId(remId) }),
        0
      );
    });
  }
);

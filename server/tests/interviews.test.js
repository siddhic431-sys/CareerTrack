const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

const {
  isValidTimeZone,
  zonedDateTimeToUtc,
  getTimeZoneOffsetMinutes,
} = require("../utils/timezone");
const { validateCreateInterview } = require("../middleware/validateInterview");

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const hasLiveDb = Boolean(process.env.MONGO_URI && process.env.JWT_SECRET);

const runMiddleware = (middleware, body) =>
  new Promise((resolve) => {
    const req = { body, params: {}, query: {} };
    let statusCode = null;
    let jsonPayload = null;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        jsonPayload = payload;
        resolve({ passed: false, status: statusCode, json: jsonPayload, req });
        return this;
      },
    };
    middleware(req, res, (err) => {
      if (err) {
        resolve({ passed: false, error: err, status: err.statusCode || 500, req });
      } else {
        resolve({ passed: true, req });
      }
    });
  });

describe("Timezone utilities & DST handling (offline)", () => {
  it("validates IANA timezone identifiers", () => {
    assert.equal(isValidTimeZone("Asia/Kolkata"), true);
    assert.equal(isValidTimeZone("America/New_York"), true);
    assert.equal(isValidTimeZone("UTC"), true);
    assert.equal(isValidTimeZone("Mars/Olympus_Mons"), false);
    assert.equal(isValidTimeZone(""), false);
    assert.equal(isValidTimeZone(null), false);
  });

  it("converts Asia/Kolkata (UTC+05:30) local time accurately to UTC", () => {
    const result = zonedDateTimeToUtc({
      dateStr: "2026-06-15",
      timeStr: "10:30",
      timeZone: "Asia/Kolkata",
    });
    assert.equal(result.valid, true);
    assert.equal(result.isAmbiguous, false);
    assert.equal(result.date.toISOString(), "2026-06-15T05:00:00.000Z");
    assert.equal(getTimeZoneOffsetMinutes(result.date, "Asia/Kolkata"), 330);
  });

  it("rejects nonexistent local times during America/New_York DST spring-forward", () => {
    // 2026-03-08: clocks spring forward from 02:00 EST to 03:00 EDT in New York
    const result = zonedDateTimeToUtc({
      dateStr: "2026-03-08",
      timeStr: "02:30",
      timeZone: "America/New_York",
    });
    assert.equal(result.valid, false);
    assert.equal(result.reason, "nonexistent");
  });

  it("detects ambiguous local times during America/New_York DST fall-back", () => {
    // 2026-11-01: clocks fall back from 02:00 EDT to 01:00 EST in New York
    const earlier = zonedDateTimeToUtc({
      dateStr: "2026-11-01",
      timeStr: "01:30",
      timeZone: "America/New_York",
      resolveAmbiguous: "earlier",
    });
    const later = zonedDateTimeToUtc({
      dateStr: "2026-11-01",
      timeStr: "01:30",
      timeZone: "America/New_York",
      resolveAmbiguous: "later",
    });
    assert.equal(earlier.valid, true);
    assert.equal(earlier.isAmbiguous, true);
    assert.equal(earlier.date.toISOString(), "2026-11-01T05:30:00.000Z"); // EDT (UTC-4)
    assert.equal(later.valid, true);
    assert.equal(later.isAmbiguous, true);
    assert.equal(later.date.toISOString(), "2026-11-01T06:30:00.000Z"); // EST (UTC-5)
  });

  it("validates create interview payloads and strips disallowed fields", async () => {
    const validAppId = "507f1f77bcf86cd799439011";

    // Reject javascript: meetingUrl
    const badUrl = await runMiddleware(validateCreateInterview, {
      application: validAppId,
      title: "Screen",
      date: "2027-01-10",
      startTime: "10:00",
      endTime: "11:00",
      timezone: "Asia/Kolkata",
      meetingMode: "Online",
      meetingUrl: "javascript:alert(1)",
    });
    assert.equal(badUrl.passed, false);
    assert.equal(badUrl.status, 400);

    // Reject end time <= start time
    const badRange = await runMiddleware(validateCreateInterview, {
      application: validAppId,
      title: "Screen",
      date: "2027-01-10",
      startTime: "11:00",
      endTime: "10:00",
      timezone: "UTC",
    });
    assert.equal(badRange.passed, false);
    assert.equal(badRange.status, 400);

    // Reject spring-forward nonexistent DST time
    const badDst = await runMiddleware(validateCreateInterview, {
      application: validAppId,
      title: "DST Test",
      date: "2026-03-08",
      startTime: "02:30",
      endTime: "03:30",
      timezone: "America/New_York",
    });
    assert.equal(badDst.passed, false);
    assert.equal(badDst.status, 400);

    // Accept valid payload & strip owner/mass-assignment fields
    const ok = await runMiddleware(validateCreateInterview, {
      application: validAppId,
      title: "Technical Round",
      date: "2027-01-10",
      startTime: "10:00",
      endTime: "11:00",
      timezone: "Asia/Kolkata",
      owner: "507f1f77bcf86cd799439099",
      meetingMode: "Online",
      meetingUrl: "https://meet.example.com/room-1",
    });
    assert.equal(ok.passed, true);
    assert.equal(ok.req.sanitizedBody.owner, undefined);
    assert.equal(ok.req.sanitizedBody.startAt.toISOString(), "2027-01-10T04:30:00.000Z");
    assert.equal(ok.req.sanitizedBody.endAt.toISOString(), "2027-01-10T05:30:00.000Z");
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
  "Interviews API integration, isolation & atomic cascade delete",
  { skip: !hasLiveDb ? "MONGO_URI or JWT_SECRET not configured" : false },
  () => {
    let httpServer;
    let baseUrl;
    const runId = Date.now();
    const userAEmail = `iv-a-${runId}@example.com`;
    const userBEmail = `iv-b-${runId}@example.com`;
    const password = "InterviewTestPassword!2026";
    const createdUserIds = [];
    const createdAppIds = [];
    const createdInterviewIds = [];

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
      const { Interview } = require("../models/Interview");
      const { StatusHistory } = require("../models/StatusHistory");
      const { Reminder } = require("../models/Reminder");
      const { Notification } = require("../models/Notification");
      await Promise.all([Interview.init(), StatusHistory.init(), Reminder.init(), Notification.init()]);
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
      const ivObjIds = createdInterviewIds.map((id) => new mongoose.Types.ObjectId(id));
      const appObjIds = createdAppIds.map((id) => new mongoose.Types.ObjectId(id));
      const userObjIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));

      if (ivObjIds.length > 0) {
        await mongoose.connection.collection("interviews").deleteMany({ _id: { $in: ivObjIds } });
      }
      if (appObjIds.length > 0) {
        await mongoose.connection.collection("interviews").deleteMany({ application: { $in: appObjIds } });
        await mongoose.connection.collection("status_history").deleteMany({ application: { $in: appObjIds } });
        await mongoose.connection.collection("job_applications").deleteMany({ _id: { $in: appObjIds } });
      }
      if (userObjIds.length > 0) {
        await mongoose.connection.collection("notifications").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("reminders").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("interviews").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("status_history").deleteMany({ owner: { $in: userObjIds } });
        await mongoose.connection.collection("refresh_sessions").deleteMany({ user: { $in: userObjIds } });
        await mongoose.connection.collection("users").deleteMany({ _id: { $in: userObjIds } });
      }
      if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
      await mongoose.connection.close();
    });

    it("enforces authentication and CSRF on interview endpoints", async () => {
      const fakeId = "507f1f77bcf86cd799439011";
      assert.equal((await req(new CookieJar(), "GET", "/api/interviews")).status, 401);
      assert.equal((await req(new CookieJar(), "GET", `/api/interviews/${fakeId}`)).status, 401);
      assert.equal(
        (await req(new CookieJar(), "POST", "/api/interviews", { body: {}, skipCsrf: true })).status,
        403
      );
      assert.equal(
        (await req(new CookieJar(), "DELETE", `/api/interviews/${fakeId}`, { skipCsrf: true })).status,
        403
      );
    });

    it("supports full CRUD, overlaps, concurrency, cross-user isolation, and atomic cascade delete", async () => {
      const jarA = new CookieJar();
      await req(jarA, "GET", "/api/auth/csrf");
      const regA = await req(jarA, "POST", "/api/auth/register", {
        body: { name: "Interview A", email: userAEmail, password },
      });
      assert.equal(regA.status, 201);
      createdUserIds.push(regA.json.data.user.id);

      const jarB = new CookieJar();
      await req(jarB, "GET", "/api/auth/csrf");
      const regB = await req(jarB, "POST", "/api/auth/register", {
        body: { name: "Interview B", email: userBEmail, password },
      });
      assert.equal(regB.status, 201);
      createdUserIds.push(regB.json.data.user.id);

      // User A creates an application
      const appRes = await req(jarA, "POST", "/api/applications", {
        body: { company: "SchedCo", role: "Full Stack Dev", status: "Interview", workMode: "Remote" },
      });
      assert.equal(appRes.status, 201);
      const appId = appRes.json.data._id;
      createdAppIds.push(appId);

      // User B cannot schedule an interview against User A's application
      const crossCreate = await req(jarB, "POST", "/api/interviews", {
        body: {
          application: appId,
          title: "Sneaky Round",
          date: "2028-02-10",
          startTime: "10:00",
          endTime: "11:00",
          timezone: "UTC",
        },
      });
      assert.equal(crossCreate.status, 404);

      // User A schedules Round 1 (future date)
      const iv1Res = await req(jarA, "POST", "/api/interviews", {
        body: {
          application: appId,
          title: "Recruiter Screen",
          roundNumber: 1,
          interviewType: "Recruiter Screening",
          date: "2028-02-10",
          startTime: "15:00",
          endTime: "16:00",
          timezone: "Asia/Kolkata",
          meetingMode: "Online",
          meetingUrl: "https://meet.example.com/screen",
        },
      });
      assert.equal(iv1Res.status, 201);
      assert.ok(iv1Res.headers.get("cache-control")?.includes("no-store"));
      const iv1Id = iv1Res.json.data._id;
      createdInterviewIds.push(iv1Id);
      assert.equal(iv1Res.json.data.startAt, "2028-02-10T09:30:00.000Z");

      // User A schedules overlapping Round 2 -> succeeds with OVERLAP warning
      const iv2Res = await req(jarA, "POST", "/api/interviews", {
        body: {
          application: appId,
          title: "Technical Round",
          roundNumber: 2,
          interviewType: "Technical",
          date: "2028-02-10",
          startTime: "15:30",
          endTime: "16:30",
          timezone: "Asia/Kolkata",
          meetingMode: "Phone",
        },
      });
      assert.equal(iv2Res.status, 201);
      const iv2Id = iv2Res.json.data._id;
      createdInterviewIds.push(iv2Id);
      assert.ok(
        iv2Res.json.warnings.some((w) => w.code === "OVERLAP"),
        "Overlapping scheduled interview must return an OVERLAP warning"
      );

      // Cross-user read/update/delete return 404
      assert.equal((await req(jarB, "GET", `/api/interviews/${iv1Id}`)).status, 404);
      assert.equal((await req(jarB, "PATCH", `/api/interviews/${iv1Id}`, { body: { status: "Cancelled" } })).status, 404);
      assert.equal((await req(jarB, "DELETE", `/api/interviews/${iv1Id}`)).status, 404);

      // Filter by application & upcoming
      const listByApp = await req(jarA, "GET", `/api/interviews?application=${appId}&upcoming=true`);
      assert.equal(listByApp.status, 200);
      assert.equal(listByApp.json.meta.total, 2);

      // Update status/outcome & optimistic concurrency check
      const patchOk = await req(jarA, "PATCH", `/api/interviews/${iv1Id}`, {
        body: { status: "Completed", outcome: "Passed", expectedVersion: 0 },
      });
      assert.equal(patchOk.status, 200);
      assert.equal(patchOk.json.data.version, 1);

      const patchStale = await req(jarA, "PATCH", `/api/interviews/${iv1Id}`, {
        body: { outcome: "Failed", expectedVersion: 0 },
      });
      assert.equal(patchStale.status, 409);

      // Deleting interview preserves linked application
      const delIv = await req(jarA, "DELETE", `/api/interviews/${iv1Id}`);
      assert.equal(delIv.status, 200);
      assert.equal((await req(jarA, "GET", `/api/applications/${appId}`)).status, 200);

      // Deleting application atomically removes remaining interview AND status_history
      const delApp = await req(jarA, "DELETE", `/api/applications/${appId}`);
      assert.equal(delApp.status, 200);
      const remainingInterviews = await mongoose.connection.collection("interviews").countDocuments({
        application: new mongoose.Types.ObjectId(appId),
      });
      const remainingHistory = await mongoose.connection.collection("status_history").countDocuments({
        application: new mongoose.Types.ObjectId(appId),
      });
      assert.equal(remainingInterviews, 0, "Application deletion must cascade-delete associated interviews");
      assert.equal(remainingHistory, 0, "Application deletion must cascade-delete associated status history");
    });
  }
);

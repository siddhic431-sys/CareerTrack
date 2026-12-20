const assert = require("node:assert/strict");
const { after, before, describe, it } = require("node:test");
const mongoose = require("mongoose");
const { assertLoopbackUri, connectIsolatedTestDb } = require("./helpers/testDb");
const { getFollowUpDueAtUtc } = require("../utils/reminders");
const { getZonedParts } = require("../utils/timezone");

describe("Isolated test DB guard & date-only follow-up timezone semantics (offline)", () => {
  it("fails closed when TEST_MONGO_URI is not a loopback address", () => {
    assert.throws(() => assertLoopbackUri("mongodb+srv://user:pass@cluster.mongodb.net/db"));
    assert.throws(() => assertLoopbackUri("mongodb://user:pass@example.com:27017/careertrack"));
    assert.throws(() => assertLoopbackUri(""));
    assert.doesNotThrow(() => assertLoopbackUri("mongodb://127.0.0.1:27017/careertrack_test?replicaSet=rs0"));
    assert.doesNotThrow(() => assertLoopbackUri("mongodb://localhost:27017/careertrack_test"));
  });

  it("preserves exact date-only follow-up calendar date at 09:00 local time across global timezones", () => {
    const cases = [
      { tz: "Asia/Kolkata", isoDate: "2026-12-20T00:00:00.000Z", expectedUtc: "2026-12-20T03:30:00.000Z", y: 2026, m: 12, d: 20, h: 9 },
      { tz: "America/New_York", isoDate: "2026-12-20T00:00:00.000Z", expectedUtc: "2026-12-20T14:00:00.000Z", y: 2026, m: 12, d: 20, h: 9 },
      { tz: "America/New_York", isoDate: "2026-06-20T00:00:00.000Z", expectedUtc: "2026-06-20T13:00:00.000Z", y: 2026, m: 6, d: 20, h: 9 },
      { tz: "Pacific/Honolulu", isoDate: "2026-12-20T00:00:00.000Z", expectedUtc: "2026-12-20T19:00:00.000Z", y: 2026, m: 12, d: 20, h: 9 },
      { tz: "Pacific/Kiritimati", isoDate: "2026-12-20T00:00:00.000Z", expectedUtc: "2026-12-19T19:00:00.000Z", y: 2026, m: 12, d: 20, h: 9 },
    ];

    for (const c of cases) {
      const res = getFollowUpDueAtUtc(new Date(c.isoDate), c.tz);
      assert.equal(res.dueAt.toISOString(), c.expectedUtc, `UTC mismatch for ${c.tz} ${c.isoDate}`);
      const parts = getZonedParts(res.dueAt, c.tz);
      assert.equal(parts.year, c.y);
      assert.equal(parts.month, c.m);
      assert.equal(parts.day, c.d);
      assert.equal(parts.hour, c.h);
      assert.equal(parts.minute, 0);
    }
  });
});

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  capture(res) {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair, ...attrs] = raw.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      if (eq === -1) continue;
      const name = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      const isCleared = !val || attrs.some((a) => /^max-age=0$/i.test(a));
      if (isCleared) this.cookies.delete(name);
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
  clone() {
    const copy = new CookieJar();
    for (const [k, v] of this.cookies.entries()) copy.cookies.set(k, v);
    return copy;
  }
}

describe("Profile, preferences, password change, sessions & transactional account deletion", () => {
  let httpServer;
  let baseUrl;
  let closeTestDb;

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
    closeTestDb = await connectIsolatedTestDb("settings");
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
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    if (closeTestDb) await closeTestDb();
  });

  it("enforces authentication and CSRF on all new profile/security endpoints", async () => {
    const anon = new CookieJar();
    assert.equal((await req(anon, "GET", "/api/auth/profile")).status, 401);
    assert.equal((await req(anon, "GET", "/api/auth/preferences")).status, 401);
    assert.equal((await req(anon, "GET", "/api/auth/sessions")).status, 401);
    assert.equal((await req(anon, "GET", "/api/auth/privacy-summary")).status, 401);
    assert.equal((await req(anon, "PATCH", "/api/auth/profile", { body: {}, skipCsrf: true })).status, 403);
    assert.equal((await req(anon, "POST", "/api/auth/change-password", { body: {}, skipCsrf: true })).status, 403);
    assert.equal((await req(anon, "DELETE", "/api/auth/account", { body: {}, skipCsrf: true })).status, 403);
  });

  it("supports profile CRUD, URL/length validation, mass-assignment protection, TZ & notification prefs, password change, session revocation & atomic account deletion", async () => {
    const jarA1 = new CookieJar();
    await req(jarA1, "GET", "/api/auth/csrf");
    const regA = await req(jarA1, "POST", "/api/auth/register", {
      body: { name: "Settings Alice", email: "alice-settings@example.com", password: "AlicePassword!2026" },
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.json.data.user.password, undefined);
    const aliceId = regA.json.data.user.id;

    // Register User B to confirm strict cross-user isolation
    const jarB = new CookieJar();
    await req(jarB, "GET", "/api/auth/csrf");
    const regB = await req(jarB, "POST", "/api/auth/register", {
      body: { name: "Settings Bob", email: "bob-settings@example.com", password: "BobPassword!2026" },
    });
    assert.equal(regB.status, 201);
    const bobApp = await req(jarB, "POST", "/api/applications", {
      body: { company: "BobCo", role: "Dev", status: "Applied", workMode: "Remote" },
    });
    assert.equal(bobApp.status, 201);

    // 1. Profile validation & mass-assignment protection
    assert.equal(
      (await req(jarA1, "PATCH", "/api/auth/profile", { body: { githubUrl: "javascript:alert(1)" } })).status,
      400
    );
    const profRes = await req(jarA1, "PATCH", "/api/auth/profile", {
      body: {
        name: "Alice Mercer",
        headline: "Full-Stack Developer",
        bio: "Building scalable web apps.",
        location: "Bengaluru",
        targetJobTitle: "Senior Engineer",
        experienceLevel: "Senior",
        githubUrl: "https://github.com/alice",
        avatarColor: "violet",
        // Disallowed mass-assignment attempts
        email: "hacked@evil.com",
        authVersion: 99,
      },
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.json.data.user.email, "alice-settings@example.com");
    assert.equal(profRes.json.data.user.avatarColor, "violet");
    assert.equal(profRes.json.data.user.headline, "Full-Stack Developer");

    // Optional field clearing
    const clearRes = await req(jarA1, "PATCH", "/api/auth/profile", { body: { bio: "", githubUrl: null } });
    assert.equal(clearRes.status, 200);
    assert.equal(clearRes.json.data.user.bio, "");
    assert.equal(clearRes.json.data.user.githubUrl, "");

    // 2. Career, regional & notification preferences + date-only TZ reconciliation
    const prefRes = await req(jarA1, "PATCH", "/api/auth/preferences", {
      body: {
        weeklyGoal: 15,
        targetRoles: ["Senior Engineer", "Tech Lead"],
        preferredWorkModes: ["Remote", "Hybrid"],
        timezone: "Pacific/Kiritimati",
        timeFormat: "24h",
        dateFormat: "yyyy-MM-dd",
        notificationPreferences: {
          applicationFollowUps: false,
          interviewPrepLeadMinutes: 720, // 12h
          interviewReminderLeadMinutes: 30,
        },
      },
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.json.data.user.weeklyGoal, 15);
    assert.equal(prefRes.json.data.user.timezone, "Pacific/Kiritimati");

    // Single source of truth reflected in Analytics
    const analytics = await req(jarA1, "GET", "/api/applications/analytics");
    assert.equal(analytics.json.data.weeklyGoal.goal, 15);

    // Date-only follow-up created while TZ = Pacific/Kiritimati (UTC+14) anchors to 2028-12-19T19:00:00.000Z
    const aliceApp = await req(jarA1, "POST", "/api/applications", {
      body: {
        company: "TzCorp",
        role: "SWE",
        status: "Applied",
        workMode: "Remote",
        nextFollowUpDate: "2028-12-20",
      },
    });
    const appId = aliceApp.json.data._id;
    let rems = await req(jarA1, "GET", `/api/reminders?application=${appId}`);
    assert.equal(rems.json.data[0].dueAt, "2028-12-19T19:00:00.000Z");

    // Change TZ to Pacific/Honolulu (UTC-10) -> reminder safely re-anchors to 2028-12-20T19:00:00.000Z
    await req(jarA1, "PATCH", "/api/auth/preferences", { body: { timezone: "Pacific/Honolulu" } });
    rems = await req(jarA1, "GET", `/api/reminders?application=${appId}`);
    assert.equal(rems.json.data[0].dueAt, "2028-12-20T19:00:00.000Z");

    // Disabling applicationFollowUps suppresses notifications without deleting the reminder
    await mongoose.connection.collection("reminders").updateOne(
      { _id: new mongoose.Types.ObjectId(rems.json.data[0]._id) },
      { $set: { dueAt: new Date(Date.now() - 3600000) } }
    );
    await req(jarA1, "POST", "/api/notifications/reconcile");
    assert.equal((await req(jarA1, "GET", "/api/notifications")).json.data.unreadCount, 0);
    assert.equal((await req(jarA1, "GET", `/api/reminders?application=${appId}`)).json.pagination.total, 1);

    // Custom interview lead times applied on interview create (12h prep & 30m reminder)
    const ivRes = await req(jarA1, "POST", "/api/interviews", {
      body: {
        application: appId,
        title: "Final Round",
        roundNumber: 3,
        interviewType: "Final Round",
        date: "2028-09-10",
        startTime: "15:00",
        endTime: "16:00",
        timezone: "UTC",
        meetingMode: "Online",
      },
    });
    const ivId = ivRes.json.data._id;
    let ivRems = await req(jarA1, "GET", `/api/reminders?interview=${ivId}`);
    assert.equal(ivRems.json.pagination.total, 2);
    const prepRem = ivRems.json.data.find((r) => r.source === "interview_prep");
    const shortRem = ivRems.json.data.find((r) => r.source === "interview_reminder");
    assert.equal(prepRem.dueAt, "2028-09-10T03:00:00.000Z"); // 12h before 15:00Z
    assert.equal(shortRem.dueAt, "2028-09-10T14:30:00.000Z"); // 30m before 15:00Z

    // Changing lead time reconciles pending non-snoozed interview reminder
    await req(jarA1, "PATCH", "/api/auth/preferences", {
      body: { notificationPreferences: { interviewReminderLeadMinutes: 120 } },
    });
    ivRems = await req(jarA1, "GET", `/api/reminders?interview=${ivId}`);
    assert.equal(ivRems.json.data.find((r) => r.source === "interview_reminder").dueAt, "2028-09-10T13:00:00.000Z");

    // 3. Session management (two logical sessions, rotation keeps 1 family, no hashes exposed)
    const jarA2 = new CookieJar();
    await req(jarA2, "GET", "/api/auth/csrf");
    await req(jarA2, "POST", "/api/auth/login", {
      body: { email: "alice-settings@example.com", password: "AlicePassword!2026" },
    });
    await req(jarA2, "POST", "/api/auth/refresh");

    const sessList = await req(jarA1, "GET", "/api/auth/sessions");
    assert.equal(sessList.status, 200);
    assert.equal(sessList.json.data.sessions.length, 2);
    assert.ok(sessList.json.data.sessions.every((s) => !("tokenHash" in s)));

    const otherSess = sessList.json.data.sessions.find((s) => !s.isCurrent);
    // Bob cannot revoke Alice's session
    assert.equal((await req(jarB, "DELETE", `/api/auth/sessions/${otherSess.id}`)).status, 404);
    assert.equal((await req(jarA1, "DELETE", `/api/auth/sessions/${otherSess.id}`)).status, 200);
    // Both access JWT and refresh cookie from the revoked session are immediately rejected!
    assert.equal((await req(jarA2, "GET", "/api/auth/me")).status, 401);
    assert.equal((await req(jarA2, "POST", "/api/auth/refresh")).status, 401);

    // 4. Password change invalidates old access token & refresh sessions immediately
    const staleAliceJar = jarA1.clone();
    assert.equal(
      (await req(jarA1, "POST", "/api/auth/change-password", {
        body: { currentPassword: "WrongPassword!", newPassword: "NewAlicePassword!2026", confirmPassword: "NewAlicePassword!2026" },
      })).status,
      401
    );
    assert.equal(
      (await req(jarA1, "POST", "/api/auth/change-password", {
        body: { currentPassword: "AlicePassword!2026", newPassword: "AlicePassword!2026", confirmPassword: "AlicePassword!2026" },
      })).status,
      400
    );

    const chgRes = await req(jarA1, "POST", "/api/auth/change-password", {
      body: {
        currentPassword: "AlicePassword!2026",
        newPassword: "NewAlicePassword!2026",
        confirmPassword: "NewAlicePassword!2026",
      },
    });
    assert.equal(chgRes.status, 200);

    // Previously valid access JWT is immediately rejected via authVersion!
    assert.equal((await req(staleAliceJar, "GET", "/api/auth/me")).status, 401);
    assert.equal((await req(staleAliceJar, "POST", "/api/auth/refresh")).status, 401);

    // Old password rejected, new password works
    const jarA3 = new CookieJar();
    await req(jarA3, "GET", "/api/auth/csrf");
    assert.equal(
      (await req(jarA3, "POST", "/api/auth/login", {
        body: { email: "alice-settings@example.com", password: "AlicePassword!2026" },
      })).status,
      401
    );
    assert.equal(
      (await req(jarA3, "POST", "/api/auth/login", {
        body: { email: "alice-settings@example.com", password: "NewAlicePassword!2026" },
      })).status,
      200
    );

    // 5. Privacy summary & atomic account deletion (preserves Bob's data!)
    const privRes = await req(jarA3, "GET", "/api/auth/privacy-summary");
    assert.equal(privRes.status, 200);
    assert.equal(privRes.json.data.counts.applications, 1);
    assert.equal(privRes.json.data.counts.interviews, 1);

    // Wrong password / wrong confirmation phrase rejected
    assert.equal(
      (await req(jarA3, "DELETE", "/api/auth/account", {
        body: { currentPassword: "Wrong!", confirmation: "DELETE MY ACCOUNT" },
      })).status,
      401
    );
    assert.equal(
      (await req(jarA3, "DELETE", "/api/auth/account", {
        body: { currentPassword: "NewAlicePassword!2026", confirmation: "delete" },
      })).status,
      400
    );

    // Rollback check: simulate mid-tx failure leaves Alice's records intact
    const { withTransaction } = require("../utils/transaction");
    const { User } = require("../models/User");
    const { JobApplication } = require("../models/JobApplication");
    await assert.rejects(
      () =>
        withTransaction(async (session) => {
          await JobApplication.deleteMany({ owner: new mongoose.Types.ObjectId(aliceId) }, { session });
          throw new Error("Simulated delete failure");
        }),
      /Simulated delete failure/
    );
    assert.equal(await JobApplication.countDocuments({ owner: new mongoose.Types.ObjectId(aliceId) }), 1);

    // Real account deletion removes ALL Alice records across every collection
    const delRes = await req(jarA3, "DELETE", "/api/auth/account", {
      body: { currentPassword: "NewAlicePassword!2026", confirmation: "DELETE MY ACCOUNT" },
    });
    assert.equal(delRes.status, 200);

    const aObj = new mongoose.Types.ObjectId(aliceId);
    assert.equal(await User.countDocuments({ _id: aObj }), 0);
    assert.equal(await mongoose.connection.collection("job_applications").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("status_history").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("interviews").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("reminders").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("notifications").countDocuments({ owner: aObj }), 0);
    assert.equal(await mongoose.connection.collection("refresh_sessions").countDocuments({ user: aObj }), 0);

    // Bob's data is 100% preserved!
    assert.equal((await req(jarB, "GET", `/api/applications/${bobApp.json.data._id}`)).status, 200);
  });
});

const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const hasLiveDb = Boolean(process.env.MONGO_URI && process.env.JWT_SECRET);

const {
  getIsoWeekStart,
  getUtcDayStart,
  resolveAnalyticsRange,
  roundPercent,
} = require("../utils/analytics");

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

describe("Analytics utility unit tests", () => {
  it("computes ISO Monday-Sunday week start accurately across Sunday rollover", () => {
    const sunday = new Date("2026-12-20T18:30:00Z"); // Sunday UTC
    assert.equal(getIsoWeekStart(sunday).toISOString(), "2026-12-14T00:00:00.000Z");
    const monday = new Date("2026-12-21T02:00:00Z"); // Monday UTC
    assert.equal(getIsoWeekStart(monday).toISOString(), "2026-12-21T00:00:00.000Z");
  });

  it("handles zero denominators without NaN or Infinity", () => {
    assert.equal(roundPercent(0, 0), null);
    assert.equal(roundPercent(2, 0), null);
    assert.equal(roundPercent(1, 3), 33.3);
  });

  it("validates date ranges and rejects malformed/impossible calendar dates", () => {
    assert.throws(() => resolveAnalyticsRange({ range: "5y" }), (e) => e.statusCode === 400);
    assert.throws(() => resolveAnalyticsRange({ range: "custom" }), (e) => e.statusCode === 400);
    assert.throws(
      () => resolveAnalyticsRange({ range: "custom", startDate: "2026-02-30", endDate: "2026-03-01" }),
      (e) => e.statusCode === 400
    );
    assert.throws(
      () => resolveAnalyticsRange({ range: "custom", startDate: "2026-12-10", endDate: "2026-12-01" }),
      (e) => e.statusCode === 400
    );

    const shortCustom = resolveAnalyticsRange({
      range: "custom",
      startDate: "2026-12-01",
      endDate: "2026-12-10",
    });
    assert.equal(shortCustom.granularity, "day");

    const longCustom = resolveAnalyticsRange({
      range: "custom",
      startDate: "2025-01-01",
      endDate: "2026-01-01",
    });
    assert.equal(longCustom.granularity, "week");
  });
});

describe(
  "Advanced analytics API & weeklyGoal preferences integration",
  { skip: !hasLiveDb ? "MONGO_URI or JWT_SECRET not configured" : false },
  () => {
    let httpServer;
    let baseUrl;
    const runId = Date.now();
    const userAEmail = `adv-a-${runId}@example.com`;
    const userBEmail = `adv-b-${runId}@example.com`;
    const password = "AdvancedAnalyticsPass!2026";
    const createdUserIds = [];
    const createdAppIds = [];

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
      if (createdAppIds.length > 0) {
        await mongoose.connection.collection("job_applications").deleteMany({
          _id: { $in: createdAppIds.map((id) => new mongoose.Types.ObjectId(id)) },
        });
      }
      if (createdUserIds.length > 0) {
        const ids = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
        await mongoose.connection.collection("notifications").deleteMany({ owner: { $in: ids } });
        await mongoose.connection.collection("reminders").deleteMany({ owner: { $in: ids } });
        await mongoose.connection.collection("status_history").deleteMany({ owner: { $in: ids } });
        await mongoose.connection.collection("refresh_sessions").deleteMany({ user: { $in: ids } });
        await mongoose.connection.collection("users").deleteMany({ _id: { $in: ids } });
      }
      if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
      await mongoose.connection.close();
    });

    it("rejects unauthenticated access and enforces CSRF on preference updates", async () => {
      const unauthAnalytics = await req(new CookieJar(), "GET", "/api/applications/analytics");
      assert.equal(unauthAnalytics.status, 401);

      const jarNoCsrf = new CookieJar();
      const csrfFail = await req(jarNoCsrf, "PATCH", "/api/auth/preferences", {
        body: { weeklyGoal: 15 },
        skipCsrf: true,
      });
      assert.equal(csrfFail.status, 403);
    });

    it("validates empty datasets, zero denominators, weeklyGoal persistence & owner isolation", async () => {
      const jarA = new CookieJar();
      await req(jarA, "GET", "/api/auth/csrf");
      const regA = await req(jarA, "POST", "/api/auth/register", {
        body: { name: "Adv A", email: userAEmail, password },
      });
      assert.equal(regA.status, 201, `regA failed: ${JSON.stringify(regA.json)}`);
      assert.equal(regA.json.data.user.weeklyGoal, 10);
      createdUserIds.push(regA.json.data.user.id);

      // Empty analytics check
      const emptyRes = await req(jarA, "GET", "/api/applications/analytics?range=30d");
      assert.equal(emptyRes.status, 200);
      assert.ok(emptyRes.headers.get("cache-control")?.includes("no-store"));
      assert.equal(emptyRes.json.data.summary.total, 0);
      assert.equal(emptyRes.json.data.summary.positiveOutcomeRate, null);
      assert.equal(emptyRes.json.data.summary.interviewStageRate, null);
      assert.equal(emptyRes.json.data.summary.offerStageRate, null);
      assert.equal(emptyRes.json.data.activitySeries.length, 30);
      assert.equal(emptyRes.json.data.weeklyGoal.goal, 10);
      assert.equal(emptyRes.json.data.weeklyTrends.length, 8);

      // Invalid weeklyGoal values rejected with 400
      for (const badGoal of [0, -5, 101, 3.5, "ten"]) {
        const bad = await req(jarA, "PATCH", "/api/auth/preferences", {
          body: { weeklyGoal: badGoal },
        });
        assert.equal(bad.status, 400, `Expected 400 for weeklyGoal=${badGoal}`);
      }

      // Valid weeklyGoal persists across /me and /analytics
      const upd = await req(jarA, "PATCH", "/api/auth/preferences", {
        body: { weeklyGoal: 12 },
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.json.data.user.weeklyGoal, 12);
      const meA = await req(jarA, "GET", "/api/auth/me");
      assert.equal(meA.json.data.user.weeklyGoal, 12);

      // Register User B (must stay isolated from A)
      const jarB = new CookieJar();
      await req(jarB, "GET", "/api/auth/csrf");
      const regB = await req(jarB, "POST", "/api/auth/register", {
        body: { name: "Adv B", email: userBEmail, password },
      });
      createdUserIds.push(regB.json.data.user.id);

      const today = getUtcDayStart(new Date());
      const isoDaysOffset = (offset) => {
        const d = new Date(today);
        d.setUTCDate(d.getUTCDate() + offset);
        return d.toISOString().slice(0, 10);
      };

      // User A records covering normalization, Saved exclusion, follow-up buckets & date ranges
      const aSeeds = [
        { company: "Acme Corp", role: "FE", workMode: "Remote", status: "Applied", appliedDate: isoDaysOffset(0), nextFollowUpDate: isoDaysOffset(-2) }, // overdue
        { company: "  acme corp  ", role: "FS", workMode: "Remote", status: "Interview", appliedDate: isoDaysOffset(-1), nextFollowUpDate: isoDaysOffset(0) }, // dueToday
        { company: "Beta Inc", role: "BE", workMode: "Hybrid", status: "Offer", appliedDate: isoDaysOffset(-5), nextFollowUpDate: isoDaysOffset(3) }, // Offer excluded from follow-ups
        { company: "Gamma LLC", role: "SRE", workMode: "Onsite", status: "Saved", appliedDate: isoDaysOffset(-2), nextFollowUpDate: isoDaysOffset(4) }, // Saved excluded from submitted denominator
        { company: "Old Co", role: "Dev", workMode: "Onsite", status: "Rejected", appliedDate: isoDaysOffset(-60), nextFollowUpDate: isoDaysOffset(-5) }, // Rejected excluded from follow-ups & outside 30d
      ];
      for (const item of aSeeds) {
        const r = await req(jarA, "POST", "/api/applications", { body: item });
        assert.equal(r.status, 201);
        createdAppIds.push(r.json.data._id);
      }

      // User B record (must NOT leak into A)
      const bItem = await req(jarB, "POST", "/api/applications", {
        body: {
          company: "B Private Co",
          role: "Lead",
          workMode: "Remote",
          status: "Offer",
          appliedDate: isoDaysOffset(0),
        },
      });
      createdAppIds.push(bItem.json.data._id);

      // Verify 30d scope for A (excludes Old Co from -60d!)
      const a30 = (await req(jarA, "GET", "/api/applications/analytics?range=30d")).json.data;
      assert.equal(a30.summary.total, 4);
      assert.equal(a30.summary.submitted, 3); // Applied + Interview + Offer (excludes Saved)
      assert.equal(a30.summary.active, 2); // Applied + Interview
      assert.equal(a30.summary.outcomeDenominator, 3); // Applied + Interview + Offer
      assert.equal(a30.summary.interviewStageRate, 33.3);
      assert.equal(a30.summary.offerStageRate, 33.3);
      assert.equal(a30.summary.positiveOutcomeRate, 66.7); // (Interview + Offer) / 3
      assert.equal(a30.topCompanies[0].count, 2); // Acme Corp normalized!
      assert.equal(a30.weeklyGoal.goal, 12);

      // Follow-up categorization (live, excludes Offer/Rejected/Withdrawn)
      assert.equal(a30.followUps.overdueCount, 1);
      assert.equal(a30.followUps.dueTodayCount, 1);
      assert.equal(a30.followUps.upcomingCount, 1);
      assert.equal(a30.followUps.overdue[0].company, "Acme Corp");
      assert.equal(a30.followUps.dueToday[0].company, "acme corp");
      assert.equal(a30.followUps.upcoming[0].company, "Gamma LLC");

      // Verify all-time scope includes Old Co (-60d) and stays isolated from B
      const aAll = (await req(jarA, "GET", "/api/applications/analytics?range=all")).json.data;
      assert.equal(aAll.summary.total, 5);
      assert.equal(aAll.summary.rejections, 1);
      assert.equal(aAll.summary.positiveOutcomeRate, 50); // (Interview + Offer) / (Applied + Interview + Offer + Rejected)

      // Backward compatibility check for /api/applications/stats
      const statsA = (await req(jarA, "GET", "/api/applications/stats")).json.data;
      assert.equal(statsA.total, 5);
      assert.equal(statsA.positiveOutcomeRate, 50);
      assert.equal(statsA.responseRate, 50);
    });
  }
);

const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const dotenv = require("dotenv");
const mongoose = require("mongoose");

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });
const hasLiveDb = Boolean(process.env.MONGO_URI && process.env.JWT_SECRET);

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
  "Dashboard analytics stats extension (activity30d, responseRate, upcomingFollowUpsList)",
  { skip: !hasLiveDb ? "MONGO_URI or JWT_SECRET not configured" : false },
  () => {
    let httpServer;
    let baseUrl;
    const runId = Date.now();
    const userAEmail = `analytics-a-${runId}@example.com`;
    const userBEmail = `analytics-b-${runId}@example.com`;
    const password = "AnalyticsTestPassword!2026";
    const createdUserIds = [];
    const createdAppIds = [];

    const req = async (jar, method, urlPath, body) => {
      const headers = {};
      if (jar.header()) headers.Cookie = jar.header();
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (["POST", "PATCH", "DELETE"].includes(method) && jar.get("ct_csrf")) {
        headers["X-CSRF-Token"] = jar.get("ct_csrf");
      }
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      jar.capture(res);
      return { status: res.status, json: await res.json() };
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

    it("returns zero-filled 30-day series and null responseRate for empty account", async () => {
      const jarA = new CookieJar();
      await req(jarA, "GET", "/api/auth/csrf");
      const regA = await req(jarA, "POST", "/api/auth/register", {
        name: "Analytics A",
        email: userAEmail,
        password,
      });
      assert.equal(regA.status, 201);
      createdUserIds.push(regA.json.data.user.id);

      const stats = await req(jarA, "GET", "/api/applications/stats");
      assert.equal(stats.status, 200);
      assert.equal(stats.json.data.total, 0);
      assert.equal(stats.json.data.responseRate, null);
      assert.equal(stats.json.data.responseDenominator, 0);
      assert.equal(stats.json.data.activity30d.length, 30);
      assert.ok(stats.json.data.activity30d.every((d) => d.count === 0));
      assert.deepEqual(stats.json.data.upcomingFollowUpsList, []);
    });

    it("computes owner-scoped activity30d, responseRate, and sorted upcomingFollowUpsList", async () => {
      const jarA = new CookieJar();
      await req(jarA, "GET", "/api/auth/csrf");
      await req(jarA, "POST", "/api/auth/login", { email: userAEmail, password });

      const jarB = new CookieJar();
      await req(jarB, "GET", "/api/auth/csrf");
      const regB = await req(jarB, "POST", "/api/auth/register", {
        name: "Analytics B",
        email: userBEmail,
        password,
      });
      createdUserIds.push(regB.json.data.user.id);

      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const isoDaysAgo = (n) => {
        const d = new Date(today);
        d.setUTCDate(d.getUTCDate() - n);
        return d.toISOString().slice(0, 10);
      };
      const isoDaysAhead = (n) => {
        const d = new Date(today);
        d.setUTCDate(d.getUTCDate() + n);
        return d.toISOString().slice(0, 10);
      };

      // User A: 4 apps -> Applied (no response), Interview (response), Offer (response), Rejected (no response)
      // responseRate = 2 / 4 * 100 = 50%
      const aInputs = [
        { company: "Later Follow", role: "Dev", status: "Applied", appliedDate: isoDaysAgo(2), nextFollowUpDate: isoDaysAhead(5) },
        { company: "Soon Follow", role: "Dev", status: "Interview", appliedDate: isoDaysAgo(2), nextFollowUpDate: isoDaysAhead(1) },
        { company: "Won Offer", role: "Dev", status: "Offer", appliedDate: isoDaysAgo(10), nextFollowUpDate: isoDaysAhead(2) },
        { company: "Closed Out", role: "Dev", status: "Rejected", appliedDate: isoDaysAgo(40), nextFollowUpDate: isoDaysAhead(1) },
      ];
      for (const item of aInputs) {
        const r = await req(jarA, "POST", "/api/applications", item);
        assert.equal(r.status, 201);
        createdAppIds.push(r.json.data._id);
      }

      // User B: 1 app (must NOT pollute User A's analytics!)
      const bApp = await req(jarB, "POST", "/api/applications", {
        company: "B Secret Co",
        role: "Staff Eng",
        status: "Interview",
        appliedDate: isoDaysAgo(1),
        nextFollowUpDate: isoDaysAhead(1),
      });
      createdAppIds.push(bApp.json.data._id);

      const statsA = (await req(jarA, "GET", "/api/applications/stats")).json.data;
      assert.equal(statsA.total, 4);
      assert.equal(statsA.responseDenominator, 4);
      assert.equal(statsA.responseRate, 50);

      // activity30d counts: 2 on isoDaysAgo(2), 1 on isoDaysAgo(10), 0 on isoDaysAgo(1) (B excluded!), 40d ago excluded
      const byDate = new Map(statsA.activity30d.map((p) => [p.date, p.count]));
      assert.equal(byDate.get(isoDaysAgo(2)), 2);
      assert.equal(byDate.get(isoDaysAgo(10)), 1);
      assert.equal(byDate.get(isoDaysAgo(1)), 0);

      // upcomingFollowUpsList excludes Offer/Rejected and B's app, sorted ascending
      assert.equal(statsA.upcomingFollowUps, 2);
      assert.deepEqual(
        statsA.upcomingFollowUpsList.map((item) => item.company),
        ["Soon Follow", "Later Follow"]
      );
    });
  }
);

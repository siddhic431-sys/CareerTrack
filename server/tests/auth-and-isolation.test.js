const assert = require("node:assert/strict");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const dotenv = require("dotenv");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

dotenv.config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const hasLiveDb = Boolean(process.env.MONGO_URI && process.env.JWT_SECRET);

/**
 * Minimal per-client cookie jar for testing HttpOnly cookies without external deps.
 */
class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  capture(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair, ...attrs] = raw.split(";").map((s) => s.trim());
      const eqIdx = pair.indexOf("=");
      if (eqIdx === -1) continue;
      const name = pair.slice(0, eqIdx);
      const value = pair.slice(eqIdx + 1);
      const maxAgeAttr = attrs.find((a) => /^max-age=/i.test(a));
      const expiresAttr = attrs.find((a) => /^expires=/i.test(a));
      const isCleared =
        !value ||
        (maxAgeAttr && Number.parseInt(maxAgeAttr.split("=")[1], 10) <= 0) ||
        (expiresAttr && new Date(expiresAttr.slice(8)).getTime() <= Date.now());
      if (isCleared) this.cookies.delete(name);
      else this.cookies.set(name, { value, raw });
    }
  }

  get(name) {
    return this.cookies.get(name)?.value || null;
  }

  getRaw(name) {
    return this.cookies.get(name)?.raw || null;
  }

  set(name, value) {
    this.cookies.set(name, { value, raw: `${name}=${value}` });
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([name, entry]) => `${name}=${entry.value}`)
      .join("; ");
  }
}

describe(
  "HttpOnly cookie auth, CSRF, rotation, replay & isolation integration",
  { skip: !hasLiveDb ? "MONGO_URI or JWT_SECRET not configured" : false },
  () => {
    let httpServer;
    let baseUrl;
    const runId = Date.now();
    const userAEmail = `sec-a-${runId}@example.com`;
    const userBEmail = `sec-b-${runId}@example.com`;
    const password = "SecureRegressionPass!2026";
    const createdUserIds = [];
    const createdAppIds = [];

    const request = async (jar, method, urlPath, { body, headers = {}, skipCsrf = false } = {}) => {
      const reqHeaders = { ...headers };
      if (jar && jar.header()) reqHeaders.Cookie = jar.header();
      if (body !== undefined) reqHeaders["Content-Type"] = "application/json";
      if (!skipCsrf && jar && ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
        const csrf = jar.get("ct_csrf");
        if (csrf && !reqHeaders["X-CSRF-Token"]) {
          reqHeaders["X-CSRF-Token"] = csrf;
        }
      }
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: reqHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (jar) jar.capture(res);
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // non-json
      }
      return { status: res.status, json, text, headers: res.headers };
    };

    const initCsrf = async (jar) => {
      const res = await request(jar, "GET", "/api/auth/csrf");
      assert.equal(res.status, 200);
      assert.ok(res.json.data.csrfToken);
      assert.equal(jar.get("ct_csrf"), res.json.data.csrfToken);
      return res.json.data.csrfToken;
    };

    before(async () => {
      await mongoose.connect(process.env.MONGO_URI);
      const { RefreshSession } = require("../models/RefreshSession");
      await RefreshSession.init();
      const { createApp } = require("../server");
      const app = createApp();
      await new Promise((resolve) => {
        httpServer = app.listen(0, "127.0.0.1", () => {
          const { port } = httpServer.address();
          baseUrl = `http://127.0.0.1:${port}`;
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
        const userObjIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
        await mongoose.connection.collection("notifications").deleteMany({
          owner: { $in: userObjIds },
        });
        await mongoose.connection.collection("reminders").deleteMany({
          owner: { $in: userObjIds },
        });
        await mongoose.connection.collection("status_history").deleteMany({
          owner: { $in: userObjIds },
        });
        await mongoose.connection.collection("refresh_sessions").deleteMany({
          user: { $in: userObjIds },
        });
        await mongoose.connection.collection("users").deleteMany({
          _id: { $in: userObjIds },
        });
      }
      if (httpServer) {
        await new Promise((resolve) => httpServer.close(resolve));
      }
      await mongoose.connection.close();
    });

    it("sets Helmet headers and Cache-Control no-store on private routes", async () => {
      const res = await request(null, "GET", "/api/auth/csrf");
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.ok(res.headers.get("cache-control")?.includes("no-store"));
      assert.equal(res.headers.get("x-powered-by"), null);
    });

    it("blocks state-changing requests without valid CSRF token and wrong origin", async () => {
      const jar = new CookieJar();
      const missingCsrf = await request(
        jar,
        "POST",
        "/api/auth/login",
        { body: { email: userAEmail, password }, skipCsrf: true }
      );
      assert.equal(missingCsrf.status, 403);

      await initCsrf(jar);
      const wrongCsrf = await request(jar, "POST", "/api/auth/login", {
        body: { email: userAEmail, password },
        headers: { "X-CSRF-Token": "0".repeat(64) },
      });
      assert.equal(wrongCsrf.status, 403);

      const badOrigin = await request(jar, "POST", "/api/auth/login", {
        body: { email: userAEmail, password },
        headers: { Origin: "http://evil.example" },
      });
      assert.equal(badOrigin.status, 403);
    });

    it("rejects NoSQL injection in body and query strings", async () => {
      const jar = new CookieJar();
      await initCsrf(jar);
      const injBody = await request(jar, "POST", "/api/auth/login", {
        body: { email: { $ne: "" }, password },
      });
      assert.equal(injBody.status, 400);

      const injQuery = await request(jar, "GET", "/api/applications?status[$ne]=Saved");
      assert.equal(injQuery.status, 400);
    });

    it("registers users with HttpOnly cookies and NO tokens in JSON body", async () => {
      const jarA = new CookieJar();
      await initCsrf(jarA);

      const regA = await request(jarA, "POST", "/api/auth/register", {
        body: { name: "Sec User A", email: userAEmail, password },
      });
      assert.equal(regA.status, 201);
      assert.equal(regA.json.data.token, undefined);
      assert.equal(regA.json.data.accessToken, undefined);
      assert.equal(regA.json.data.refreshToken, undefined);
      assert.equal(regA.json.data.user.password, undefined);
      createdUserIds.push(regA.json.data.user.id);

      const accessRaw = jarA.getRaw("ct_access");
      const refreshRaw = jarA.getRaw("ct_refresh");
      assert.ok(/HttpOnly/i.test(accessRaw));
      assert.ok(/SameSite=Lax/i.test(accessRaw));
      assert.ok(/Path=\/api/i.test(accessRaw));
      assert.ok(/HttpOnly/i.test(refreshRaw));
      assert.ok(/Path=\/api\/auth/i.test(refreshRaw));

      // Unauthenticated requests without cookies fail with 401
      const unauth = await request(new CookieJar(), "GET", "/api/applications");
      assert.equal(unauth.status, 401);

      // Session restoration via GET /api/auth/me works
      const meA = await request(jarA, "GET", "/api/auth/me");
      assert.equal(meA.status, 200);
      assert.equal(meA.json.data.user.email, userAEmail);
    });

    it("rotates refresh tokens and revokes entire family on replay", async () => {
      const jar = new CookieJar();
      await initCsrf(jar);
      const login = await request(jar, "POST", "/api/auth/login", {
        body: { email: userAEmail, password },
      });
      assert.equal(login.status, 200);

      // Simulate expired access cookie while refresh cookie remains valid
      const expiredAccess = jwt.sign(
        { sub: login.json.data.user.id, type: "access" },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: -10 }
      );
      jar.set("ct_access", expiredAccess);
      const expMe = await request(jar, "GET", "/api/auth/me");
      assert.equal(expMe.status, 401);
      assert.equal(expMe.json.message, "Token has expired");

      // Rotate refresh token
      const oldRefresh = jar.get("ct_refresh");
      const rotated = await request(jar, "POST", "/api/auth/refresh");
      assert.equal(rotated.status, 200);
      assert.equal(rotated.json.data.token, undefined);
      const newRefresh = jar.get("ct_refresh");
      assert.ok(newRefresh && newRefresh !== oldRefresh, "Refresh token must rotate");

      // New access cookie works immediately
      const meAfter = await request(jar, "GET", "/api/auth/me");
      assert.equal(meAfter.status, 200);

      // Replay OLD refresh token -> MUST fail 401 and revoke the ENTIRE session family
      const replayJar = new CookieJar();
      replayJar.set("ct_csrf", jar.get("ct_csrf"));
      replayJar.set("ct_refresh", oldRefresh);
      const replayRes = await request(replayJar, "POST", "/api/auth/refresh");
      assert.equal(replayRes.status, 401);
      assert.match(replayRes.json.message, /revoked/i);

      // Even the newly rotated refresh token MUST now be rejected!
      const victimRes = await request(jar, "POST", "/api/auth/refresh");
      assert.equal(victimRes.status, 401);
    });

    it("enforces logout revocation and strict cross-account CRUD isolation", async () => {
      const jarA = new CookieJar();
      await initCsrf(jarA);
      const loginA = await request(jarA, "POST", "/api/auth/login", {
        body: { email: userAEmail, password },
      });
      assert.equal(loginA.status, 200);

      const jarB = new CookieJar();
      await initCsrf(jarB);
      const regB = await request(jarB, "POST", "/api/auth/register", {
        body: { name: "Sec User B", email: userBEmail, password },
      });
      assert.equal(regB.status, 201);
      createdUserIds.push(regB.json.data.user.id);

      // Create app for A (attempt owner spoof to B) and app for B
      const appA = await request(jarA, "POST", "/api/applications", {
        body: {
          owner: regB.json.data.user.id,
          company: "Alpha Sec",
          role: "Engineer",
          workMode: "Remote",
          status: "Applied",
        },
      });
      assert.equal(appA.status, 201);
      assert.equal(appA.json.data.owner, loginA.json.data.user.id);
      createdAppIds.push(appA.json.data._id);

      const appB = await request(jarB, "POST", "/api/applications", {
        body: {
          company: "Beta Sec",
          role: "Architect",
          workMode: "Onsite",
          status: "Offer",
        },
      });
      assert.equal(appB.status, 201);
      createdAppIds.push(appB.json.data._id);

      // Isolated stats, search & cross-user 404
      const statsA = await request(jarA, "GET", "/api/applications/stats");
      assert.equal(statsA.json.data.total, 1);
      assert.equal(statsA.json.data.byStatus.Applied, 1);
      assert.equal(statsA.json.data.byStatus.Offer, 0);

      const crossGet = await request(jarB, "GET", `/api/applications/${appA.json.data._id}`);
      assert.equal(crossGet.status, 404);
      const crossPatch = await request(jarB, "PATCH", `/api/applications/${appA.json.data._id}`, {
        body: { status: "Offer" },
      });
      assert.equal(crossPatch.status, 404);
      const crossDel = await request(jarB, "DELETE", `/api/applications/${appA.json.data._id}`);
      assert.equal(crossDel.status, 404);

      // Logout revokes refresh session server-side
      const savedRefresh = jarA.get("ct_refresh");
      const savedCsrf = jarA.get("ct_csrf");
      const outRes = await request(jarA, "POST", "/api/auth/logout");
      assert.equal(outRes.status, 200);
      assert.equal(jarA.get("ct_access"), null);
      assert.equal(jarA.get("ct_refresh"), null);

      const postLogoutJar = new CookieJar();
      postLogoutJar.set("ct_csrf", savedCsrf);
      postLogoutJar.set("ct_refresh", savedRefresh);
      const refreshAfterLogout = await request(postLogoutJar, "POST", "/api/auth/refresh");
      assert.equal(refreshAfterLogout.status, 401);
    });
  }
);

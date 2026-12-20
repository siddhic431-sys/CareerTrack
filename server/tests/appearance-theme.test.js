const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");
const { connectIsolatedTestDb } = require("./helpers/testDb");
const { User } = require("../models/User");

const createClient = (baseUrl) => {
  const cookies = new Map();
  let csrf = "";
  const storeCookies = (res) => {
    const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const raw of list) {
      const [pair] = raw.split(";");
      const idx = pair.indexOf("=");
      if (idx > 0) {
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (v) cookies.set(k, v);
        else cookies.delete(k);
      }
    }
  };
  const cookieHeader = () =>
    Array.from(cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  const req = async (method, urlPath, { json, includeCsrf = true } = {}) => {
    const h = { Origin: "http://localhost:5173" };
    if (cookies.size) h.Cookie = cookieHeader();
    if (includeCsrf && method !== "GET" && csrf) h["x-csrf-token"] = csrf;
    let body;
    if (json !== undefined) {
      h["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    }
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers: h, body });
    storeCookies(res);
    const data = await res.json().catch(() => null);
    return { status: res.status, headers: res.headers, data };
  };
  const initCsrf = async () => {
    const r = await req("GET", "/api/auth/csrf");
    csrf = r.data?.data?.csrfToken || "";
  };
  return { req, initCsrf };
};

describe("CSP-compatible theme initialization & reduced motion assets (offline)", () => {
  it("uses external same-origin theme-init.js with NO inline scripts in index.html", () => {
    const root = path.resolve(__dirname, "..", "..");
    const html = fs.readFileSync(path.join(root, "client", "index.html"), "utf8");
    const themeInit = fs.readFileSync(path.join(root, "client", "public", "theme-init.js"), "utf8");
    const css = fs.readFileSync(path.join(root, "client", "src", "index.css"), "utf8");
    const faviconPath = path.join(root, "client", "public", "favicon.svg");

    assert.ok(fs.existsSync(faviconPath), "favicon.svg must exist");
    assert.ok(html.includes('<script src="/theme-init.js"></script>'));
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), "index.html must not contain inline scripts");
    assert.ok(themeInit.includes("ct-appearance"));
    assert.ok(!/token|password|email|session/i.test(themeInit), "theme-init.js must never touch auth data");
    assert.ok(css.includes("prefers-reduced-motion"), "index.css must honor prefers-reduced-motion");
    assert.ok(css.includes("@media print"), "index.css must force light colors for printing");
  });
});

describe("Appearance preference persistence, validation & isolation API", () => {
  let teardown;
  let server;
  let baseUrl;

  before(async () => {
    teardown = await connectIsolatedTestDb("appearance");
    const { createApp } = require("../server");
    const app = createApp();
    server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    if (teardown) await teardown();
  });

  it("defaults to system, validates values, preserves unrelated prefs, enforces auth/CSRF & strips mass assignment", async () => {
    const client = createClient(baseUrl);
    await client.initCsrf();

    const reg = await client.req("POST", "/api/auth/register", {
      json: {
        name: "Theme Tester",
        email: `theme-${Date.now()}@example.com`,
        password: "ThemePassword!123",
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.data.user.appearance, "system");
    const userId = reg.data.data.user.id;

    // Missing CSRF rejected
    const noCsrf = await client.req("PATCH", "/api/auth/preferences", {
      json: { appearance: "dark" },
      includeCsrf: false,
    });
    assert.equal(noCsrf.status, 403);

    // Set unrelated preferences first
    const setPrefs = await client.req("PATCH", "/api/auth/preferences", {
      json: { weeklyGoal: 14, timezone: "Asia/Kolkata", timeFormat: "24h" },
    });
    assert.equal(setPrefs.status, 200);

    // Update appearance to dark + try mass-assigning authVersion / email
    const toDark = await client.req("PATCH", "/api/auth/preferences", {
      json: { appearance: "dark", authVersion: 99, email: "evil@example.com" },
    });
    assert.equal(toDark.status, 200);
    assert.equal(toDark.data.data.user.appearance, "dark");
    assert.equal(toDark.data.data.user.weeklyGoal, 14);
    assert.equal(toDark.data.data.user.timezone, "Asia/Kolkata");
    assert.equal(toDark.data.data.user.timeFormat, "24h");
    assert.notEqual(toDark.data.data.user.email, "evil@example.com");

    const dbUser = await User.findById(userId).lean();
    assert.equal(dbUser.authVersion, 0);
    assert.equal(dbUser.appearance, "dark");

    // GET /api/auth/preferences returns persisted appearance
    const getPrefs = await client.req("GET", "/api/auth/preferences");
    assert.equal(getPrefs.status, 200);
    assert.equal(getPrefs.data.data.appearance, "dark");

    // Invalid appearance values rejected (400)
    for (const bad of ["purple", "", 123, null]) {
      const res = await client.req("PATCH", "/api/auth/preferences", {
        json: { appearance: bad },
      });
      assert.equal(res.status, 400, `Expected 400 for appearance=${JSON.stringify(bad)}`);
    }

    // Legacy user document lacking appearance field defaults safely to "system"
    await User.collection.updateOne({ _id: dbUser._id }, { $unset: { appearance: "" } });
    const legacy = await User.findById(userId);
    assert.equal(legacy.toSafeObject().appearance, "system");
  });
});

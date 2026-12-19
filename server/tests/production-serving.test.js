const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { after, before, describe, it } = require("node:test");

const clientDistIndex = path.resolve(__dirname, "..", "..", "client", "dist", "index.html");
const hasBuild = fs.existsSync(clientDistIndex);

describe(
  "Production static serving & SPA fallback",
  { skip: !hasBuild ? "client/dist not built yet" : false },
  () => {
    let httpServer;
    let baseUrl;
    const prevEnv = process.env.NODE_ENV;
    const prevClientUrl = process.env.CLIENT_URL;

    before(async () => {
      process.env.NODE_ENV = "production";
      process.env.CLIENT_URL = "https://careertrack.example.com";
      const { createApp } = require("../server");
      const app = createApp({ serveClient: true });
      await new Promise((resolve) => {
        httpServer = app.listen(0, "127.0.0.1", () => {
          const { port } = httpServer.address();
          baseUrl = `http://127.0.0.1:${port}`;
          resolve();
        });
      });
    });

    after(async () => {
      if (httpServer) {
        await new Promise((resolve) => httpServer.close(resolve));
      }
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
      if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
      else process.env.CLIENT_URL = prevClientUrl;
    });

    it("serves compiled SPA index.html for /, /login, /register, and /dashboard", async () => {
      for (const route of ["/", "/login", "/register", "/dashboard"]) {
        const res = await fetch(`${baseUrl}${route}`);
        assert.equal(res.status, 200, `Expected 200 for ${route}`);
        assert.match(res.headers.get("content-type") || "", /text\/html/i);
        assert.equal(res.headers.get("cache-control"), "no-cache");
        const html = await res.text();
        assert.ok(html.includes("CareerTrack — Job Application Tracker"));
        assert.ok(res.headers.get("content-security-policy")?.includes("default-src 'self'"));
      }
    });

    it("serves built static JS/CSS assets with immutable caching", async () => {
      const assetsDir = path.resolve(__dirname, "..", "..", "client", "dist", "assets");
      const files = fs.readdirSync(assetsDir);
      const jsFile = files.find((f) => f.endsWith(".js"));
      const cssFile = files.find((f) => f.endsWith(".css"));
      assert.ok(jsFile && cssFile);

      for (const file of [jsFile, cssFile]) {
        const res = await fetch(`${baseUrl}/assets/${file}`);
        assert.equal(res.status, 200);
        assert.match(res.headers.get("cache-control") || "", /immutable/i);
      }
    });

    it("does NOT intercept /api routes with SPA fallback (returns JSON 404)", async () => {
      for (const apiPath of ["/api", "/api/does-not-exist", "/api/unknown/nested"]) {
        const res = await fetch(`${baseUrl}${apiPath}`);
        assert.equal(res.status, 404, `Expected 404 JSON for ${apiPath}`);
        assert.match(res.headers.get("content-type") || "", /application\/json/i);
        const body = await res.json();
        assert.equal(body.success, false);
      }
    });

    it("omits internal database name from /api/health in production", async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      const body = await res.json();
      assert.ok(res.status === 200 || res.status === 503);
      assert.equal(body.database.name, undefined);
      assert.ok(typeof body.database.status === "string");
    });
  }
);

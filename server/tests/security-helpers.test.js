const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const mongoose = require("mongoose");

const {
  getJwtConfig,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} = require("../config/auth");
const { validateMongoUri } = require("../config/db");
const { errorHandler, notFoundHandler } = require("../middleware/errorHandler");
const { hasUnsafeKey, preventNoSqlInjection } = require("../middleware/securityMiddleware");
const { JobApplication } = require("../models/JobApplication");
const { User } = require("../models/User");

describe("Security & validation unit tests", () => {
  it("validates MONGO_URI and rejects placeholders or forbidden DB chars", () => {
    assert.throws(() => validateMongoUri(""), /MONGO_URI is missing/);
    assert.throws(() => validateMongoUri("http://example.com"), /must start with mongodb/);
    assert.throws(
      () => validateMongoUri("mongodb://user:<pass>@host:27017/careertrack"),
      /literal '<' or '>'/
    );
    assert.throws(
      () => validateMongoUri("mongodb://user:pass@host:27017/27017/careertrack?ssl=true"),
      /Invalid MongoDB database name/
    );
    assert.throws(
      () => validateMongoUri("mongodb://user:pass@host:27017/career%2Ftrack?ssl=true"),
      /Invalid MongoDB database name/
    );
    assert.throws(
      () => validateMongoUri(`mongodb://user:pass@host:27017/${"a".repeat(64)}?ssl=true`),
      /63 bytes or fewer/
    );
    assert.equal(
      typeof validateMongoUri("mongodb+srv://user:pass@cluster.example.net/careertrack"),
      "string"
    );
  });

  it("signs and verifies short-lived HS256 access tokens with type claim", () => {
    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "unit-test-only-placeholder-secret-at-least-32-chars";
    try {
      const cfg = getJwtConfig();
      assert.ok(cfg.accessMaxAgeMs > 0);
      const userId = new mongoose.Types.ObjectId().toString();
      const token = signAccessToken(userId);
      const payload = verifyAccessToken(token);
      assert.equal(payload.sub, userId);
      assert.equal(payload.type, "access");
      assert.equal(hashToken("abc").length, 64);
    } finally {
      if (prevSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevSecret;
    }
  });

  it("detects NoSQL operator injection and prototype-pollution keys", () => {
    assert.equal(hasUnsafeKey({ email: { $ne: "" } }), true);
    assert.equal(hasUnsafeKey({ "a.b": 1 }), true);
    assert.equal(hasUnsafeKey(JSON.parse('{"__proto__":{"polluted":true}}')), true);
    assert.equal(hasUnsafeKey({ company: "Acme", notes: "C++ $100k" }), false);

    let capturedErr = null;
    preventNoSqlInjection({ body: { email: { $gt: "" } }, query: {} }, {}, (err) => {
      capturedErr = err;
    });
    assert.equal(capturedErr.statusCode, 400);
  });

  it("enforces User model 72-byte bcrypt limit and strips sensitive fields", async () => {
    const emojiOver72 = "🔐".repeat(19);
    const badUser = new User({ name: "Test", email: "test@example.com", password: emojiOver72 });
    await assert.rejects(() => badUser.validate(), (err) => Boolean(err.errors.password));

    const validUser = new User({
      name: "Valid User",
      email: "VALID@Example.com",
      password: "ValidPassword!123",
    });
    await validUser.validate();
    assert.equal(validUser.email, "valid@example.com");
    assert.equal(validUser.toJSON().password, undefined);
    assert.equal(validUser.toSafeObject().password, undefined);
  });

  it("enforces JobApplication owner, required fields, enums, and safe URLs", async () => {
    const missingOwner = new JobApplication({ company: "Acme", role: "Dev" });
    await assert.rejects(() => missingOwner.validate(), (err) => Boolean(err.errors.owner));

    const badUrl = new JobApplication({
      owner: new mongoose.Types.ObjectId(),
      company: "Acme",
      role: "Dev",
      jobUrl: "javascript:alert(1)",
    });
    await assert.rejects(() => badUrl.validate(), (err) => Boolean(err.errors.jobUrl));

    const valid = new JobApplication({
      owner: new mongoose.Types.ObjectId(),
      company: "Acme",
      role: "Engineer",
      jobUrl: "https://example.com/job",
      workMode: "Remote",
      status: "Applied",
    });
    await valid.validate();
  });

  it("hides stack traces and internal 500 messages in production", () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      let statusCode = 0;
      let body = null;
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(payload) {
          body = payload;
          return this;
        },
      };

      let notFoundErr = null;
      notFoundHandler({ method: "GET", originalUrl: "/api/missing" }, {}, (err) => {
        notFoundErr = err;
      });
      errorHandler(notFoundErr, { method: "GET", originalUrl: "/api/missing" }, res, () => {});
      assert.equal(statusCode, 404);
      assert.equal(body.success, false);

      const serverErr = new Error("Sensitive internal error");
      errorHandler(serverErr, { method: "GET", originalUrl: "/api/fail" }, res, () => {});
      assert.equal(statusCode, 500);
      assert.equal(body.message, "Internal server error");
      assert.equal(body.stack, undefined);
    } finally {
      if (prevEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevEnv;
    }
  });
});

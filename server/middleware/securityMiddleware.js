const crypto = require("crypto");
const { rateLimit } = require("express-rate-limit");
const { CSRF_COOKIE_NAME } = require("../config/auth");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Recursively checks an object for MongoDB operator injection or prototype-pollution keys.
 */
const hasUnsafeKey = (value, depth = 0) => {
  if (!value || typeof value !== "object" || depth > 10) return false;

  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeKey(item, depth + 1));
  }

  for (const key of Object.keys(value)) {
    if (
      key.startsWith("$") ||
      key.includes("[$") ||
      key.includes(".") ||
      FORBIDDEN_KEYS.has(key)
    ) {
      return true;
    }
    if (hasUnsafeKey(value[key], depth + 1)) {
      return true;
    }
  }
  return false;
};

/**
 * Blocks NoSQL operator injection ($gt, $ne, dotted paths) and prototype pollution keys
 * in request bodies and query parameters (compatible with Express 5 read-only req.query).
 */
const preventNoSqlInjection = (req, _res, next) => {
  if (hasUnsafeKey(req.body) || hasUnsafeKey(req.query)) {
    const error = new Error("Invalid request payload or query syntax");
    error.statusCode = 400;
    return next(error);
  }
  return next();
};

/**
 * Disables caching for authentication and private user-specific API responses.
 */
const noStoreCache = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  return next();
};

/**
 * Constant-time string comparison for CSRF tokens.
 */
const safeTokensEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
};

/**
 * Double-submit cookie CSRF protection + Origin check for state-changing requests.
 */
const createCsrfProtection = (allowedOrigins) => (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.headers.origin;
  if (origin && !allowedOrigins.includes(origin)) {
    const error = new Error("Cross-origin request denied");
    error.statusCode = 403;
    return next(error);
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers["x-csrf-token"];

  if (!safeTokensEqual(cookieToken, headerToken)) {
    const error = new Error("Invalid or missing CSRF token");
    error.statusCode = 403;
    return next(error);
  }

  return next();
};

/**
 * General API rate limiter to prevent abusive traffic spikes.
 */
const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please slow down and try again shortly.",
  },
});

module.exports = {
  hasUnsafeKey,
  preventNoSqlInjection,
  noStoreCache,
  createCsrfProtection,
  apiRateLimiter,
};

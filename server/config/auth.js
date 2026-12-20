const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const MIN_SECRET_LENGTH = 32;
const DEFAULT_ACCESS_EXPIRES_IN = "15m";
const DEFAULT_REFRESH_DAYS = 7;
const JWT_ALGORITHM = "HS256";

const ACCESS_COOKIE_NAME = "ct_access";
const REFRESH_COOKIE_NAME = "ct_refresh";
const CSRF_COOKIE_NAME = "ct_csrf";

const parseDurationToMs = (value, fallbackMs) => {
  if (typeof value !== "string") return fallbackMs;
  const match = value.trim().match(/^(\d+)([smhd])$/);
  if (!match) return fallbackMs;
  const amount = Number.parseInt(match[1], 10);
  const multipliers = { s: 1000, m: 60 * 1000, h: 3600 * 1000, d: 86400 * 1000 };
  return amount * multipliers[match[2]];
};

/**
 * Determines secure cookie flags.
 * Uses Secure automatically when NODE_ENV=production unless explicitly overridden via COOKIE_SECURE.
 */
const getCookieSecurity = () => {
  const isProduction = process.env.NODE_ENV === "production";
  const secure =
    process.env.COOKIE_SECURE === "true"
      ? true
      : process.env.COOKIE_SECURE === "false"
        ? false
        : isProduction;

  return { secure, sameSite: "lax" };
};

/**
 * Validates and returns JWT and session configuration from environment variables.
 * Never logs or exposes JWT_SECRET.
 */
const getJwtConfig = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || typeof secret !== "string" || secret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET is missing or too short. Set a random secret of at least ${MIN_SECRET_LENGTH} characters in server/.env (see server/.env.example).`
    );
  }

  const accessExpiresIn =
    process.env.ACCESS_TOKEN_EXPIRES_IN && process.env.ACCESS_TOKEN_EXPIRES_IN.trim()
      ? process.env.ACCESS_TOKEN_EXPIRES_IN.trim()
      : DEFAULT_ACCESS_EXPIRES_IN;
  const accessMaxAgeMs = parseDurationToMs(accessExpiresIn, 15 * 60 * 1000);

  const rawRefreshDays = Number.parseInt(process.env.REFRESH_TOKEN_DAYS || "", 10);
  const refreshDays =
    Number.isInteger(rawRefreshDays) && rawRefreshDays >= 1 && rawRefreshDays <= 90
      ? rawRefreshDays
      : DEFAULT_REFRESH_DAYS;
  const refreshMaxAgeMs = refreshDays * 24 * 60 * 60 * 1000;

  return {
    secret,
    accessExpiresIn,
    accessMaxAgeMs,
    refreshDays,
    refreshMaxAgeMs,
  };
};

/**
 * Signs a short-lived access JWT containing sub, type, authVersion (ver), and optional session familyId (sid).
 */
const signAccessToken = (userId, authVersion = 0, sessionFamilyId = null) => {
  const { secret, accessExpiresIn } = getJwtConfig();
  const payload = { sub: String(userId), type: "access", ver: authVersion };
  if (typeof sessionFamilyId === "string" && sessionFamilyId) {
    payload.sid = sessionFamilyId;
  }
  return jwt.sign(payload, secret, {
    algorithm: JWT_ALGORITHM,
    expiresIn: accessExpiresIn,
  });
};

/**
 * Verifies an access JWT strictly with HS256 and checks the token type claim.
 */
const verifyAccessToken = (token) => {
  const { secret } = getJwtConfig();
  const payload = jwt.verify(token, secret, { algorithms: [JWT_ALGORITHM] });
  if (payload?.type !== "access") {
    throw new Error("Invalid token type");
  }
  return payload;
};

const generateOpaqueToken = (bytes = 48) => crypto.randomBytes(bytes).toString("hex");

const hashToken = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

const setAuthCookies = (res, accessToken, refreshToken) => {
  const { secure, sameSite } = getCookieSecurity();
  const { accessMaxAgeMs, refreshMaxAgeMs } = getJwtConfig();

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api",
    maxAge: accessMaxAgeMs,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api/auth",
    maxAge: refreshMaxAgeMs,
  });
};

const clearAuthCookies = (res) => {
  const { secure, sameSite } = getCookieSecurity();

  res.clearCookie(ACCESS_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api",
  });

  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite,
    path: "/api/auth",
  });
};

const setCsrfCookie = (res, csrfToken) => {
  const { secure, sameSite } = getCookieSecurity();

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure,
    sameSite,
    path: "/",
    maxAge: 24 * 60 * 60 * 1000,
  });
};

const clearCsrfCookie = (res) => {
  const { secure, sameSite } = getCookieSecurity();

  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure,
    sameSite,
    path: "/",
  });
};

module.exports = {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  getCookieSecurity,
  getJwtConfig,
  signAccessToken,
  verifyAccessToken,
  generateOpaqueToken,
  hashToken,
  setAuthCookies,
  clearAuthCookies,
  setCsrfCookie,
  clearCsrfCookie,
};

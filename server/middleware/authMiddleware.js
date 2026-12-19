const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const { ACCESS_COOKIE_NAME, verifyAccessToken } = require("../config/auth");
const { User } = require("../models/User");

const createAuthError = (message) => {
  const error = new Error(message);
  error.statusCode = 401;
  return error;
};

/**
 * Limits repeated register/login attempts per IP to mitigate brute-force attacks.
 */
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many authentication attempts. Please try again later.",
  },
});

/**
 * Rate limiter specifically for refresh token rotation endpoint.
 */
const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many session refresh attempts. Please sign in again later.",
  },
});

/**
 * Verifies the short-lived HttpOnly access cookie and attaches the authenticated user to req.user.
 */
const requireAuth = async (req, _res, next) => {
  const token = req.cookies?.[ACCESS_COOKIE_NAME];
  if (!token || typeof token !== "string" || !token.trim()) {
    return next(createAuthError("Authentication token is required"));
  }

  let payload;
  try {
    payload = verifyAccessToken(token.trim());
  } catch (error) {
    if (error?.name === "TokenExpiredError") {
      return next(createAuthError("Token has expired"));
    }
    return next(createAuthError("Invalid authentication token"));
  }

  const userId = payload?.sub;
  const isStrictObjectId =
    typeof userId === "string" &&
    mongoose.Types.ObjectId.isValid(userId) &&
    String(new mongoose.Types.ObjectId(userId)) === userId;

  if (!isStrictObjectId) {
    return next(createAuthError("Invalid authentication token"));
  }

  const user = await User.findById(userId).select("-password");
  if (!user) {
    return next(createAuthError("Account no longer exists"));
  }

  req.user = user.toSafeObject();
  return next();
};

module.exports = {
  authRateLimiter,
  refreshRateLimiter,
  requireAuth,
};

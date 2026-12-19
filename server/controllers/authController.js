const crypto = require("crypto");
const {
  CSRF_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  clearCsrfCookie,
  generateOpaqueToken,
  getJwtConfig,
  hashToken,
  setAuthCookies,
  setCsrfCookie,
  signAccessToken,
} = require("../config/auth");
const { RefreshSession } = require("../models/RefreshSession");
const { User } = require("../models/User");

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const getSafeUserAgent = (req) => {
  const ua = req.headers["user-agent"];
  return typeof ua === "string" ? ua.slice(0, 256) : "";
};

/**
 * Creates a new refresh session record and sets both HttpOnly auth cookies.
 */
const issueSessionCookies = async (req, res, userId, familyId = crypto.randomUUID()) => {
  const { refreshMaxAgeMs } = getJwtConfig();
  const accessToken = signAccessToken(userId);
  const refreshToken = generateOpaqueToken(48);
  const tokenHash = hashToken(refreshToken);

  await RefreshSession.create({
    user: userId,
    familyId,
    tokenHash,
    expiresAt: new Date(Date.now() + refreshMaxAgeMs),
    userAgent: getSafeUserAgent(req),
  });

  setAuthCookies(res, accessToken, refreshToken);
  return { tokenHash, familyId };
};

/**
 * GET /api/auth/csrf
 * Issues or reuses the double-submit CSRF cookie and returns the token for X-CSRF-Token headers.
 */
const getCsrfToken = (req, res) => {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const csrfToken =
    typeof existing === "string" && /^[a-f0-9]{64}$/.test(existing)
      ? existing
      : generateOpaqueToken(32);

  setCsrfCookie(res, csrfToken);

  return res.status(200).json({
    success: true,
    data: { csrfToken },
  });
};

/**
 * POST /api/auth/register
 * Registers a user, starts a rotating refresh session, and sets HttpOnly cookies (no tokens in body).
 */
const register = async (req, res) => {
  const { name, email, password } = req.sanitizedBody;

  const existingUser = await User.findOne({ email }).select("_id").lean();
  if (existingUser) {
    throw createHttpError(409, "An account with this email already exists");
  }

  const user = await User.create({ name, email, password });
  await issueSessionCookies(req, res, user._id);

  return res.status(201).json({
    success: true,
    message: "Account registered successfully",
    data: {
      user: user.toSafeObject(),
    },
  });
};

/**
 * POST /api/auth/login
 * Authenticates credentials, starts a rotating refresh session, and sets HttpOnly cookies.
 */
const login = async (req, res) => {
  const { email, password } = req.sanitizedBody;

  const user = await User.findOne({ email }).select("+password");
  if (!user) {
    throw createHttpError(401, "Invalid email or password");
  }

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) {
    throw createHttpError(401, "Invalid email or password");
  }

  await issueSessionCookies(req, res, user._id);

  return res.status(200).json({
    success: true,
    message: "Logged in successfully",
    data: {
      user: user.toSafeObject(),
    },
  });
};

/**
 * POST /api/auth/refresh
 * Rotates the refresh token using single-use replay detection.
 * Reusing an already-rotated/revoked refresh token revokes the entire session family.
 */
const refresh = async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
    clearAuthCookies(res);
    throw createHttpError(401, "Session expired. Please sign in again.");
  }

  const incomingHash = hashToken(rawRefreshToken);
  const existingSession = await RefreshSession.findOne({ tokenHash: incomingHash });

  if (!existingSession) {
    clearAuthCookies(res);
    throw createHttpError(401, "Invalid session. Please sign in again.");
  }

  const now = new Date();

  // Replay detection: a previously rotated or revoked refresh token was reused
  if (existingSession.revokedAt !== null) {
    await RefreshSession.updateMany(
      { familyId: existingSession.familyId, revokedAt: null },
      { $set: { revokedAt: now } }
    );
    clearAuthCookies(res);
    throw createHttpError(401, "Session revoked. Please sign in again.");
  }

  if (existingSession.expiresAt <= now) {
    await RefreshSession.updateOne(
      { _id: existingSession._id, revokedAt: null },
      { $set: { revokedAt: now } }
    );
    clearAuthCookies(res);
    throw createHttpError(401, "Session expired. Please sign in again.");
  }

  const user = await User.findById(existingSession.user).select("-password");
  if (!user) {
    await RefreshSession.updateMany(
      { familyId: existingSession.familyId, revokedAt: null },
      { $set: { revokedAt: now } }
    );
    clearAuthCookies(res);
    throw createHttpError(401, "Account no longer exists");
  }

  const { refreshMaxAgeMs } = getJwtConfig();
  const nextRefreshToken = generateOpaqueToken(48);
  const nextTokenHash = hashToken(nextRefreshToken);

  // Atomically mark current refresh token as rotated; concurrent duplicate hits see null
  const rotated = await RefreshSession.findOneAndUpdate(
    { _id: existingSession._id, revokedAt: null },
    { $set: { revokedAt: now, replacedByHash: nextTokenHash } },
    { returnDocument: "after" }
  );

  if (!rotated) {
    await RefreshSession.updateMany(
      { familyId: existingSession.familyId, revokedAt: null },
      { $set: { revokedAt: now } }
    );
    clearAuthCookies(res);
    throw createHttpError(401, "Session revoked. Please sign in again.");
  }

  await RefreshSession.create({
    user: user._id,
    familyId: existingSession.familyId,
    tokenHash: nextTokenHash,
    expiresAt: new Date(Date.now() + refreshMaxAgeMs),
    userAgent: getSafeUserAgent(req),
  });

  const nextAccessToken = signAccessToken(user._id);
  setAuthCookies(res, nextAccessToken, nextRefreshToken);

  return res.status(200).json({
    success: true,
    data: {
      user: user.toSafeObject(),
    },
  });
};

/**
 * POST /api/auth/logout
 * Revokes the entire refresh session family in MongoDB and clears all auth/CSRF cookies.
 */
const logout = async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (rawRefreshToken && typeof rawRefreshToken === "string") {
    const tokenHash = hashToken(rawRefreshToken);
    const session = await RefreshSession.findOne({ tokenHash }).select("familyId").lean();
    if (session?.familyId) {
      await RefreshSession.updateMany(
        { familyId: session.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }
  }

  clearAuthCookies(res);
  clearCsrfCookie(res);

  return res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
};

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile from the HttpOnly access cookie.
 */
const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      user: req.user,
    },
  });
};

/**
 * PATCH /api/auth/preferences
 * Updates allowed user preferences (currently weeklyGoal only).
 */
const updatePreferences = async (req, res) => {
  const { weeklyGoal } = req.sanitizedBody;

  const updated = await User.findByIdAndUpdate(
    req.user.id,
    { $set: { weeklyGoal } },
    { returnDocument: "after", runValidators: true }
  ).select("-password");

  if (!updated) {
    throw createHttpError(404, "Account not found");
  }

  return res.status(200).json({
    success: true,
    message: "Preferences updated successfully",
    data: {
      user: updated.toSafeObject(),
    },
  });
};

module.exports = {
  getCsrfToken,
  register,
  login,
  refresh,
  logout,
  getMe,
  updatePreferences,
};

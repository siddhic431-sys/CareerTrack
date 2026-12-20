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
const { JobApplication } = require("../models/JobApplication");
const { StatusHistory } = require("../models/StatusHistory");
const { Interview } = require("../models/Interview");
const { Reminder } = require("../models/Reminder");
const { Notification } = require("../models/Notification");
const { Resume } = require("../models/Resume");
const { ResumeFile } = require("../models/ResumeFile");
const { ResumeQuota } = require("../models/ResumeQuota");
const { ResumeAnalysis } = require("../models/ResumeAnalysis");
const { AnalysisQuota } = require("../models/AnalysisQuota");
const { withTransaction } = require("../utils/transaction");
const {
  CLOSED_APPLICATION_STATUSES,
  syncApplicationFollowUpReminder,
  syncInterviewReminders,
} = require("../utils/reminders");

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const getSafeUserAgent = (req) => {
  const ua = req.headers["user-agent"];
  return typeof ua === "string" ? ua.slice(0, 256) : "";
};

const parseBrowserLabel = (ua = "") => {
  if (!ua) return "Unknown browser or client";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  else if (/curl|node|fetch/i.test(ua)) browser = "API / automated client";

  let os = "";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad/i.test(ua)) os = "iOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return os ? `${browser} on ${os}` : browser;
};

const getCurrentSessionFamilyId = async (req) => {
  const raw = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!raw || typeof raw !== "string") return null;
  const doc = await RefreshSession.findOne({
    tokenHash: hashToken(raw),
    user: req.user.id,
  })
    .select("familyId")
    .lean();
  return doc?.familyId || null;
};

const issueSessionCookies = async (
  req,
  res,
  userId,
  authVersion = 0,
  familyId = crypto.randomUUID()
) => {
  const { refreshMaxAgeMs } = getJwtConfig();
  const accessToken = signAccessToken(userId, authVersion, familyId);
  const refreshToken = generateOpaqueToken(48);
  const tokenHash = hashToken(refreshToken);

  await RefreshSession.create({
    user: userId,
    familyId,
    tokenHash,
    expiresAt: new Date(Date.now() + refreshMaxAgeMs),
    userAgent: getSafeUserAgent(req),
    lastActiveAt: new Date(),
  });

  setAuthCookies(res, accessToken, refreshToken);
  return { tokenHash, familyId };
};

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

const register = async (req, res) => {
  const { name, email, password } = req.sanitizedBody;

  const existingUser = await User.findOne({ email }).select("_id").lean();
  if (existingUser) {
    throw createHttpError(409, "An account with this email already exists");
  }

  const user = await User.create({ name, email, password });
  await issueSessionCookies(req, res, user._id, user.authVersion || 0);

  return res.status(201).json({
    success: true,
    message: "Account registered successfully",
    data: { user: user.toSafeObject() },
  });
};

const login = async (req, res) => {
  const { email, password } = req.sanitizedBody;

  const user = await User.findOne({ email }).select("+password");
  if (!user) throw createHttpError(401, "Invalid email or password");

  const isPasswordValid = await user.comparePassword(password);
  if (!isPasswordValid) throw createHttpError(401, "Invalid email or password");

  await issueSessionCookies(req, res, user._id, user.authVersion || 0);

  return res.status(200).json({
    success: true,
    message: "Logged in successfully",
    data: { user: user.toSafeObject() },
  });
};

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
    lastActiveAt: now,
  });

  const nextAccessToken = signAccessToken(user._id, user.authVersion || 0, existingSession.familyId);
  setAuthCookies(res, nextAccessToken, nextRefreshToken);

  return res.status(200).json({
    success: true,
    data: { user: user.toSafeObject() },
  });
};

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

const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: { user: req.user },
  });
};

/**
 * GET /api/auth/profile
 */
const getProfile = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: { user: req.user },
  });
};

/**
 * PATCH /api/auth/profile
 */
const updateProfile = async (req, res) => {
  const updated = await User.findByIdAndUpdate(
    req.user.id,
    { $set: req.sanitizedBody },
    { returnDocument: "after", runValidators: true }
  ).select("-password");

  if (!updated) throw createHttpError(404, "Account not found");

  return res.status(200).json({
    success: true,
    message: "Profile updated successfully",
    data: { user: updated.toSafeObject() },
  });
};

/**
 * GET /api/auth/preferences
 */
const getPreferences = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      weeklyGoal: req.user.weeklyGoal,
      experienceLevel: req.user.experienceLevel,
      targetRoles: req.user.targetRoles,
      preferredIndustries: req.user.preferredIndustries,
      preferredLocations: req.user.preferredLocations,
      preferredWorkModes: req.user.preferredWorkModes,
      preferredEmploymentTypes: req.user.preferredEmploymentTypes,
      timezone: req.user.timezone,
      timeFormat: req.user.timeFormat,
      dateFormat: req.user.dateFormat,
      appearance: req.user.appearance,
      notificationPreferences: req.user.notificationPreferences,
    },
  });
};

/**
 * PATCH /api/auth/preferences
 * Updates career, regional, and notification preferences.
 * When timezone or interview lead times change, reconciles pending auto-reminders idempotently.
 */
const updatePreferences = async (req, res) => {
  const tzChanged =
    Object.prototype.hasOwnProperty.call(req.sanitizedBody, "timezone") &&
    req.sanitizedBody.timezone !== req.user.timezone;

  const prepLeadChanged =
    Object.prototype.hasOwnProperty.call(
      req.sanitizedBody,
      "notificationPreferences.interviewPrepLeadMinutes"
    ) &&
    req.sanitizedBody["notificationPreferences.interviewPrepLeadMinutes"] !==
      req.user.notificationPreferences?.interviewPrepLeadMinutes;

  const remLeadChanged =
    Object.prototype.hasOwnProperty.call(
      req.sanitizedBody,
      "notificationPreferences.interviewReminderLeadMinutes"
    ) &&
    req.sanitizedBody["notificationPreferences.interviewReminderLeadMinutes"] !==
      req.user.notificationPreferences?.interviewReminderLeadMinutes;

  const updated = await User.findByIdAndUpdate(
    req.user.id,
    { $set: req.sanitizedBody },
    { returnDocument: "after", runValidators: true }
  ).select("-password");

  if (!updated) throw createHttpError(404, "Account not found");
  const safeUser = updated.toSafeObject();

  // Safely reconcile pending auto-reminders on timezone change
  if (tzChanged) {
    const apps = await JobApplication.find({
      owner: req.user.id,
      nextFollowUpDate: { $type: "date" },
      status: { $nin: CLOSED_APPLICATION_STATUSES },
    })
      .select("_id owner company role status nextFollowUpDate")
      .limit(200)
      .lean();

    for (const app of apps) {
      await syncApplicationFollowUpReminder(app, null, { timeZone: safeUser.timezone });
    }
  }

  // Reconcile pending interview reminders when lead times change
  if (prepLeadChanged || remLeadChanged) {
    const now = new Date();
    const interviews = await Interview.find({
      owner: req.user.id,
      status: "Scheduled",
      startAt: { $gt: now },
    })
      .populate("application", "_id company role")
      .select("_id owner application title roundNumber interviewType startAt timezone status")
      .limit(200)
      .lean();

    for (const iv of interviews) {
      await syncInterviewReminders(iv, iv.application, null, now, {
        prepLeadMinutes: safeUser.notificationPreferences.interviewPrepLeadMinutes,
        reminderLeadMinutes: safeUser.notificationPreferences.interviewReminderLeadMinutes,
      });
    }
  }

  return res.status(200).json({
    success: true,
    message: "Preferences updated successfully",
    data: { user: safeUser },
  });
};

/**
 * POST /api/auth/change-password
 * Atomically updates password, bumps authVersion (invalidating ALL existing access tokens),
 * revokes ALL refresh sessions, and clears auth cookies.
 */
const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.sanitizedBody;

  const user = await User.findById(req.user.id).select("+password");
  if (!user) throw createHttpError(404, "Account not found");

  const valid = await user.comparePassword(currentPassword);
  if (!valid) throw createHttpError(401, "Current password is incorrect");

  const now = new Date();
  await withTransaction(async (session) => {
    user.password = newPassword;
    user.authVersion = (typeof user.authVersion === "number" ? user.authVersion : 0) + 1;
    await user.save({ session });

    await RefreshSession.updateMany(
      { user: user._id, revokedAt: null },
      { $set: { revokedAt: now } },
      { session }
    );
  });

  clearAuthCookies(res);
  clearCsrfCookie(res);

  return res.status(200).json({
    success: true,
    message: "Password changed successfully. Please sign in again.",
  });
};

/**
 * GET /api/auth/sessions
 * Groups rotated refresh tokens by familyId into logical active sessions.
 * Never exposes tokenHash, raw tokens, or internal secrets.
 */
const getSessions = async (req, res) => {
  const now = new Date();
  const currentFamilyId = await getCurrentSessionFamilyId(req);

  const docs = await RefreshSession.find({
    user: req.user.id,
    revokedAt: null,
    expiresAt: { $gt: now },
  })
    .select("familyId userAgent createdAt lastActiveAt expiresAt")
    .sort({ lastActiveAt: -1, createdAt: -1 })
    .limit(50)
    .lean();

  // Deduplicate by familyId and compute true earliest creation / latest activity
  const familyMap = new Map();
  for (const doc of docs) {
    const existing = familyMap.get(doc.familyId);
    const activeAt = doc.lastActiveAt || doc.createdAt;
    if (!existing) {
      familyMap.set(doc.familyId, {
        id: doc.familyId,
        isCurrent: Boolean(currentFamilyId && doc.familyId === currentFamilyId),
        browserLabel: parseBrowserLabel(doc.userAgent),
        createdAt: doc.createdAt,
        lastActiveAt: activeAt,
        expiresAt: doc.expiresAt,
      });
    } else {
      if (doc.createdAt < existing.createdAt) existing.createdAt = doc.createdAt;
      if (activeAt > existing.lastActiveAt) existing.lastActiveAt = activeAt;
      if (doc.expiresAt > existing.expiresAt) existing.expiresAt = doc.expiresAt;
    }
  }

  const sessions = Array.from(familyMap.values()).sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime();
  });

  return res.status(200).json({
    success: true,
    data: { sessions },
  });
};

/**
 * DELETE /api/auth/sessions/:id
 * Revokes a single logical session family belonging to the authenticated user.
 */
const revokeSession = async (req, res) => {
  const familyId = String(req.params.id || "").trim();
  if (!familyId || familyId.length > 80) {
    throw createHttpError(400, "Invalid session ID");
  }

  const now = new Date();
  const result = await RefreshSession.updateMany(
    { user: req.user.id, familyId, revokedAt: null },
    { $set: { revokedAt: now } }
  );

  if (result.matchedCount === 0) {
    throw createHttpError(404, "Active session not found");
  }

  const currentFamilyId = await getCurrentSessionFamilyId(req);
  if (currentFamilyId && currentFamilyId === familyId) {
    clearAuthCookies(res);
    clearCsrfCookie(res);
  }

  return res.status(200).json({
    success: true,
    message: "Session revoked successfully",
    data: { revoked: result.modifiedCount },
  });
};

/**
 * POST /api/auth/sessions/revoke-others
 * Signs out all session families except the current one.
 */
const revokeOtherSessions = async (req, res) => {
  const currentFamilyId = await getCurrentSessionFamilyId(req);
  if (!currentFamilyId) {
    throw createHttpError(400, "Current session could not be identified");
  }

  const result = await RefreshSession.updateMany(
    { user: req.user.id, familyId: { $ne: currentFamilyId }, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  return res.status(200).json({
    success: true,
    message: "All other sessions signed out",
    data: { revokedCount: result.modifiedCount || 0 },
  });
};

/**
 * POST /api/auth/sessions/revoke-all
 * Bumps authVersion (invalidating ALL access tokens immediately), revokes ALL sessions, clears cookies.
 */
const revokeAllSessions = async (req, res) => {
  const now = new Date();
  await withTransaction(async (session) => {
    await User.updateOne(
      { _id: req.user.id },
      { $inc: { authVersion: 1 } },
      { session }
    );
    await RefreshSession.updateMany(
      { user: req.user.id, revokedAt: null },
      { $set: { revokedAt: now } },
      { session }
    );
  });

  clearAuthCookies(res);
  clearCsrfCookie(res);

  return res.status(200).json({
    success: true,
    message: "All sessions signed out. Please sign in again.",
  });
};

/**
 * GET /api/auth/privacy-summary
 * Returns real owner-scoped record counts for Data & Privacy view.
 */
const getPrivacySummary = async (req, res) => {
  const ownerId = req.user.id;
  const [applications, interviews, reminders, notifications, resumes, quota] = await Promise.all([
    JobApplication.countDocuments({ owner: ownerId }),
    Interview.countDocuments({ owner: ownerId }),
    Reminder.countDocuments({ owner: ownerId }),
    Notification.countDocuments({ owner: ownerId }),
    Resume.countDocuments({ owner: ownerId }),
    ResumeQuota.findOne({ owner: ownerId }).select("totalBytes").lean(),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      createdAt: req.user.createdAt,
      counts: {
        applications,
        interviews,
        reminders,
        notifications,
        resumes,
        resumeStorageBytes: quota?.totalBytes || 0,
      },
    },
  });
};

/**
 * DELETE /api/auth/account
 * Permanently deletes the authenticated user and ALL owned data inside a single ACID transaction.
 */
const deleteAccount = async (req, res) => {
  const { currentPassword } = req.sanitizedBody;

  const user = await User.findById(req.user.id).select("+password");
  if (!user) throw createHttpError(404, "Account not found");

  const valid = await user.comparePassword(currentPassword);
  if (!valid) throw createHttpError(401, "Current password is incorrect");

  const userId = user._id;

  await withTransaction(async (session) => {
    await Notification.deleteMany({ owner: userId }, { session });
    await Reminder.deleteMany({ owner: userId }, { session });
    await Interview.deleteMany({ owner: userId }, { session });
    await StatusHistory.deleteMany({ owner: userId }, { session });
    await JobApplication.deleteMany({ owner: userId }, { session });
    await ResumeFile.deleteMany({ owner: userId }, { session });
    await Resume.deleteMany({ owner: userId }, { session });
    await ResumeQuota.deleteMany({ owner: userId }, { session });
    await ResumeAnalysis.deleteMany({ owner: userId }, { session });
    await AnalysisQuota.deleteMany({ owner: userId }, { session });
    await RefreshSession.deleteMany({ user: userId }, { session });
    await User.deleteOne({ _id: userId }, { session });
  });

  clearAuthCookies(res);
  clearCsrfCookie(res);

  return res.status(200).json({
    success: true,
    message: "Account and all associated data deleted permanently.",
  });
};

module.exports = {
  getCsrfToken,
  register,
  login,
  refresh,
  logout,
  getMe,
  getProfile,
  updateProfile,
  getPreferences,
  updatePreferences,
  changePassword,
  getSessions,
  revokeSession,
  revokeOtherSessions,
  revokeAllSessions,
  getPrivacySummary,
  deleteAccount,
};

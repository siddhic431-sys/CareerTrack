const express = require("express");
const {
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
} = require("../controllers/authController");
const {
  authRateLimiter,
  refreshRateLimiter,
  sensitiveActionRateLimiter,
  requireAuth,
} = require("../middleware/authMiddleware");
const {
  validateRegister,
  validateLogin,
  validateProfileUpdate,
  validatePreferences,
  validateChangePassword,
  validateDeleteAccount,
} = require("../middleware/validateAuth");

const router = express.Router();

router.get("/csrf", getCsrfToken);
router.post("/register", authRateLimiter, validateRegister, register);
router.post("/login", authRateLimiter, validateLogin, login);
router.post("/refresh", refreshRateLimiter, refresh);
router.post("/logout", logout);

router.get("/me", requireAuth, getMe);
router.get("/profile", requireAuth, getProfile);
router.patch("/profile", requireAuth, validateProfileUpdate, updateProfile);
router.get("/preferences", requireAuth, getPreferences);
router.patch("/preferences", requireAuth, validatePreferences, updatePreferences);

router.post("/change-password", requireAuth, sensitiveActionRateLimiter, validateChangePassword, changePassword);

router.get("/sessions", requireAuth, getSessions);
router.post("/sessions/revoke-others", requireAuth, revokeOtherSessions);
router.post("/sessions/revoke-all", requireAuth, revokeAllSessions);
router.delete("/sessions/:id", requireAuth, revokeSession);

router.get("/privacy-summary", requireAuth, getPrivacySummary);
router.delete("/account", requireAuth, sensitiveActionRateLimiter, validateDeleteAccount, deleteAccount);

module.exports = router;

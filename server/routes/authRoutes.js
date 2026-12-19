const express = require("express");
const {
  getCsrfToken,
  register,
  login,
  refresh,
  logout,
  getMe,
  updatePreferences,
} = require("../controllers/authController");
const {
  authRateLimiter,
  refreshRateLimiter,
  requireAuth,
} = require("../middleware/authMiddleware");
const {
  validateRegister,
  validateLogin,
  validatePreferences,
} = require("../middleware/validateAuth");

const router = express.Router();

router.get("/csrf", getCsrfToken);
router.post("/register", authRateLimiter, validateRegister, register);
router.post("/login", authRateLimiter, validateLogin, login);
router.post("/refresh", refreshRateLimiter, refresh);
router.post("/logout", logout);
router.get("/me", requireAuth, getMe);
router.patch("/preferences", requireAuth, validatePreferences, updatePreferences);

module.exports = router;

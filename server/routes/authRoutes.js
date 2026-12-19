const express = require("express");
const { register, login, getMe } = require("../controllers/authController");
const { authRateLimiter, requireAuth } = require("../middleware/authMiddleware");
const { validateRegister, validateLogin } = require("../middleware/validateAuth");

const router = express.Router();

router.post("/register", authRateLimiter, validateRegister, register);
router.post("/login", authRateLimiter, validateLogin, login);
router.get("/me", requireAuth, getMe);

module.exports = router;

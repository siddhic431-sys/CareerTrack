const { signAccessToken } = require("../config/auth");
const { User } = require("../models/User");

const createHttpError = (statusCode, message) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

/**
 * POST /api/auth/register
 * Registers a new user account with hashed password and returns a JWT.
 */
const register = async (req, res) => {
  const { name, email, password } = req.sanitizedBody;

  const existingUser = await User.findOne({ email }).select("_id").lean();
  if (existingUser) {
    throw createHttpError(409, "An account with this email already exists");
  }

  const user = await User.create({ name, email, password });
  const token = signAccessToken(user._id);

  return res.status(201).json({
    success: true,
    message: "Account registered successfully",
    data: {
      user: user.toSafeObject(),
      token,
    },
  });
};

/**
 * POST /api/auth/login
 * Authenticates an existing user and returns a JWT.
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

  const token = signAccessToken(user._id);

  return res.status(200).json({
    success: true,
    message: "Logged in successfully",
    data: {
      user: user.toSafeObject(),
      token,
    },
  });
};

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile (requires valid Bearer JWT).
 */
const getMe = async (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      user: req.user,
    },
  });
};

module.exports = {
  register,
  login,
  getMe,
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;
// bcrypt silently truncates passwords longer than 72 UTF-8 bytes
const MAX_PASSWORD_BYTES = 72;

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const createValidationError = (message, details = []) => {
  const error = new Error(message);
  error.statusCode = 400;
  error.details = details;
  return error;
};

/**
 * Validates registration input and allowlists strictly name, email, and password.
 */
const validateRegister = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }

  const { name, email, password } = req.body;
  const details = [];
  const sanitized = {};

  if (typeof name !== "string" || !name.trim()) {
    details.push({ field: "name", message: "Name is required" });
  } else {
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      details.push({ field: "name", message: "Name must be at least 2 characters" });
    } else if (trimmedName.length > 80) {
      details.push({ field: "name", message: "Name cannot exceed 80 characters" });
    } else {
      sanitized.name = trimmedName;
    }
  }

  if (typeof email !== "string" || !email.trim()) {
    details.push({ field: "email", message: "Email is required" });
  } else {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      details.push({ field: "email", message: "Please provide a valid email address" });
    } else {
      sanitized.email = normalizedEmail;
    }
  }

  if (typeof password !== "string" || !password) {
    details.push({ field: "password", message: "Password is required" });
  } else if (password.trim().length === 0) {
    details.push({ field: "password", message: "Password cannot be blank spaces" });
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    details.push({
      field: "password",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    });
  } else if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    details.push({
      field: "password",
      message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes`,
    });
  } else {
    sanitized.password = password;
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = sanitized;
  return next();
};

/**
 * Validates login input and allowlists strictly email and password.
 */
const validateLogin = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }

  const { email, password } = req.body;
  const details = [];
  const sanitized = {};

  if (typeof email !== "string" || !email.trim()) {
    details.push({ field: "email", message: "Email is required" });
  } else {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
      details.push({ field: "email", message: "Please provide a valid email address" });
    } else {
      sanitized.email = normalizedEmail;
    }
  }

  if (typeof password !== "string" || password.length === 0) {
    details.push({ field: "password", message: "Password is required" });
  } else if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    details.push({
      field: "password",
      message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes`,
    });
  } else {
    sanitized.password = password;
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = sanitized;
  return next();
};

/**
 * Validates authenticated user preference updates (strictly allowlists weeklyGoal).
 */
const validatePreferences = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }

  if (!Object.prototype.hasOwnProperty.call(req.body, "weeklyGoal")) {
    return next(
      createValidationError("Validation failed", [
        { field: "weeklyGoal", message: "weeklyGoal is required" },
      ])
    );
  }

  const raw = req.body.weeklyGoal;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 100) {
    return next(
      createValidationError("Validation failed", [
        {
          field: "weeklyGoal",
          message: "Weekly goal must be a whole number between 1 and 100",
        },
      ])
    );
  }

  req.sanitizedBody = { weeklyGoal: raw };
  return next();
};

module.exports = {
  validateRegister,
  validateLogin,
  validatePreferences,
};

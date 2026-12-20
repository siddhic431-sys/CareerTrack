const {
  EXPERIENCE_LEVELS,
  AVATAR_COLORS,
  WORK_MODE_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  TIME_FORMATS,
  DATE_FORMATS,
  APPEARANCE_MODES,
  PREP_LEAD_OPTIONS,
  REMINDER_LEAD_OPTIONS,
} = require("../models/User");
const { isValidTimeZone } = require("../utils/timezone");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;
const ACCOUNT_DELETE_PHRASE = "DELETE MY ACCOUNT";

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const createValidationError = (message, details = []) => {
  const error = new Error(message);
  error.statusCode = 400;
  error.details = details;
  return error;
};

const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const validateStringArray = (raw, field, { maxItems = 15, maxLen = 60, allowed = null }, details) => {
  if (!Array.isArray(raw)) {
    details.push({ field, message: `${field} must be an array of strings` });
    return undefined;
  }
  if (raw.length > maxItems) {
    details.push({ field, message: `${field} cannot exceed ${maxItems} items` });
    return undefined;
  }
  const cleaned = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      details.push({ field, message: `All ${field} entries must be strings` });
      return undefined;
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > maxLen) {
      details.push({ field, message: `Each ${field} entry cannot exceed ${maxLen} characters` });
      return undefined;
    }
    if (allowed && !allowed.includes(trimmed)) {
      details.push({ field, message: `Invalid value "${trimmed}" in ${field}` });
      return undefined;
    }
    if (!cleaned.includes(trimmed)) cleaned.push(trimmed);
  }
  return cleaned;
};

const validatePasswordValue = (value, field, details) => {
  if (typeof value !== "string" || !value) {
    details.push({ field, message: "Password is required" });
    return false;
  }
  if (value.trim().length === 0) {
    details.push({ field, message: "Password cannot be blank spaces" });
    return false;
  }
  if (value.length < MIN_PASSWORD_LENGTH) {
    details.push({ field, message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    return false;
  }
  if (Buffer.byteLength(value, "utf8") > MAX_PASSWORD_BYTES) {
    details.push({ field, message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes` });
    return false;
  }
  return true;
};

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

  if (validatePasswordValue(password, "password", details)) {
    sanitized.password = password;
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = sanitized;
  return next();
};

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
    details.push({ field: "password", message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes` });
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
 * Strictly allowlists editable profile fields (email, password, authVersion are never accepted here).
 */
const validateProfileUpdate = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }

  const body = req.body;
  const details = [];
  const sanitized = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2) {
      details.push({ field: "name", message: "Name must be at least 2 characters" });
    } else if (body.name.trim().length > 80) {
      details.push({ field: "name", message: "Name cannot exceed 80 characters" });
    } else {
      sanitized.name = body.name.trim();
    }
  }

  const optionalText = [
    ["headline", 120],
    ["bio", 1000],
    ["location", 120],
    ["targetJobTitle", 120],
  ];
  for (const [field, max] of optionalText) {
    if (body[field] !== undefined) {
      if (body[field] === null) {
        sanitized[field] = "";
      } else if (typeof body[field] !== "string") {
        details.push({ field, message: `${field} must be a string` });
      } else if (body[field].trim().length > max) {
        details.push({ field, message: `${field} cannot exceed ${max} characters` });
      } else {
        sanitized[field] = body[field].trim();
      }
    }
  }

  if (body.experienceLevel !== undefined) {
    const val = body.experienceLevel === null ? "" : body.experienceLevel;
    if (typeof val !== "string" || !EXPERIENCE_LEVELS.includes(val.trim())) {
      details.push({ field: "experienceLevel", message: "Invalid experience level" });
    } else {
      sanitized.experienceLevel = val.trim();
    }
  }

  for (const urlField of ["linkedinUrl", "githubUrl", "portfolioUrl"]) {
    if (body[urlField] !== undefined) {
      const val = body[urlField] === null ? "" : body[urlField];
      if (typeof val !== "string") {
        details.push({ field: urlField, message: `${urlField} must be a string` });
      } else if (val.trim().length > 2048) {
        details.push({ field: urlField, message: `${urlField} cannot exceed 2048 characters` });
      } else if (!isValidHttpUrl(val.trim())) {
        details.push({ field: urlField, message: `${urlField} must start with http:// or https://` });
      } else {
        sanitized[urlField] = val.trim();
      }
    }
  }

  if (body.avatarColor !== undefined) {
    if (typeof body.avatarColor !== "string" || !AVATAR_COLORS.includes(body.avatarColor.trim())) {
      details.push({ field: "avatarColor", message: "Invalid avatar color" });
    } else {
      sanitized.avatarColor = body.avatarColor.trim();
    }
  }

  if (Object.keys(sanitized).length === 0 && details.length === 0) {
    details.push({ field: "body", message: "Provide at least one profile field to update" });
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = sanitized;
  return next();
};

/**
 * Validates career, regional, and notification preferences (keeps weeklyGoal single source of truth).
 */
const validatePreferences = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }

  const body = req.body;
  const details = [];
  const sanitized = {};

  if (body.weeklyGoal !== undefined) {
    const raw = body.weeklyGoal;
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 100) {
      details.push({
        field: "weeklyGoal",
        message: "Weekly goal must be a whole number between 1 and 100",
      });
    } else {
      sanitized.weeklyGoal = raw;
    }
  }

  if (body.experienceLevel !== undefined) {
    const val = body.experienceLevel === null ? "" : body.experienceLevel;
    if (typeof val !== "string" || !EXPERIENCE_LEVELS.includes(val.trim())) {
      details.push({ field: "experienceLevel", message: "Invalid experience level" });
    } else {
      sanitized.experienceLevel = val.trim();
    }
  }

  if (body.targetRoles !== undefined) {
    const arr = validateStringArray(body.targetRoles, "targetRoles", { maxItems: 15, maxLen: 60 }, details);
    if (arr !== undefined) sanitized.targetRoles = arr;
  }
  if (body.preferredIndustries !== undefined) {
    const arr = validateStringArray(
      body.preferredIndustries,
      "preferredIndustries",
      { maxItems: 15, maxLen: 60 },
      details
    );
    if (arr !== undefined) sanitized.preferredIndustries = arr;
  }
  if (body.preferredLocations !== undefined) {
    const arr = validateStringArray(
      body.preferredLocations,
      "preferredLocations",
      { maxItems: 15, maxLen: 80 },
      details
    );
    if (arr !== undefined) sanitized.preferredLocations = arr;
  }
  if (body.preferredWorkModes !== undefined) {
    const arr = validateStringArray(
      body.preferredWorkModes,
      "preferredWorkModes",
      { maxItems: 5, maxLen: 30, allowed: WORK_MODE_OPTIONS },
      details
    );
    if (arr !== undefined) sanitized.preferredWorkModes = arr;
  }
  if (body.preferredEmploymentTypes !== undefined) {
    const arr = validateStringArray(
      body.preferredEmploymentTypes,
      "preferredEmploymentTypes",
      { maxItems: 5, maxLen: 30, allowed: EMPLOYMENT_TYPE_OPTIONS },
      details
    );
    if (arr !== undefined) sanitized.preferredEmploymentTypes = arr;
  }

  if (body.timezone !== undefined) {
    if (typeof body.timezone !== "string" || !isValidTimeZone(body.timezone.trim())) {
      details.push({ field: "timezone", message: "Invalid IANA timezone identifier" });
    } else {
      sanitized.timezone = body.timezone.trim();
    }
  }

  if (body.timeFormat !== undefined) {
    if (typeof body.timeFormat !== "string" || !TIME_FORMATS.includes(body.timeFormat.trim())) {
      details.push({ field: "timeFormat", message: 'Allowed values: "12h", "24h"' });
    } else {
      sanitized.timeFormat = body.timeFormat.trim();
    }
  }

  if (body.dateFormat !== undefined) {
    if (typeof body.dateFormat !== "string" || !DATE_FORMATS.includes(body.dateFormat.trim())) {
      details.push({ field: "dateFormat", message: `Allowed values: ${DATE_FORMATS.join(", ")}` });
    } else {
      sanitized.dateFormat = body.dateFormat.trim();
    }
  }

  if (body.appearance !== undefined) {
    if (typeof body.appearance !== "string" || !APPEARANCE_MODES.includes(body.appearance.trim())) {
      details.push({
        field: "appearance",
        message: `Allowed values: ${APPEARANCE_MODES.join(", ")}`,
      });
    } else {
      sanitized.appearance = body.appearance.trim();
    }
  }

  if (body.notificationPreferences !== undefined) {
    if (!isPlainObject(body.notificationPreferences)) {
      details.push({ field: "notificationPreferences", message: "Must be an object" });
    } else {
      const np = body.notificationPreferences;
      const npSanitized = {};
      for (const boolKey of ["applicationFollowUps", "interviewPrep", "interviewReminders", "customReminders"]) {
        if (np[boolKey] !== undefined) {
          if (typeof np[boolKey] !== "boolean") {
            details.push({ field: `notificationPreferences.${boolKey}`, message: "Must be a boolean" });
          } else {
            npSanitized[`notificationPreferences.${boolKey}`] = np[boolKey];
          }
        }
      }
      if (np.interviewPrepLeadMinutes !== undefined) {
        if (typeof np.interviewPrepLeadMinutes !== "number" || !PREP_LEAD_OPTIONS.includes(np.interviewPrepLeadMinutes)) {
          details.push({
            field: "notificationPreferences.interviewPrepLeadMinutes",
            message: `Allowed values (minutes): ${PREP_LEAD_OPTIONS.join(", ")}`,
          });
        } else {
          npSanitized["notificationPreferences.interviewPrepLeadMinutes"] = np.interviewPrepLeadMinutes;
        }
      }
      if (np.interviewReminderLeadMinutes !== undefined) {
        if (
          typeof np.interviewReminderLeadMinutes !== "number" ||
          !REMINDER_LEAD_OPTIONS.includes(np.interviewReminderLeadMinutes)
        ) {
          details.push({
            field: "notificationPreferences.interviewReminderLeadMinutes",
            message: `Allowed values (minutes): ${REMINDER_LEAD_OPTIONS.join(", ")}`,
          });
        } else {
          npSanitized["notificationPreferences.interviewReminderLeadMinutes"] =
            np.interviewReminderLeadMinutes;
        }
      }
      Object.assign(sanitized, npSanitized);
    }
  }

  if (Object.keys(sanitized).length === 0 && details.length === 0) {
    details.push({ field: "body", message: "Provide at least one preference field to update" });
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = sanitized;
  return next();
};

const validateChangePassword = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }
  const { currentPassword, newPassword, confirmPassword } = req.body;
  const details = [];

  if (typeof currentPassword !== "string" || !currentPassword) {
    details.push({ field: "currentPassword", message: "Current password is required" });
  } else if (Buffer.byteLength(currentPassword, "utf8") > MAX_PASSWORD_BYTES) {
    details.push({ field: "currentPassword", message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes` });
  }

  validatePasswordValue(newPassword, "newPassword", details);

  if (confirmPassword !== undefined && confirmPassword !== newPassword) {
    details.push({ field: "confirmPassword", message: "Passwords do not match" });
  }

  if (currentPassword && newPassword && currentPassword === newPassword) {
    details.push({
      field: "newPassword",
      message: "New password must be different from your current password",
    });
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = { currentPassword, newPassword };
  return next();
};

const validateDeleteAccount = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }
  const { currentPassword, confirmation } = req.body;
  const details = [];

  if (typeof currentPassword !== "string" || !currentPassword) {
    details.push({ field: "currentPassword", message: "Current password is required" });
  } else if (Buffer.byteLength(currentPassword, "utf8") > MAX_PASSWORD_BYTES) {
    details.push({ field: "currentPassword", message: `Password cannot exceed ${MAX_PASSWORD_BYTES} bytes` });
  }

  if (typeof confirmation !== "string" || confirmation.trim() !== ACCOUNT_DELETE_PHRASE) {
    details.push({
      field: "confirmation",
      message: `Type "${ACCOUNT_DELETE_PHRASE}" exactly to confirm account deletion`,
    });
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = { currentPassword };
  return next();
};

module.exports = {
  ACCOUNT_DELETE_PHRASE,
  validateRegister,
  validateLogin,
  validateProfileUpdate,
  validatePreferences,
  validateChangePassword,
  validateDeleteAccount,
};

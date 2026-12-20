const { REMINDER_TYPES, REMINDER_PRIORITIES } = require("../models/Reminder");
const { isValidTimeZone, zonedDateTimeToUtc } = require("../utils/timezone");

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const SNOOZE_PRESETS = Object.freeze(["15m", "1h", "tomorrow", "1w", "custom"]);
const LIFECYCLE_ACTIONS = Object.freeze(["complete", "reopen", "dismiss"]);

const isStrictObjectId = (value) =>
  typeof value === "string" && OBJECT_ID_REGEX.test(value.trim());

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const sendValidationError = (res, message, details) =>
  res.status(400).json({ success: false, message, details });

const validateReminderIdParam = (req, res, next) => {
  if (!isStrictObjectId(req.params.id)) {
    return sendValidationError(res, "Invalid reminder ID", [
      { field: "id", message: "Reminder ID must be a valid MongoDB ObjectId" },
    ]);
  }
  return next();
};

const validateNotificationIdParam = (req, res, next) => {
  if (!isStrictObjectId(req.params.id)) {
    return sendValidationError(res, "Invalid notification ID", [
      { field: "id", message: "Notification ID must be a valid MongoDB ObjectId" },
    ]);
  }
  return next();
};

const parseDueFields = (body, errors, warnings, isRequired) => {
  const hasLocal =
    body.date !== undefined || body.time !== undefined || body.dueDate !== undefined || body.dueTime !== undefined;
  const hasIso = body.dueAt !== undefined;

  const timezone =
    body.timezone !== undefined && body.timezone !== null && body.timezone !== ""
      ? typeof body.timezone === "string"
        ? body.timezone.trim()
        : ""
      : "UTC";

  if (body.timezone !== undefined && !isValidTimeZone(timezone)) {
    errors.push({ field: "timezone", message: "Invalid IANA timezone identifier" });
    return {};
  }

  if (hasLocal) {
    const dateStr = body.date ?? body.dueDate;
    const timeStr = body.time ?? body.dueTime ?? "09:00";
    if (!dateStr || typeof dateStr !== "string") {
      errors.push({ field: "date", message: "Valid due date (YYYY-MM-DD) is required" });
      return {};
    }
    const conv = zonedDateTimeToUtc({ dateStr, timeStr, timeZone: timezone });
    if (!conv.valid) {
      errors.push({ field: "time", message: conv.message });
      return {};
    }
    if (conv.isAmbiguous) {
      warnings.push({
        code: "AMBIGUOUS_DST_TIME",
        message: "Selected local time occurs twice due to daylight saving fallback; the earlier occurrence was used.",
      });
    }
    return { dueAt: conv.date, timezone };
  }

  if (hasIso) {
    const parsed = new Date(body.dueAt);
    if (Number.isNaN(parsed.getTime())) {
      errors.push({ field: "dueAt", message: "dueAt must be a valid ISO date/time" });
      return {};
    }
    return { dueAt: parsed, ...(body.timezone !== undefined ? { timezone } : {}) };
  }

  if (isRequired) {
    errors.push({ field: "date", message: "Due date and time are required" });
  }
  return body.timezone !== undefined ? { timezone } : {};
};

const parseExpectedVersion = (body, errors) => {
  if (
    body.expectedVersion === undefined ||
    body.expectedVersion === null ||
    typeof body.expectedVersion !== "number" ||
    !Number.isInteger(body.expectedVersion) ||
    body.expectedVersion < 0
  ) {
    errors.push({
      field: "expectedVersion",
      message: "expectedVersion (non-negative integer) is required to prevent conflicting updates",
    });
    return undefined;
  }
  return body.expectedVersion;
};

const validateCreateReminder = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return sendValidationError(res, "Request body must be a JSON object");
  }

  const body = req.body;
  const errors = [];
  const warnings = [];
  const sanitized = {};

  if (typeof body.title !== "string" || !body.title.trim()) {
    errors.push({ field: "title", message: "Reminder title is required" });
  } else if (body.title.trim().length > 140) {
    errors.push({ field: "title", message: "Reminder title cannot exceed 140 characters" });
  } else {
    sanitized.title = body.title.trim();
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      errors.push({ field: "description", message: "Description must be a string" });
    } else if (body.description.trim().length > 2000) {
      errors.push({ field: "description", message: "Description cannot exceed 2000 characters" });
    } else {
      sanitized.description = body.description.trim();
    }
  }

  if (body.type !== undefined) {
    if (typeof body.type !== "string" || !REMINDER_TYPES.includes(body.type.trim())) {
      errors.push({ field: "type", message: `Allowed values: ${REMINDER_TYPES.join(", ")}` });
    } else {
      sanitized.type = body.type.trim();
    }
  }

  if (body.priority !== undefined) {
    if (typeof body.priority !== "string" || !REMINDER_PRIORITIES.includes(body.priority.trim())) {
      errors.push({
        field: "priority",
        message: `Allowed values: ${REMINDER_PRIORITIES.join(", ")}`,
      });
    } else {
      sanitized.priority = body.priority.trim();
    }
  }

  if (body.application !== undefined && body.application !== null && body.application !== "") {
    if (!isStrictObjectId(body.application)) {
      errors.push({ field: "application", message: "application must be a valid ObjectId" });
    } else {
      sanitized.application = body.application.trim();
    }
  } else {
    sanitized.application = null;
  }

  if (body.interview !== undefined && body.interview !== null && body.interview !== "") {
    if (!isStrictObjectId(body.interview)) {
      errors.push({ field: "interview", message: "interview must be a valid ObjectId" });
    } else {
      sanitized.interview = body.interview.trim();
    }
  } else {
    sanitized.interview = null;
  }

  // Only allow safe client source tag ("manual" or "suggestion")
  sanitized.source = body.source === "suggestion" ? "suggestion" : "manual";

  const due = parseDueFields(body, errors, warnings, true);
  Object.assign(sanitized, due);

  if (errors.length > 0) {
    return sendValidationError(res, "Validation failed", errors);
  }

  if (sanitized.dueAt && sanitized.dueAt.getTime() < Date.now()) {
    warnings.push({
      code: "PAST_DUE",
      message: "This reminder is scheduled in the past.",
    });
  }

  req.sanitizedBody = sanitized;
  req.validationWarnings = warnings;
  return next();
};

const validateUpdateReminder = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return sendValidationError(res, "Request body must be a JSON object");
  }

  const body = req.body;
  const errors = [];
  const warnings = [];
  const sanitized = {};

  const expectedVersion = parseExpectedVersion(body, errors);

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      errors.push({ field: "title", message: "Reminder title cannot be empty" });
    } else if (body.title.trim().length > 140) {
      errors.push({ field: "title", message: "Reminder title cannot exceed 140 characters" });
    } else {
      sanitized.title = body.title.trim();
    }
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      errors.push({ field: "description", message: "Description must be a string" });
    } else if (body.description.trim().length > 2000) {
      errors.push({ field: "description", message: "Description cannot exceed 2000 characters" });
    } else {
      sanitized.description = body.description.trim();
    }
  }

  if (body.type !== undefined) {
    if (typeof body.type !== "string" || !REMINDER_TYPES.includes(body.type.trim())) {
      errors.push({ field: "type", message: `Allowed values: ${REMINDER_TYPES.join(", ")}` });
    } else {
      sanitized.type = body.type.trim();
    }
  }

  if (body.priority !== undefined) {
    if (typeof body.priority !== "string" || !REMINDER_PRIORITIES.includes(body.priority.trim())) {
      errors.push({
        field: "priority",
        message: `Allowed values: ${REMINDER_PRIORITIES.join(", ")}`,
      });
    } else {
      sanitized.priority = body.priority.trim();
    }
  }

  if (body.application !== undefined) {
    if (body.application === null || body.application === "") {
      sanitized.application = null;
    } else if (!isStrictObjectId(body.application)) {
      errors.push({ field: "application", message: "application must be a valid ObjectId" });
    } else {
      sanitized.application = body.application.trim();
    }
  }

  if (body.interview !== undefined) {
    if (body.interview === null || body.interview === "") {
      sanitized.interview = null;
    } else if (!isStrictObjectId(body.interview)) {
      errors.push({ field: "interview", message: "interview must be a valid ObjectId" });
    } else {
      sanitized.interview = body.interview.trim();
    }
  }

  const due = parseDueFields(body, errors, warnings, false);
  Object.assign(sanitized, due);

  if (Object.keys(sanitized).length === 0) {
    errors.push({ field: "body", message: "At least one updatable field is required" });
  }

  if (errors.length > 0) {
    return sendValidationError(res, "Validation failed", errors);
  }

  req.sanitizedBody = sanitized;
  req.expectedVersion = expectedVersion;
  req.validationWarnings = warnings;
  return next();
};

const validateCompleteReminder = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return sendValidationError(res, "Request body must be a JSON object");
  }
  const errors = [];
  const expectedVersion = parseExpectedVersion(req.body, errors);
  const rawAction = req.body.action === undefined ? "complete" : req.body.action;

  if (typeof rawAction !== "string" || !LIFECYCLE_ACTIONS.includes(rawAction.trim())) {
    errors.push({
      field: "action",
      message: `Allowed values: ${LIFECYCLE_ACTIONS.join(", ")}`,
    });
  }

  if (errors.length > 0) {
    return sendValidationError(res, "Validation failed", errors);
  }

  req.expectedVersion = expectedVersion;
  req.lifecycleAction = rawAction.trim();
  return next();
};

const validateSnoozeReminder = (req, res, next) => {
  if (!isPlainObject(req.body)) {
    return sendValidationError(res, "Request body must be a JSON object");
  }
  const errors = [];
  const expectedVersion = parseExpectedVersion(req.body, errors);
  const preset = req.body.preset;

  if (typeof preset !== "string" || !SNOOZE_PRESETS.includes(preset.trim())) {
    errors.push({
      field: "preset",
      message: `Allowed values: ${SNOOZE_PRESETS.join(", ")}`,
    });
  }

  if (preset === "custom") {
    if (!req.body.customDate || typeof req.body.customDate !== "string") {
      errors.push({ field: "customDate", message: "customDate (YYYY-MM-DD) is required" });
    }
    if (!req.body.customTime || typeof req.body.customTime !== "string") {
      errors.push({ field: "customTime", message: "customTime (HH:mm) is required" });
    }
  }

  if (req.body.timezone !== undefined && !isValidTimeZone(req.body.timezone)) {
    errors.push({ field: "timezone", message: "Invalid IANA timezone identifier" });
  }

  if (errors.length > 0) {
    return sendValidationError(res, "Validation failed", errors);
  }

  req.expectedVersion = expectedVersion;
  req.snoozePayload = {
    preset: preset.trim(),
    customDate: req.body.customDate,
    customTime: req.body.customTime,
    timezone: req.body.timezone || "UTC",
  };
  return next();
};

module.exports = {
  isStrictObjectId,
  validateReminderIdParam,
  validateNotificationIdParam,
  validateCreateReminder,
  validateUpdateReminder,
  validateCompleteReminder,
  validateSnoozeReminder,
};

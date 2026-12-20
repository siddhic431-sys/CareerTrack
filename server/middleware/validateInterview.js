const mongoose = require("mongoose");
const {
  INTERVIEW_OUTCOMES,
  INTERVIEW_STATUSES,
  INTERVIEW_TYPES,
  MEETING_MODES,
} = require("../models/Interview");
const { isValidTimeZone, zonedDateTimeToUtc } = require("../utils/timezone");

const STRING_MAX_LENGTHS = Object.freeze({
  title: 120,
  meetingUrl: 2048,
  location: 200,
  interviewerName: 120,
  preparationNotes: 4000,
  notes: 4000,
});

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isStrictObjectId = (value) =>
  typeof value === "string" &&
  mongoose.Types.ObjectId.isValid(value) &&
  String(new mongoose.Types.ObjectId(value)) === value;

const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const createValidationError = (message, details = []) => {
  const err = new Error(message);
  err.statusCode = 400;
  err.details = details;
  return err;
};

const validateInterviewId = (req, _res, next) => {
  if (!isStrictObjectId(req.params.id)) {
    return next(
      createValidationError("Invalid interview ID format", [
        { field: "id", message: "Invalid MongoDB ObjectId" },
      ])
    );
  }
  return next();
};

const parseIsoDate = (raw, field, details) => {
  if (typeof raw !== "string" && typeof raw !== "number" && !(raw instanceof Date)) {
    details.push({ field, message: `${field} must be a valid date/time` });
    return null;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    details.push({ field, message: `${field} must be a valid date/time` });
    return null;
  }
  return date;
};

const sanitizeAndValidateInterview = (body, { isUpdate }) => {
  if (!isPlainObject(body)) {
    throw createValidationError("Request body must be a JSON object");
  }

  const sanitized = {};
  const details = [];
  const warnings = [];

  // Linked application (create only — cannot reassign interview to a different application on PATCH)
  if (!isUpdate) {
    if (!isStrictObjectId(body.application)) {
      details.push({
        field: "application",
        message: "A valid job application ID is required",
      });
    } else {
      sanitized.application = body.application;
    }
  }

  // Timezone
  if (Object.prototype.hasOwnProperty.call(body, "timezone")) {
    if (typeof body.timezone !== "string" || !isValidTimeZone(body.timezone)) {
      details.push({
        field: "timezone",
        message: "Please provide a valid IANA timezone identifier",
      });
    } else {
      sanitized.timezone = body.timezone.trim();
    }
  } else if (!isUpdate) {
    sanitized.timezone = "UTC";
  }

  const effectiveTz = sanitized.timezone || "UTC";

  // Support either local wall-clock fields ({ date, startTime, endTime, timezone })
  // OR direct UTC ISO timestamps ({ startAt, endAt }).
  const hasLocalFields =
    Object.prototype.hasOwnProperty.call(body, "date") ||
    Object.prototype.hasOwnProperty.call(body, "startTime") ||
    Object.prototype.hasOwnProperty.call(body, "endTime");

  if (hasLocalFields) {
    const startConv = zonedDateTimeToUtc({
      dateStr: body.date,
      timeStr: body.startTime,
      timeZone: effectiveTz,
      resolveAmbiguous: body.resolveAmbiguous === "later" ? "later" : "earlier",
    });
    if (!startConv.valid) {
      details.push({ field: "startTime", message: startConv.message });
    } else {
      sanitized.startAt = startConv.date;
      if (startConv.isAmbiguous) {
        warnings.push({
          code: "AMBIGUOUS_TIME",
          message:
            "Start time falls in a daylight saving fallback hour; the selected offset was applied.",
        });
      }
    }

    const endConv = zonedDateTimeToUtc({
      dateStr: body.date,
      timeStr: body.endTime,
      timeZone: effectiveTz,
      resolveAmbiguous: body.resolveAmbig === "later" ? "later" : "earlier",
    });
    if (!endConv.valid) {
      details.push({ field: "endTime", message: endConv.message });
    } else {
      sanitized.endAt = endConv.date;
    }
  } else {
    if (Object.prototype.hasOwnProperty.call(body, "startAt")) {
      const start = parseIsoDate(body.startAt, "startAt", details);
      if (start) sanitized.startAt = start;
    } else if (!isUpdate) {
      details.push({ field: "startAt", message: "Start time is required" });
    }

    if (Object.prototype.hasOwnProperty.call(body, "endAt")) {
      const end = parseIsoDate(body.endAt, "endAt", details);
      if (end) sanitized.endAt = end;
    } else if (!isUpdate) {
      details.push({ field: "endAt", message: "End time is required" });
    }
  }

  if (sanitized.startAt && sanitized.endAt && sanitized.endAt <= sanitized.startAt) {
    details.push({
      field: "endAt",
      message: "End time must be later than start time",
    });
  }

  // String fields
  for (const field of Object.keys(STRING_MAX_LENGTHS)) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const raw = body[field];
    if (typeof raw !== "string") {
      details.push({ field, message: `${field} must be a string` });
      continue;
    }
    const trimmed = raw.trim();
    if (trimmed.length > STRING_MAX_LENGTHS[field]) {
      details.push({
        field,
        message: `${field} cannot exceed ${STRING_MAX_LENGTHS[field]} characters`,
      });
      continue;
    }
    if (field === "title" && !trimmed) {
      details.push({ field: "title", message: "Interview title is required" });
      continue;
    }
    if (field === "meetingUrl" && !isValidHttpUrl(trimmed)) {
      details.push({
        field: "meetingUrl",
        message: "Meeting URL must be a valid http:// or https:// URL",
      });
      continue;
    }
    sanitized[field] = trimmed;
  }

  if (!isUpdate && !Object.prototype.hasOwnProperty.call(body, "title")) {
    details.push({ field: "title", message: "Interview title is required" });
  }

  // Round number
  if (Object.prototype.hasOwnProperty.call(body, "roundNumber")) {
    const rn = body.roundNumber;
    if (typeof rn !== "number" || !Number.isInteger(rn) || rn < 1 || rn > 20) {
      details.push({
        field: "roundNumber",
        message: "Round number must be a whole number between 1 and 20",
      });
    } else {
      sanitized.roundNumber = rn;
    }
  }

  // Enum fields
  const enumChecks = [
    ["interviewType", INTERVIEW_TYPES],
    ["meetingMode", MEETING_MODES],
    ["status", INTERVIEW_STATUSES],
    ["outcome", INTERVIEW_OUTCOMES],
  ];
  for (const [field, allowed] of enumChecks) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const raw = body[field];
    if (typeof raw !== "string" || !allowed.includes(raw.trim())) {
      details.push({
        field,
        message: `Allowed values: ${allowed.join(", ")}`,
      });
    } else {
      sanitized[field] = raw.trim();
    }
  }

  // Optional optimistic concurrency version on PATCH
  let expectedVersion = undefined;
  if (isUpdate && Object.prototype.hasOwnProperty.call(body, "expectedVersion")) {
    if (
      typeof body.expectedVersion !== "number" ||
      !Number.isInteger(body.expectedVersion) ||
      body.expectedVersion < 0
    ) {
      details.push({
        field: "expectedVersion",
        message: "expectedVersion must be a non-negative integer",
      });
    } else {
      expectedVersion = body.expectedVersion;
    }
  }

  if (isUpdate && Object.keys(sanitized).length === 0 && details.length === 0) {
    throw createValidationError("No valid updatable fields provided");
  }

  if (details.length > 0) {
    throw createValidationError("Validation failed", details);
  }

  return { sanitized, warnings, expectedVersion };
};

const validateCreateInterview = (req, _res, next) => {
  try {
    const { sanitized, warnings } = sanitizeAndValidateInterview(req.body, { isUpdate: false });
    req.sanitizedBody = sanitized;
    req.validationWarnings = warnings;
    return next();
  } catch (err) {
    return next(err);
  }
};

const validateUpdateInterview = (req, _res, next) => {
  try {
    const { sanitized, warnings, expectedVersion } = sanitizeAndValidateInterview(req.body, {
      isUpdate: true,
    });
    req.sanitizedBody = sanitized;
    req.validationWarnings = warnings;
    req.expectedVersion = expectedVersion;
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  isStrictObjectId,
  validateInterviewId,
  validateCreateInterview,
  validateUpdateInterview,
};

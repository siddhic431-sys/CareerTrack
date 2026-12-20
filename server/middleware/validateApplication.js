const mongoose = require("mongoose");
const { WORK_MODES, APPLICATION_STATUSES } = require("../models/JobApplication");

const ALLOWED_FIELDS = Object.freeze([
  "company",
  "role",
  "location",
  "workMode",
  "status",
  "appliedDate",
  "salary",
  "jobUrl",
  "contactName",
  "contactEmail",
  "notes",
  "jobDescription",
  "nextFollowUpDate",
  "resume",
]);

const STRING_MAX_LENGTHS = Object.freeze({
  company: 120,
  role: 120,
  location: 120,
  salary: 80,
  jobUrl: 2048,
  contactName: 100,
  contactEmail: 254,
  notes: 5000,
  jobDescription: 20000,
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (_error) {
    return false;
  }
};

const createValidationError = (message, details = []) => {
  const error = new Error(message);
  error.statusCode = 400;
  error.details = details;
  return error;
};

/**
 * Validates that a route :id param is a strict 24-character hex MongoDB ObjectId.
 */
const validateObjectId = (req, _res, next) => {
  const { id } = req.params;
  const isStrictValid =
    mongoose.Types.ObjectId.isValid(id) &&
    String(new mongoose.Types.ObjectId(id)) === id;

  if (!isStrictValid) {
    return next(
      createValidationError("Invalid application ID format", [
        { field: "id", message: `"${id}" is not a valid MongoDB ObjectId` },
      ])
    );
  }

  return next();
};

/**
 * Extracts only allowlisted schema fields and validates types, formats, enums, and lengths.
 */
const sanitizeAndValidateBody = (body, { isUpdate }) => {
  if (!isPlainObject(body)) {
    throw createValidationError("Request body must be a JSON object");
  }

  const sanitized = {};
  const details = [];

  for (const field of ALLOWED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const rawValue = body[field];

    // Date fields: allow null or empty string (clears date), or valid date string/number
    if (field === "appliedDate" || field === "nextFollowUpDate") {
      if (rawValue === null || rawValue === "") {
        sanitized[field] = null;
        continue;
      }
      if (typeof rawValue !== "string" && typeof rawValue !== "number" && !(rawValue instanceof Date)) {
        details.push({ field, message: `${field} must be a valid date or null` });
        continue;
      }
      const parsedDate = new Date(rawValue);
      if (Number.isNaN(parsedDate.getTime())) {
        details.push({ field, message: `${field} must be a valid date` });
        continue;
      }
      sanitized[field] = parsedDate;
      continue;
    }

    // Optional linked resume ObjectId (null or "" clears link)
    if (field === "resume") {
      if (rawValue === null || rawValue === "") {
        sanitized.resume = null;
        continue;
      }
      if (
        typeof rawValue !== "string" ||
        !mongoose.Types.ObjectId.isValid(rawValue.trim()) ||
        String(new mongoose.Types.ObjectId(rawValue.trim())) !== rawValue.trim()
      ) {
        details.push({ field: "resume", message: "resume must be a valid ObjectId or null" });
        continue;
      }
      sanitized.resume = rawValue.trim();
      continue;
    }

    // All remaining fields must be strings
    if (typeof rawValue !== "string") {
      details.push({ field, message: `${field} must be a string` });
      continue;
    }

    const trimmed = rawValue.trim();

    if (field in STRING_MAX_LENGTHS && trimmed.length > STRING_MAX_LENGTHS[field]) {
      details.push({
        field,
        message: `${field} cannot exceed ${STRING_MAX_LENGTHS[field]} characters`,
      });
      continue;
    }

    if ((field === "company" || field === "role") && !trimmed) {
      details.push({
        field,
        message: `${field === "company" ? "Company name" : "Job role"} is required and cannot be empty`,
      });
      continue;
    }

    if (field === "workMode" && !WORK_MODES.includes(trimmed)) {
      details.push({
        field,
        message: `${trimmed} is not a valid work mode. Allowed values: ${WORK_MODES.join(", ")}`,
      });
      continue;
    }

    if (field === "status" && !APPLICATION_STATUSES.includes(trimmed)) {
      details.push({
        field,
        message: `${trimmed} is not a valid application status. Allowed values: ${APPLICATION_STATUSES.join(", ")}`,
      });
      continue;
    }

    if (field === "jobUrl" && !isValidHttpUrl(trimmed)) {
      details.push({
        field,
        message: "Job URL must be a valid http:// or https:// URL",
      });
      continue;
    }

    if (field === "contactEmail") {
      const normalized = trimmed.toLowerCase();
      if (normalized && !EMAIL_REGEX.test(normalized)) {
        details.push({
          field,
          message: "Contact email must be a valid email address",
        });
        continue;
      }
      sanitized[field] = normalized;
      continue;
    }

    sanitized[field] = trimmed;
  }

  // Required fields on creation
  if (!isUpdate) {
    if (!Object.prototype.hasOwnProperty.call(body, "company")) {
      details.push({ field: "company", message: "Company name is required" });
    }
    if (!Object.prototype.hasOwnProperty.call(body, "role")) {
      details.push({ field: "role", message: "Job role is required" });
    }
  } else if (Object.keys(sanitized).length === 0 && details.length === 0) {
    throw createValidationError(
      "No valid updatable fields provided",
      [{ field: "body", message: `Allowed fields: ${ALLOWED_FIELDS.join(", ")}` }]
    );
  }

  if (details.length > 0) {
    throw createValidationError("Validation failed", details);
  }

  return sanitized;
};

const validateCreateApplication = (req, _res, next) => {
  try {
    req.sanitizedBody = sanitizeAndValidateBody(req.body, { isUpdate: false });
    return next();
  } catch (error) {
    return next(error);
  }
};

const validateUpdateApplication = (req, _res, next) => {
  try {
    req.sanitizedBody = sanitizeAndValidateBody(req.body, { isUpdate: true });
    return next();
  } catch (error) {
    return next(error);
  }
};

const ALLOWED_STATUS_SOURCES = Object.freeze(["kanban", "status_api", "edit"]);

/**
 * Validates PATCH /api/applications/:id/status strictly (prevents mass assignment & client timestamps).
 */
const validateStatusUpdate = (req, _res, next) => {
  if (!isPlainObject(req.body)) {
    return next(createValidationError("Request body must be a JSON object"));
  }

  const { status, expectedStatus, expectedVersion, source } = req.body;
  const details = [];
  const sanitized = {};

  if (typeof status !== "string" || !APPLICATION_STATUSES.includes(status.trim())) {
    details.push({
      field: "status",
      message: `Allowed values: ${APPLICATION_STATUSES.join(", ")}`,
    });
  } else {
    sanitized.status = status.trim();
  }

  if (expectedStatus !== undefined) {
    if (
      typeof expectedStatus !== "string" ||
      !APPLICATION_STATUSES.includes(expectedStatus.trim())
    ) {
      details.push({
        field: "expectedStatus",
        message: `Allowed values: ${APPLICATION_STATUSES.join(", ")}`,
      });
    } else {
      sanitized.expectedStatus = expectedStatus.trim();
    }
  }

  if (expectedVersion !== undefined) {
    if (
      typeof expectedVersion !== "number" ||
      !Number.isInteger(expectedVersion) ||
      expectedVersion < 0
    ) {
      details.push({
        field: "expectedVersion",
        message: "expectedVersion must be a non-negative integer",
      });
    } else {
      sanitized.expectedVersion = expectedVersion;
    }
  }

  if (source !== undefined) {
    if (typeof source !== "string" || !ALLOWED_STATUS_SOURCES.includes(source.trim())) {
      details.push({
        field: "source",
        message: `Allowed values: ${ALLOWED_STATUS_SOURCES.join(", ")}`,
      });
    } else {
      sanitized.source = source.trim();
    }
  } else {
    sanitized.source = "status_api";
  }

  // Prevent stale clients from silently bypassing optimistic concurrency protection
  if (expectedStatus === undefined && expectedVersion === undefined) {
    details.push({
      field: "expectedVersion",
      message: "Provide expectedVersion or expectedStatus to prevent stale overwrites",
    });
  }

  if (details.length > 0) {
    return next(createValidationError("Validation failed", details));
  }

  req.sanitizedBody = sanitized;
  return next();
};

module.exports = {
  ALLOWED_FIELDS,
  validateObjectId,
  validateCreateApplication,
  validateUpdateApplication,
  validateStatusUpdate,
};

const { Interview, INTERVIEW_STATUSES } = require("../models/Interview");
const { JobApplication } = require("../models/JobApplication");
const { Reminder } = require("../models/Reminder");
const { Notification } = require("../models/Notification");
const { isStrictObjectId } = require("../middleware/validateInterview");
const { withTransaction } = require("../utils/transaction");
const { syncInterviewReminders } = require("../utils/reminders");

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const createHttpError = (statusCode, message, details) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
};

/**
 * Finds overlapping Scheduled interviews for the authenticated user (warning only, never blocks).
 */
const findOverlappingInterviews = async ({ ownerId, startAt, endAt, excludeId = null }) => {
  const filter = {
    owner: ownerId,
    status: "Scheduled",
    startAt: { $lt: endAt },
    endAt: { $gt: startAt },
  };
  if (excludeId) filter._id = { $ne: excludeId };

  return Interview.find(filter)
    .select("_id title startAt endAt timezone")
    .sort({ startAt: 1 })
    .limit(5)
    .lean();
};

/**
 * GET /api/interviews
 * Supports start/end ISO date-range filtering, application filter, status filter, upcoming=true, and bounded limit.
 */
const getInterviews = async (req, res) => {
  const { start, end, application, status, upcoming } = req.query;
  const filter = { owner: req.user.id };

  if (application !== undefined && application !== "") {
    if (!isStrictObjectId(application)) {
      throw createHttpError(400, "Invalid application filter", [
        { field: "application", message: "Must be a valid MongoDB ObjectId" },
      ]);
    }
    filter.application = application;
  }

  if (status !== undefined && status !== "") {
    if (typeof status !== "string" || !INTERVIEW_STATUSES.includes(status.trim())) {
      throw createHttpError(400, "Invalid status filter", [
        { field: "status", message: `Allowed values: ${INTERVIEW_STATUSES.join(", ")}` },
      ]);
    }
    filter.status = status.trim();
  }

  if (upcoming === "true") {
    filter.status = "Scheduled";
    filter.startAt = { ...(filter.startAt || {}), $gte: new Date() };
  }

  if (start !== undefined && start !== "") {
    const startDate = new Date(start);
    if (Number.isNaN(startDate.getTime())) {
      throw createHttpError(400, "Invalid start query parameter");
    }
    // Include any interview ending after range start so multi-day/midnight-crossing items appear
    filter.endAt = { ...(filter.endAt || {}), $gt: startDate };
  }

  if (end !== undefined && end !== "") {
    const endDate = new Date(end);
    if (Number.isNaN(endDate.getTime())) {
      throw createHttpError(400, "Invalid end query parameter");
    }
    filter.startAt = { ...(filter.startAt || {}), $lt: endDate };
  }

  let limit = DEFAULT_LIMIT;
  if (req.query.limit !== undefined && req.query.limit !== "") {
    if (typeof req.query.limit !== "string" || !/^\d+$/.test(req.query.limit.trim())) {
      throw createHttpError(400, "Invalid limit query parameter");
    }
    const parsed = Number.parseInt(req.query.limit.trim(), 10);
    if (parsed < 1 || parsed > MAX_LIMIT) {
      throw createHttpError(400, `limit must be between 1 and ${MAX_LIMIT}`);
    }
    limit = parsed;
  }

  const [interviews, total] = await Promise.all([
    Interview.find(filter)
      .populate("application", "company role status workMode location")
      .sort({ startAt: 1, _id: 1 })
      .limit(limit)
      .lean(),
    Interview.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: interviews,
    meta: {
      total,
      returned: interviews.length,
      limit,
      hasMore: interviews.length < total,
    },
  });
};

/**
 * POST /api/interviews
 * Verifies ownership of linked application, checks overlaps, and creates interview.
 */
const createInterview = async (req, res) => {
  const ownedApp = await JobApplication.findOne({
    _id: req.sanitizedBody.application,
    owner: req.user.id,
  })
    .select("_id company role status workMode location")
    .lean();

  if (!ownedApp) {
    throw createHttpError(404, "Associated job application not found");
  }

  const warnings = [...(req.validationWarnings || [])];
  const effectiveStatus = req.sanitizedBody.status || "Scheduled";

  if (effectiveStatus === "Scheduled") {
    const conflicts = await findOverlappingInterviews({
      ownerId: req.user.id,
      startAt: req.sanitizedBody.startAt,
      endAt: req.sanitizedBody.endAt,
    });
    if (conflicts.length > 0) {
      warnings.push({
        code: "OVERLAP",
        message: `Overlaps with ${conflicts.length} existing scheduled ${conflicts.length === 1 ? "interview" : "interviews"}.`,
        conflicts,
      });
    }
  }

  const created = await withTransaction(async (session) => {
    const [doc] = await Interview.create(
      [{ ...req.sanitizedBody, owner: req.user.id }],
      { session }
    );
    await syncInterviewReminders(doc, ownedApp, session);
    return doc;
  });

  const populated = {
    ...created.toObject(),
    application: ownedApp,
  };

  return res.status(201).json({
    success: true,
    message: "Interview scheduled successfully",
    data: populated,
    warnings,
  });
};

/**
 * GET /api/interviews/:id
 * Returns a single owner-scoped interview (404 for inaccessible records).
 */
const getInterviewById = async (req, res) => {
  const interview = await Interview.findOne({
    _id: req.params.id,
    owner: req.user.id,
  })
    .populate("application", "company role status workMode location")
    .lean();

  if (!interview) {
    throw createHttpError(404, "Interview not found");
  }

  return res.status(200).json({
    success: true,
    data: interview,
  });
};

/**
 * PATCH /api/interviews/:id
 * Owner-scoped update with optimistic concurrency (expectedVersion -> 409 Conflict).
 */
const updateInterview = async (req, res) => {
  const current = await Interview.findOne({
    _id: req.params.id,
    owner: req.user.id,
  }).lean();

  if (!current) {
    throw createHttpError(404, "Interview not found");
  }

  const currentVersion = typeof current.version === "number" ? current.version : 0;
  if (req.expectedVersion !== undefined && req.expectedVersion !== currentVersion) {
    return res.status(409).json({
      success: false,
      message: "This interview was updated elsewhere. Please refresh and try again.",
      data: { currentVersion },
    });
  }

  const nextStart = req.sanitizedBody.startAt || current.startAt;
  const nextEnd = req.sanitizedBody.endAt || current.endAt;
  if (nextEnd <= nextStart) {
    throw createHttpError(400, "Validation failed", [
      { field: "endAt", message: "End time must be later than start time" },
    ]);
  }

  const filter = { _id: req.params.id, owner: req.user.id };
  if (current.version === undefined) {
    filter.$or = [{ version: 0 }, { version: { $exists: false } }];
  } else {
    filter.version = currentVersion;
  }

  const updated = await withTransaction(async (session) => {
    const doc = await Interview.findOneAndUpdate(
      filter,
      { $set: req.sanitizedBody, $inc: { version: 1 } },
      { returnDocument: "after", runValidators: true, session }
    )
      .populate("application", "company role status workMode location")
      .lean();

    if (!doc) return null;
    await syncInterviewReminders(doc, doc.application, session);
    return doc;
  });

  if (!updated) {
    return res.status(409).json({
      success: false,
      message: "This interview was updated elsewhere. Please refresh and try again.",
    });
  }

  const warnings = [...(req.validationWarnings || [])];
  if (updated.status === "Scheduled") {
    const conflicts = await findOverlappingInterviews({
      ownerId: req.user.id,
      startAt: updated.startAt,
      endAt: updated.endAt,
      excludeId: updated._id,
    });
    if (conflicts.length > 0) {
      warnings.push({
        code: "OVERLAP",
        message: `Overlaps with ${conflicts.length} existing scheduled ${conflicts.length === 1 ? "interview" : "interviews"}.`,
        conflicts,
      });
    }
  }

  return res.status(200).json({
    success: true,
    message: "Interview updated successfully",
    data: updated,
    warnings,
  });
};

/**
 * DELETE /api/interviews/:id
 * Deletes an owner-scoped interview without affecting the associated job application.
 */
const deleteInterview = async (req, res) => {
  const deleted = await withTransaction(async (session) => {
    const removed = await Interview.findOneAndDelete(
      { _id: req.params.id, owner: req.user.id },
      { session }
    ).lean();

    if (!removed) return null;

    const linkedReminders = await Reminder.find(
      { interview: removed._id, owner: req.user.id },
      { _id: 1 }
    )
      .session(session)
      .lean();
    const reminderIds = linkedReminders.map((r) => r._id);

    await Reminder.deleteMany({ interview: removed._id, owner: req.user.id }, { session });
    const notifOr = [{ interview: removed._id }];
    if (reminderIds.length > 0) notifOr.push({ reminder: { $in: reminderIds } });
    await Notification.deleteMany({ owner: req.user.id, $or: notifOr }, { session });

    return removed;
  });

  if (!deleted) {
    throw createHttpError(404, "Interview not found");
  }

  return res.status(200).json({
    success: true,
    message: "Interview deleted successfully",
    data: { id: deleted._id },
  });
};

module.exports = {
  getInterviews,
  createInterview,
  getInterviewById,
  updateInterview,
  deleteInterview,
};

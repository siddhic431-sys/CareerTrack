const { Reminder, REMINDER_TYPES, REMINDER_PRIORITIES } = require("../models/Reminder");
const { Notification } = require("../models/Notification");
const { JobApplication } = require("../models/JobApplication");
const { Interview } = require("../models/Interview");
const { isStrictObjectId } = require("../middleware/validateReminder");
const { withTransaction } = require("../utils/transaction");
const {
  CLOSED_APPLICATION_STATUSES,
  PRIORITY_WEIGHT,
  computeSnoozeUntil,
  deriveReminderState,
  enrichReminder,
  resolveDisplayTimeZone,
  syncApplicationFollowUpReminder,
  syncInterviewReminders,
} = require("../utils/reminders");

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_EVAL_DOCS = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

const ALLOWED_STATUS_FILTERS = Object.freeze([
  "Overdue",
  "Due Today",
  "Upcoming",
  "Snoozed",
  "Pending",
  "Completed",
  "Dismissed",
]);

const ALLOWED_SORT_FIELDS = Object.freeze(["effectiveDueAt", "priority", "createdAt"]);

const createHttpError = (statusCode, message, details) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
};

const parseBoundedInt = (raw, defaultVal, min, max, field) => {
  if (raw === undefined || raw === "") return defaultVal;
  if (typeof raw !== "string" || !/^\d+$/.test(raw.trim())) {
    throw createHttpError(400, `Invalid ${field} parameter`);
  }
  const n = Number.parseInt(raw.trim(), 10);
  if (n < min || n > max) {
    throw createHttpError(400, `${field} must be between ${min} and ${max}`);
  }
  return n;
};

/**
 * Verifies ownership and cross-record consistency for optional linked application & interview IDs.
 */
const resolveValidatedLinks = async ({ ownerId, applicationId, interviewId, session = null }) => {
  let appDoc = null;
  let interviewDoc = null;

  if (applicationId) {
    appDoc = await JobApplication.findOne({ _id: applicationId, owner: ownerId })
      .select("_id company role status workMode")
      .session(session || null)
      .lean();
    if (!appDoc) {
      throw createHttpError(404, "Linked job application not found");
    }
  }

  if (interviewId) {
    interviewDoc = await Interview.findOne({ _id: interviewId, owner: ownerId })
      .select("_id title application startAt status interviewType roundNumber")
      .session(session || null)
      .lean();
    if (!interviewDoc) {
      throw createHttpError(404, "Linked interview not found");
    }

    if (applicationId && String(interviewDoc.application) !== String(applicationId)) {
      throw createHttpError(400, "Validation failed", [
        {
          field: "interview",
          message: "Linked interview does not belong to the selected job application.",
        },
      ]);
    }

    // Automatically populate consistent application reference if omitted
    if (!applicationId && interviewDoc.application) {
      appDoc = await JobApplication.findOne({
        _id: interviewDoc.application,
        owner: ownerId,
      })
        .select("_id company role status workMode")
        .session(session || null)
        .lean();
    }
  }

  return {
    application: appDoc ? appDoc._id : null,
    interview: interviewDoc ? interviewDoc._id : null,
    appDoc,
    interviewDoc,
  };
};

/**
 * GET /api/reminders
 * Owner-scoped listing with derived display states, search, filters, sorting, and bounded pagination.
 */
const getReminders = async (req, res) => {
  const {
    search,
    type,
    priority,
    status,
    application,
    interview,
    tz,
    sortBy = "effectiveDueAt",
    order = "asc",
  } = req.query;

  const displayTimeZone = resolveDisplayTimeZone(tz);
  const filter = { owner: req.user.id };

  if (type !== undefined && type !== "") {
    if (typeof type !== "string" || !REMINDER_TYPES.includes(type.trim())) {
      throw createHttpError(400, "Invalid type filter");
    }
    filter.type = type.trim();
  }

  if (priority !== undefined && priority !== "") {
    if (typeof priority !== "string" || !REMINDER_PRIORITIES.includes(priority.trim())) {
      throw createHttpError(400, "Invalid priority filter");
    }
    filter.priority = priority.trim();
  }

  if (status !== undefined && status !== "") {
    if (typeof status !== "string" || !ALLOWED_STATUS_FILTERS.includes(status.trim())) {
      throw createHttpError(400, "Invalid status filter");
    }
  }

  if (application !== undefined && application !== "") {
    if (!isStrictObjectId(application)) {
      throw createHttpError(400, "Invalid application filter");
    }
    filter.application = application.trim();
  }

  if (interview !== undefined && interview !== "") {
    if (!isStrictObjectId(interview)) {
      throw createHttpError(400, "Invalid interview filter");
    }
    filter.interview = interview.trim();
  }

  if (typeof sortBy !== "string" || !ALLOWED_SORT_FIELDS.includes(sortBy.trim())) {
    throw createHttpError(400, "Invalid sortBy parameter");
  }
  const sortOrder = typeof order === "string" ? order.trim().toLowerCase() : "";
  if (sortOrder !== "asc" && sortOrder !== "desc") {
    throw createHttpError(400, "Invalid order parameter");
  }

  const page = parseBoundedInt(req.query.page, DEFAULT_PAGE, 1, 1000, "page");
  const limit = parseBoundedInt(req.query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT, "limit");

  // Narrow DB query when filtering by exact lifecycle status
  if (status === "Completed" || status === "Dismissed" || status === "Pending") {
    filter.status = status;
  }

  const docs = await Reminder.find(filter)
    .populate("application", "company role status workMode nextFollowUpDate")
    .populate("interview", "title startAt endAt status interviewType roundNumber")
    .sort({ dueAt: 1, _id: 1 })
    .limit(MAX_EVAL_DOCS)
    .lean();

  const now = new Date();
  const normalizedSearch = typeof search === "string" ? search.trim().toLowerCase() : "";

  let enriched = docs.map((doc) => enrichReminder(doc, now, displayTimeZone));

  if (normalizedSearch) {
    enriched = enriched.filter((item) => {
      const haystack = [
        item.title,
        item.description,
        item.application?.company,
        item.application?.role,
        item.interview?.title,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedSearch);
    });
  }

  if (status && ALLOWED_STATUS_FILTERS.includes(status.trim())) {
    const target = status.trim();
    if (target === "Pending") {
      enriched = enriched.filter((item) => item.status === "Pending");
    } else {
      enriched = enriched.filter((item) => item.displayState === target);
    }
  }

  const dir = sortOrder === "asc" ? 1 : -1;
  const sortKey = sortBy.trim();
  enriched.sort((a, b) => {
    let cmp = 0;
    if (sortKey === "effectiveDueAt") {
      cmp = new Date(a.effectiveDueAt).getTime() - new Date(b.effectiveDueAt).getTime();
    } else if (sortKey === "priority") {
      cmp = (PRIORITY_WEIGHT[a.priority] || 0) - (PRIORITY_WEIGHT[b.priority] || 0);
    } else if (sortKey === "createdAt") {
      cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }
    if (cmp === 0) cmp = String(a._id).localeCompare(String(b._id));
    return cmp * dir;
  });

  const total = enriched.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const start = (page - 1) * limit;
  const paged = enriched.slice(start, start + limit);

  return res.status(200).json({
    success: true,
    data: paged,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1 && totalPages > 0,
    },
    meta: {
      timezone: displayTimeZone,
      truncatedAtLimit: docs.length === MAX_EVAL_DOCS,
    },
  });
};

/**
 * GET /api/reminders/summary
 * Returns accurate global owner-scoped counts, next upcoming reminder, and rule-based suggestions.
 */
const getRemindersSummary = async (req, res) => {
  const displayTimeZone = resolveDisplayTimeZone(req.query.tz);
  const now = new Date();
  const ownerId = req.user.id;

  const [reminders, activeApps, upcomingInterviews] = await Promise.all([
    Reminder.find({ owner: ownerId })
      .populate("application", "company role status")
      .populate("interview", "title startAt status interviewType roundNumber")
      .sort({ dueAt: 1, _id: 1 })
      .limit(MAX_EVAL_DOCS)
      .lean(),
    JobApplication.find({
      owner: ownerId,
      status: "Applied",
      nextFollowUpDate: null,
    })
      .select("_id company role status appliedDate createdAt")
      .sort({ appliedDate: 1, createdAt: 1 })
      .limit(20)
      .lean(),
    Interview.find({
      owner: ownerId,
      status: "Scheduled",
      startAt: { $gt: now, $lte: new Date(now.getTime() + 7 * DAY_MS) },
    })
      .populate("application", "company role")
      .select("_id title application startAt timezone interviewType roundNumber")
      .sort({ startAt: 1 })
      .limit(10)
      .lean(),
  ]);

  const counts = {
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
    snoozed: 0,
    completed: 0,
    dismissed: 0,
    totalPending: 0,
  };

  let nextReminder = null;
  const overdueFollowUps = [];
  const prepLinkedInterviewIds = new Set();

  for (const rem of reminders) {
    const derived = deriveReminderState(rem, now, displayTimeZone);
    if (rem.source === "interview_prep" || rem.type === "Interview Preparation") {
      if (rem.interview && rem.status !== "Dismissed") {
        prepLinkedInterviewIds.add(String(rem.interview._id || rem.interview));
      }
    }

    if (rem.status === "Pending") counts.totalPending += 1;
    if (derived.displayState === "Overdue") {
      counts.overdue += 1;
      if (rem.type === "Recruiter Follow-up" || rem.type === "Application Follow-up") {
        overdueFollowUps.push(enrichReminder(rem, now, displayTimeZone));
      }
    } else if (derived.displayState === "Due Today") {
      counts.dueToday += 1;
    } else if (derived.displayState === "Upcoming") {
      counts.upcoming += 1;
    } else if (derived.displayState === "Snoozed") {
      counts.snoozed += 1;
    } else if (derived.displayState === "Completed") {
      counts.completed += 1;
    } else if (derived.displayState === "Dismissed") {
      counts.dismissed += 1;
    }

    if (rem.status === "Pending" && derived.displayState !== "Snoozed") {
      if (!nextReminder || derived.effectiveDueAt < new Date(nextReminder.effectiveDueAt)) {
        nextReminder = enrichReminder(rem, now, displayTimeZone);
      }
    }
  }

  // Rule-based suggestions (recommendations only — never fabricated employer activity)
  const suggestions = [];
  const sevenDaysAgo = now.getTime() - 7 * DAY_MS;

  for (const app of activeApps) {
    const refDate = new Date(app.appliedDate || app.createdAt);
    if (refDate.getTime() <= sevenDaysAgo) {
      const days = Math.floor((now.getTime() - refDate.getTime()) / DAY_MS);
      suggestions.push({
        id: `suggest-app-${app._id}`,
        kind: "stale_applied",
        label: "Recommendation",
        title: `Follow up with ${app.company} (${app.role})`,
        reason: `Applied ${days} days ago with no follow-up reminder scheduled.`,
        prefill: {
          title: `Follow up: ${app.company} (${app.role})`.slice(0, 140),
          type: "Application Follow-up",
          priority: "Medium",
          application: app._id,
          source: "suggestion",
          description: `Optional check-in on your application submitted ${days} days ago.`,
        },
      });
    }
  }

  for (const iv of upcomingInterviews) {
    if (!prepLinkedInterviewIds.has(String(iv._id))) {
      const company = iv.application?.company ? `${iv.application.company} — ` : "";
      suggestions.push({
        id: `suggest-iv-${iv._id}`,
        kind: "interview_prep",
        label: "Recommendation",
        title: `Prepare for ${company}${iv.title}`,
        reason: "Upcoming scheduled interview within 7 days without an active prep reminder.",
        prefill: {
          title: `Prepare for interview: ${company}${iv.title}`.slice(0, 140),
          type: "Interview Preparation",
          priority: "High",
          application: iv.application?._id || iv.application || "",
          interview: iv._id,
          source: "suggestion",
          description: `Review role requirements and questions for Round ${iv.roundNumber || 1} (${iv.interviewType}).`,
        },
      });
    }
  }

  for (const rem of overdueFollowUps.slice(0, 3)) {
    suggestions.push({
      id: `suggest-overdue-${rem._id}`,
      kind: "overdue_followup",
      label: "Action Suggested",
      title: `Review overdue: ${rem.title}`,
      reason: "This follow-up reminder is past due. Complete, snooze, or reschedule it.",
      reminderId: rem._id,
      prefill: null,
    });
  }

  return res.status(200).json({
    success: true,
    data: {
      counts,
      nextReminder,
      suggestions: suggestions.slice(0, 8),
      timezone: displayTimeZone,
    },
  });
};

/**
 * POST /api/reminders
 * Creates a standalone or linked reminder after verifying ownership & cross-record consistency.
 */
const createReminder = async (req, res) => {
  const links = await resolveValidatedLinks({
    ownerId: req.user.id,
    applicationId: req.sanitizedBody.application,
    interviewId: req.sanitizedBody.interview,
  });

  const created = await Reminder.create({
    ...req.sanitizedBody,
    owner: req.user.id,
    application: links.application,
    interview: links.interview,
    status: "Pending",
    version: 0,
  });

  const populated = {
    ...created.toObject(),
    application: links.appDoc,
    interview: links.interviewDoc,
  };

  return res.status(201).json({
    success: true,
    message: "Reminder created successfully",
    data: enrichReminder(populated, new Date(), populated.timezone),
    warnings: req.validationWarnings || [],
  });
};

/**
 * GET /api/reminders/:id
 */
const getReminderById = async (req, res) => {
  const displayTimeZone = resolveDisplayTimeZone(req.query.tz);
  const reminder = await Reminder.findOne({ _id: req.params.id, owner: req.user.id })
    .populate("application", "company role status workMode nextFollowUpDate")
    .populate("interview", "title startAt endAt status interviewType roundNumber")
    .lean();

  if (!reminder) {
    throw createHttpError(404, "Reminder not found");
  }

  return res.status(200).json({
    success: true,
    data: enrichReminder(reminder, new Date(), displayTimeZone),
  });
};

/**
 * PATCH /api/reminders/:id
 * Updates allowlisted fields with mandatory optimistic concurrency guard (expectedVersion).
 */
const updateReminder = async (req, res) => {
  const current = await Reminder.findOne({ _id: req.params.id, owner: req.user.id }).lean();
  if (!current) throw createHttpError(404, "Reminder not found");

  const currentVersion = typeof current.version === "number" ? current.version : 0;
  if (req.expectedVersion !== currentVersion) {
    return res.status(409).json({
      success: false,
      message: "This reminder was updated elsewhere. Please refresh and try again.",
      data: { currentVersion },
    });
  }

  const nextAppId =
    req.sanitizedBody.application !== undefined ? req.sanitizedBody.application : current.application;
  const nextIvId =
    req.sanitizedBody.interview !== undefined ? req.sanitizedBody.interview : current.interview;

  const links = await resolveValidatedLinks({
    ownerId: req.user.id,
    applicationId: nextAppId ? String(nextAppId) : null,
    interviewId: nextIvId ? String(nextIvId) : null,
  });

  const updateFields = {
    ...req.sanitizedBody,
    application: links.application,
    interview: links.interview,
  };

  // Editing dueAt clears stale snoozedUntil so new due time takes effect cleanly
  if (req.sanitizedBody.dueAt !== undefined) {
    updateFields.snoozedUntil = null;
  }

  const updated = await Reminder.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.id, version: currentVersion },
    { $set: updateFields, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true }
  )
    .populate("application", "company role status workMode nextFollowUpDate")
    .populate("interview", "title startAt endAt status interviewType roundNumber")
    .lean();

  if (!updated) {
    return res.status(409).json({
      success: false,
      message: "This reminder was updated elsewhere. Please refresh and try again.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Reminder updated successfully",
    data: enrichReminder(updated, new Date(), updated.timezone),
    warnings: req.validationWarnings || [],
  });
};

/**
 * PATCH /api/reminders/:id/complete
 * Transitions lifecycle state: complete, reopen, or dismiss (mandatory expectedVersion).
 * Note: Completing/dismissing an auto follow-up does NOT mutate JobApplication.nextFollowUpDate.
 */
const transitionReminderLifecycle = async (req, res) => {
  const current = await Reminder.findOne({ _id: req.params.id, owner: req.user.id }).lean();
  if (!current) throw createHttpError(404, "Reminder not found");

  const currentVersion = typeof current.version === "number" ? current.version : 0;
  if (req.expectedVersion !== currentVersion) {
    return res.status(409).json({
      success: false,
      message: "This reminder was updated elsewhere. Please refresh and try again.",
      data: { currentVersion },
    });
  }

  const now = new Date();
  let setFields;
  if (req.lifecycleAction === "complete") {
    setFields = { status: "Completed", completedAt: now, dismissedAt: null, autoDismissed: false, snoozedUntil: null };
  } else if (req.lifecycleAction === "dismiss") {
    setFields = { status: "Dismissed", dismissedAt: now, autoDismissed: false, snoozedUntil: null };
  } else {
    setFields = { status: "Pending", completedAt: null, dismissedAt: null, autoDismissed: false, snoozedUntil: null };
  }

  const updated = await Reminder.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.id, version: currentVersion },
    { $set: setFields, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true }
  )
    .populate("application", "company role status workMode nextFollowUpDate")
    .populate("interview", "title startAt endAt status interviewType roundNumber")
    .lean();

  if (!updated) {
    return res.status(409).json({
      success: false,
      message: "This reminder was updated elsewhere. Please refresh and try again.",
    });
  }

  return res.status(200).json({
    success: true,
    message:
      req.lifecycleAction === "complete"
        ? "Reminder marked completed"
        : req.lifecycleAction === "dismiss"
          ? "Reminder dismissed"
          : "Reminder reopened",
    data: enrichReminder(updated, now, updated.timezone),
  });
};

/**
 * PATCH /api/reminders/:id/snooze
 * Preserves original dueAt while updating snoozedUntil (mandatory expectedVersion).
 */
const snoozeReminder = async (req, res) => {
  const current = await Reminder.findOne({ _id: req.params.id, owner: req.user.id }).lean();
  if (!current) throw createHttpError(404, "Reminder not found");

  const currentVersion = typeof current.version === "number" ? current.version : 0;
  if (req.expectedVersion !== currentVersion) {
    return res.status(409).json({
      success: false,
      message: "This reminder was updated elsewhere. Please refresh and try again.",
      data: { currentVersion },
    });
  }

  if (current.status === "Completed") {
    throw createHttpError(400, "Reopen a completed reminder before snoozing it.");
  }

  const now = new Date();
  const snoozeRes = computeSnoozeUntil({ ...req.snoozePayload, now });
  if (!snoozeRes.valid) {
    throw createHttpError(400, "Validation failed", [
      { field: "preset", message: snoozeRes.message },
    ]);
  }

  const updated = await Reminder.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.id, version: currentVersion },
    {
      $set: {
        status: "Pending",
        dismissedAt: null,
        snoozedUntil: snoozeRes.date,
      },
      $inc: { version: 1 },
    },
    { returnDocument: "after", runValidators: true }
  )
    .populate("application", "company role status workMode nextFollowUpDate")
    .populate("interview", "title startAt endAt status interviewType roundNumber")
    .lean();

  if (!updated) {
    return res.status(409).json({
      success: false,
      message: "This reminder was updated elsewhere. Please refresh and try again.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Reminder snoozed successfully",
    data: enrichReminder(updated, now, req.snoozePayload.timezone),
  });
};

/**
 * DELETE /api/reminders/:id
 * Transactionally deletes reminder and any linked notifications without touching applications/interviews.
 */
const deleteReminder = async (req, res) => {
  const deleted = await withTransaction(async (session) => {
    const removed = await Reminder.findOneAndDelete(
      { _id: req.params.id, owner: req.user.id },
      { session }
    ).lean();
    if (!removed) return null;

    await Notification.deleteMany({ reminder: removed._id, owner: req.user.id }, { session });
    return removed;
  });

  if (!deleted) throw createHttpError(404, "Reminder not found");

  return res.status(200).json({
    success: true,
    message: "Reminder deleted successfully",
    data: { id: deleted._id },
  });
};

/**
 * POST /api/reminders/reconcile
 * Explicit, idempotent owner-scoped reconciliation for legacy applications/interviews.
 */
const reconcileUserReminders = async (req, res) => {
  const ownerId = req.user.id;
  const now = new Date();

  const [apps, interviews] = await Promise.all([
    JobApplication.find({
      owner: ownerId,
      nextFollowUpDate: { $type: "date" },
      status: { $nin: CLOSED_APPLICATION_STATUSES },
    })
      .select("_id owner company role status nextFollowUpDate")
      .limit(200)
      .lean(),
    Interview.find({
      owner: ownerId,
      status: "Scheduled",
      startAt: { $gt: now },
    })
      .populate("application", "_id company role")
      .select("_id owner application title roundNumber interviewType startAt timezone status")
      .limit(200)
      .lean(),
  ]);

  let appsChecked = 0;
  for (const app of apps) {
    try {
      await syncApplicationFollowUpReminder(app);
      appsChecked += 1;
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }

  let interviewsChecked = 0;
  for (const iv of interviews) {
    try {
      await syncInterviewReminders(iv, iv.application, null, now);
      interviewsChecked += 1;
    } catch (err) {
      if (err?.code !== 11000) throw err;
    }
  }

  return res.status(200).json({
    success: true,
    message: "Reminders reconciled",
    data: { appsChecked, interviewsChecked },
  });
};

module.exports = {
  getReminders,
  getRemindersSummary,
  createReminder,
  getReminderById,
  updateReminder,
  transitionReminderLifecycle,
  snoozeReminder,
  deleteReminder,
  reconcileUserReminders,
};

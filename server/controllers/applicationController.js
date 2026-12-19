const mongoose = require("mongoose");
const {
  JobApplication,
  WORK_MODES,
  APPLICATION_STATUSES,
} = require("../models/JobApplication");

const ALLOWED_SORT_FIELDS = Object.freeze([
  "createdAt",
  "updatedAt",
  "company",
  "role",
  "status",
  "appliedDate",
  "nextFollowUpDate",
]);

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

/**
 * Escapes special regular-expression characters so user search strings are matched safely.
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createHttpError = (statusCode, message, details) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (details) error.details = details;
  return error;
};

const parsePositiveInt = (raw, defaultValue, { min = 1, max = Infinity, field }) => {
  if (raw === undefined || raw === "") return defaultValue;
  if (typeof raw !== "string" || !/^\d+$/.test(raw.trim())) {
    throw createHttpError(400, `Invalid query parameter: ${field}`, [
      { field, message: `${field} must be a positive integer` },
    ]);
  }
  const num = Number.parseInt(raw.trim(), 10);
  if (num < min || num > max) {
    throw createHttpError(400, `Invalid query parameter: ${field}`, [
      {
        field,
        message:
          max === Infinity
            ? `${field} must be at least ${min}`
            : `${field} must be between ${min} and ${max}`,
      },
    ]);
  }
  return num;
};

/**
 * POST /api/applications
 * Creates a new job application owned by the authenticated user.
 */
const createApplication = async (req, res) => {
  const application = await JobApplication.create({
    ...req.sanitizedBody,
    owner: req.user.id,
  });

  return res.status(201).json({
    success: true,
    message: "Application created successfully",
    data: application,
  });
};

/**
 * GET /api/applications
 * Lists only the authenticated user's applications with search, filters, sorting, and pagination.
 */
const getApplications = async (req, res) => {
  const { search, status, workMode, sortBy = "createdAt", order = "desc" } = req.query;

  const filter = { owner: req.user.id };

  if (typeof search === "string" && search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [{ company: pattern }, { role: pattern }, { location: pattern }];
  }

  if (status !== undefined && status !== "") {
    if (typeof status !== "string" || !APPLICATION_STATUSES.includes(status.trim())) {
      throw createHttpError(400, "Invalid status filter", [
        {
          field: "status",
          message: `Allowed values: ${APPLICATION_STATUSES.join(", ")}`,
        },
      ]);
    }
    filter.status = status.trim();
  }

  if (workMode !== undefined && workMode !== "") {
    if (typeof workMode !== "string" || !WORK_MODES.includes(workMode.trim())) {
      throw createHttpError(400, "Invalid workMode filter", [
        {
          field: "workMode",
          message: `Allowed values: ${WORK_MODES.join(", ")}`,
        },
      ]);
    }
    filter.workMode = workMode.trim();
  }

  if (typeof sortBy !== "string" || !ALLOWED_SORT_FIELDS.includes(sortBy.trim())) {
    throw createHttpError(400, "Invalid sortBy parameter", [
      {
        field: "sortBy",
        message: `Allowed values: ${ALLOWED_SORT_FIELDS.join(", ")}`,
      },
    ]);
  }

  const normalizedOrder = typeof order === "string" ? order.trim().toLowerCase() : "";
  if (normalizedOrder !== "asc" && normalizedOrder !== "desc") {
    throw createHttpError(400, "Invalid order parameter", [
      { field: "order", message: 'Allowed values: "asc", "desc"' },
    ]);
  }

  const page = parsePositiveInt(req.query.page, DEFAULT_PAGE, { min: 1, field: "page" });
  const limit = parsePositiveInt(req.query.limit, DEFAULT_LIMIT, {
    min: 1,
    max: MAX_LIMIT,
    field: "limit",
  });

  const sortDirection = normalizedOrder === "asc" ? 1 : -1;
  const sort = { [sortBy.trim()]: sortDirection, _id: sortDirection };
  const skip = (page - 1) * limit;

  const [applications, total] = await Promise.all([
    JobApplication.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    JobApplication.countDocuments(filter),
  ]);

  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    data: applications,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1 && totalPages > 0,
    },
  });
};

/**
 * GET /api/applications/stats
 * Returns aggregated dashboard statistics, 30-day activity series, upcoming follow-ups,
 * and accurate response rate scoped strictly to the authenticated user.
 */
const getApplicationStats = async (req, res) => {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setUTCHours(0, 0, 0, 0);

  const ACTIVITY_DAYS = 30;
  const startOfActivityWindow = new Date(startOfToday);
  startOfActivityWindow.setUTCDate(startOfActivityWindow.getUTCDate() - (ACTIVITY_DAYS - 1));

  const endOfToday = new Date(startOfToday);
  endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);

  const ownerObjectId = new mongoose.Types.ObjectId(req.user.id);

  const [result] = await JobApplication.aggregate([
    { $match: { owner: ownerObjectId } },
    {
      $facet: {
        totalCount: [{ $count: "count" }],
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        byWorkMode: [{ $group: { _id: "$workMode", count: { $sum: 1 } } }],
        upcomingFollowUps: [
          {
            $match: {
              nextFollowUpDate: { $gte: startOfToday },
              status: { $nin: ["Rejected", "Withdrawn", "Offer"] },
            },
          },
          { $count: "count" },
        ],
        upcomingFollowUpsList: [
          {
            $match: {
              nextFollowUpDate: { $gte: startOfToday },
              status: { $nin: ["Rejected", "Withdrawn", "Offer"] },
            },
          },
          { $sort: { nextFollowUpDate: 1, _id: 1 } },
          { $limit: 5 },
          {
            $project: {
              _id: 1,
              company: 1,
              role: 1,
              status: 1,
              nextFollowUpDate: 1,
            },
          },
        ],
        activity: [
          {
            $addFields: {
              effectiveDate: { $ifNull: ["$appliedDate", "$createdAt"] },
            },
          },
          {
            $match: {
              effectiveDate: { $gte: startOfActivityWindow, $lt: endOfToday },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: "%Y-%m-%d",
                  date: "$effectiveDate",
                  timezone: "UTC",
                },
              },
              count: { $sum: 1 },
            },
          },
        ],
      },
    },
  ]);

  const byStatus = {};
  for (const status of APPLICATION_STATUSES) {
    byStatus[status] = 0;
  }
  for (const entry of result?.byStatus || []) {
    if (entry._id in byStatus) {
      byStatus[entry._id] = entry.count;
    }
  }

  const byWorkMode = {};
  for (const mode of WORK_MODES) {
    byWorkMode[mode] = 0;
  }
  for (const entry of result?.byWorkMode || []) {
    if (entry._id in byWorkMode) {
      byWorkMode[entry._id] = entry.count;
    }
  }

  // Build zero-filled 30-day UTC series so empty days render cleanly on charts
  const activityCounts = new Map();
  for (const entry of result?.activity || []) {
    activityCounts.set(entry._id, entry.count);
  }
  const activity30d = [];
  for (let i = 0; i < ACTIVITY_DAYS; i++) {
    const day = new Date(startOfActivityWindow);
    day.setUTCDate(startOfActivityWindow.getUTCDate() + i);
    const key = day.toISOString().slice(0, 10);
    activity30d.push({ date: key, count: activityCounts.get(key) || 0 });
  }

  // Response rate = (Assessment + Interview + Offer) / (Applied + Assessment + Interview + Offer + Rejected)
  // Returns null (never a fabricated 0%) when no submitted applications exist yet.
  const respondedCount = byStatus.Assessment + byStatus.Interview + byStatus.Offer;
  const responseDenominator = respondedCount + byStatus.Applied + byStatus.Rejected;
  const responseRate =
    responseDenominator > 0
      ? Math.round((respondedCount / responseDenominator) * 1000) / 10
      : null;

  const total = result?.totalCount?.[0]?.count || 0;
  const upcomingFollowUps = result?.upcomingFollowUps?.[0]?.count || 0;
  const upcomingFollowUpsList = result?.upcomingFollowUpsList || [];

  return res.status(200).json({
    success: true,
    data: {
      total,
      byStatus,
      byWorkMode,
      upcomingFollowUps,
      upcomingFollowUpsList,
      responseRate,
      responseDenominator,
      activity30d,
    },
  });
};

/**
 * GET /api/applications/:id
 * Fetches a single job application owned by the authenticated user.
 */
const getApplicationById = async (req, res) => {
  const application = await JobApplication.findOne({
    _id: req.params.id,
    owner: req.user.id,
  }).lean();

  if (!application) {
    throw createHttpError(404, "Job application not found");
  }

  return res.status(200).json({
    success: true,
    data: application,
  });
};

/**
 * PATCH /api/applications/:id
 * Updates allowlisted fields on an application owned by the authenticated user.
 */
const updateApplication = async (req, res) => {
  const updated = await JobApplication.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.id },
    { $set: req.sanitizedBody },
    { returnDocument: "after", runValidators: true }
  ).lean();

  if (!updated) {
    throw createHttpError(404, "Job application not found");
  }

  return res.status(200).json({
    success: true,
    message: "Application updated successfully",
    data: updated,
  });
};

/**
 * DELETE /api/applications/:id
 * Deletes a job application owned by the authenticated user.
 */
const deleteApplication = async (req, res) => {
  const deleted = await JobApplication.findOneAndDelete({
    _id: req.params.id,
    owner: req.user.id,
  }).lean();

  if (!deleted) {
    throw createHttpError(404, "Job application not found");
  }

  return res.status(200).json({
    success: true,
    message: "Application deleted successfully",
    data: { id: deleted._id },
  });
};

module.exports = {
  createApplication,
  getApplications,
  getApplicationStats,
  getApplicationById,
  updateApplication,
  deleteApplication,
};

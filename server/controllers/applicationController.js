const mongoose = require("mongoose");
const {
  JobApplication,
  WORK_MODES,
  APPLICATION_STATUSES,
} = require("../models/JobApplication");
const {
  DAY_MS,
  formatShortUtc,
  getIsoWeekStart,
  getUtcDayStart,
  resolveAnalyticsRange,
  roundPercent,
  toIsoDateKey,
  buildSmartInsights,
} = require("../utils/analytics");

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

  // Positive outcome share = (Assessment + Interview + Offer) / (Applied + Assessment + Interview + Offer + Rejected)
  // Schema stores current status only (no historical transitions), so this is NOT an exact employer response rate.
  // Preserves `responseRate` & `responseDenominator` keys for backward compatibility.
  const respondedCount = byStatus.Assessment + byStatus.Interview + byStatus.Offer;
  const responseDenominator = respondedCount + byStatus.Applied + byStatus.Rejected;
  const positiveOutcomeRate = roundPercent(respondedCount, responseDenominator);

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
      positiveOutcomeRate,
      responseRate: positiveOutcomeRate,
      responseDenominator,
      activity30d,
    },
  });
};

/**
 * GET /api/applications/analytics
 * Owner-scoped advanced analytics with validated date-range filters, ISO-week trends,
 * work mode distribution, normalized top companies, follow-up buckets, and rule-based insights.
 */
const getApplicationAnalytics = async (req, res) => {
  const now = new Date();
  const rangeConfig = resolveAnalyticsRange(req.query, now);
  const ownerObjectId = new mongoose.Types.ObjectId(req.user.id);
  const goal = typeof req.user.weeklyGoal === "number" ? req.user.weeklyGoal : 10;

  const startOfToday = getUtcDayStart(now);
  const startOfTomorrow = new Date(startOfToday.getTime() + DAY_MS);

  const currentWeekStart = getIsoWeekStart(startOfToday);
  const currentWeekEnd = new Date(currentWeekStart.getTime() + 6 * DAY_MS);
  const TRENDS_WEEKS = 8;
  const trendsWindowStart = new Date(currentWeekStart);
  trendsWindowStart.setUTCDate(trendsWindowStart.getUTCDate() - (TRENDS_WEEKS - 1) * 7);

  const dateMatchStages = [];
  if (rangeConfig.start && rangeConfig.endExclusive) {
    dateMatchStages.push({
      $match: {
        effectiveDate: {
          $gte: rangeConfig.start,
          $lt: rangeConfig.endExclusive,
        },
      },
    });
  }

  const activityGroupId =
    rangeConfig.granularity === "week"
      ? {
          $dateToString: {
            format: "%Y-%m-%d",
            date: {
              $dateTrunc: {
                date: "$effectiveDate",
                unit: "week",
                startOfWeek: "monday",
                timezone: "UTC",
              },
            },
            timezone: "UTC",
          },
        }
      : {
          $dateToString: {
            format: "%Y-%m-%d",
            date: "$effectiveDate",
            timezone: "UTC",
          },
        };

  const rangePipeline = [
    { $match: { owner: ownerObjectId } },
    { $addFields: { effectiveDate: { $ifNull: ["$appliedDate", "$createdAt"] } } },
    ...dateMatchStages,
    {
      $facet: {
        totalCount: [{ $count: "count" }],
        byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        byWorkMode: [
          {
            $group: {
              _id: {
                $cond: [
                  { $in: ["$workMode", WORK_MODES] },
                  "$workMode",
                  "Unknown",
                ],
              },
              count: { $sum: 1 },
            },
          },
        ],
        topCompanies: [
          {
            $project: {
              trimmedCompany: { $trim: { input: "$company" } },
              lowerCompany: { $toLower: { $trim: { input: "$company" } } },
            },
          },
          { $match: { lowerCompany: { $ne: "" } } },
          {
            $group: {
              _id: "$lowerCompany",
              company: { $first: "$trimmedCompany" },
              count: { $sum: 1 },
            },
          },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 5 },
        ],
        activity: [{ $group: { _id: activityGroupId, count: { $sum: 1 } } }],
        dateBounds: [
          {
            $group: {
              _id: null,
              minDate: { $min: "$effectiveDate" },
              maxDate: { $max: "$effectiveDate" },
            },
          },
        ],
      },
    },
  ];

  const activeFollowUpMatch = {
    nextFollowUpDate: { $type: "date" },
    status: { $nin: ["Rejected", "Withdrawn", "Offer"] },
  };
  const followUpProject = {
    _id: 1,
    company: 1,
    role: 1,
    status: 1,
    nextFollowUpDate: 1,
  };

  const livePipeline = [
    { $match: { owner: ownerObjectId } },
    { $addFields: { effectiveDate: { $ifNull: ["$appliedDate", "$createdAt"] } } },
    {
      $facet: {
        totalAllTime: [{ $count: "count" }],
        weeklyTrends: [
          {
            $match: {
              effectiveDate: {
                $gte: trendsWindowStart,
                $lt: startOfTomorrow,
              },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: "%Y-%m-%d",
                  date: {
                    $dateTrunc: {
                      date: "$effectiveDate",
                      unit: "week",
                      startOfWeek: "monday",
                      timezone: "UTC",
                    },
                  },
                  timezone: "UTC",
                },
              },
              count: { $sum: 1 },
            },
          },
        ],
        overdueCount: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $lt: startOfToday } } },
          { $count: "count" },
        ],
        overdueItems: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $lt: startOfToday } } },
          { $sort: { nextFollowUpDate: 1, _id: 1 } },
          { $limit: 10 },
          { $project: followUpProject },
        ],
        dueTodayCount: [
          {
            $match: {
              ...activeFollowUpMatch,
              nextFollowUpDate: { $gte: startOfToday, $lt: startOfTomorrow },
            },
          },
          { $count: "count" },
        ],
        dueTodayItems: [
          {
            $match: {
              ...activeFollowUpMatch,
              nextFollowUpDate: { $gte: startOfToday, $lt: startOfTomorrow },
            },
          },
          { $sort: { nextFollowUpDate: 1, _id: 1 } },
          { $limit: 10 },
          { $project: followUpProject },
        ],
        upcomingCount: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $gte: startOfTomorrow } } },
          { $count: "count" },
        ],
        upcomingItems: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $gte: startOfTomorrow } } },
          { $sort: { nextFollowUpDate: 1, _id: 1 } },
          { $limit: 10 },
          { $project: followUpProject },
        ],
      },
    },
  ];

  const [[rangeRes], [liveRes]] = await Promise.all([
    JobApplication.aggregate(rangePipeline),
    JobApplication.aggregate(livePipeline),
  ]);

  // Status summary (exact formulas; zero-denominator safe -> null)
  const byStatus = {};
  for (const status of APPLICATION_STATUSES) byStatus[status] = 0;
  for (const entry of rangeRes?.byStatus || []) {
    if (entry._id in byStatus) byStatus[entry._id] = entry.count;
  }

  const total = rangeRes?.totalCount?.[0]?.count || 0;
  const submitted = total - byStatus.Saved;
  const active = byStatus.Applied + byStatus.Assessment + byStatus.Interview;
  const outcomeDenominator =
    byStatus.Applied + byStatus.Assessment + byStatus.Interview + byStatus.Offer + byStatus.Rejected;
  const positiveCount = byStatus.Assessment + byStatus.Interview + byStatus.Offer;

  const summary = {
    total,
    submitted,
    active,
    assessments: byStatus.Assessment,
    interviews: byStatus.Interview,
    offers: byStatus.Offer,
    rejections: byStatus.Rejected,
    saved: byStatus.Saved,
    withdrawn: byStatus.Withdrawn,
    outcomeDenominator,
    interviewStageRate: roundPercent(byStatus.Interview, outcomeDenominator),
    offerStageRate: roundPercent(byStatus.Offer, outcomeDenominator),
    positiveOutcomeRate: roundPercent(positiveCount, outcomeDenominator),
    byStatus,
  };

  // Status breakdown with share of total in selected range
  const statusBreakdown = APPLICATION_STATUSES.map((status) => ({
    status,
    count: byStatus[status],
    percent: roundPercent(byStatus[status], total) ?? 0,
  }));

  // Work mode distribution (include Unknown only if > 0, plus always return Remote/Hybrid/Onsite)
  const modeCounts = new Map([
    ["Remote", 0],
    ["Hybrid", 0],
    ["Onsite", 0],
  ]);
  for (const entry of rangeRes?.byWorkMode || []) {
    if (entry._id === "Unknown" && entry.count > 0) {
      modeCounts.set("Unknown", entry.count);
    } else if (modeCounts.has(entry._id)) {
      modeCounts.set(entry._id, entry.count);
    }
  }
  const workModeDistribution = Array.from(modeCounts.entries()).map(([mode, count]) => ({
    mode,
    count,
    percent: roundPercent(count, total) ?? 0,
  }));

  // Zero-filled activity series for the selected date range
  const activityMap = new Map();
  for (const entry of rangeRes?.activity || []) {
    activityMap.set(entry._id, entry.count);
  }

  const activitySeries = [];
  if (rangeConfig.granularity === "day" && rangeConfig.start && rangeConfig.endExclusive) {
    for (
      let cursor = new Date(rangeConfig.start);
      cursor < rangeConfig.endExclusive;
      cursor.setUTCDate(cursor.getUTCDate() + 1)
    ) {
      const key = toIsoDateKey(cursor);
      activitySeries.push({
        date: key,
        label: formatShortUtc(cursor),
        count: activityMap.get(key) || 0,
      });
    }
  } else {
    const minDate = rangeRes?.dateBounds?.[0]?.minDate;
    const seriesStart = rangeConfig.start
      ? getIsoWeekStart(rangeConfig.start)
      : minDate
        ? getIsoWeekStart(minDate)
        : currentWeekStart;
    const seriesEnd = rangeConfig.endExclusive
      ? new Date(rangeConfig.endExclusive.getTime() - DAY_MS)
      : startOfToday;
    const lastWeekStart = getIsoWeekStart(seriesEnd);

    for (
      let cursor = new Date(seriesStart);
      cursor <= lastWeekStart;
      cursor.setUTCDate(cursor.getUTCDate() + 7)
    ) {
      const key = toIsoDateKey(cursor);
      activitySeries.push({
        date: key,
        label: formatShortUtc(cursor),
        count: activityMap.get(key) || 0,
      });
    }
  }

  // Last 8 ISO weeks (Monday-Sunday UTC) + weekly goal progress (always live current week)
  const weeklyMap = new Map();
  for (const entry of liveRes?.weeklyTrends || []) {
    weeklyMap.set(entry._id, entry.count);
  }
  const weeklyTrends = [];
  for (let i = 0; i < TRENDS_WEEKS; i++) {
    const weekStart = new Date(trendsWindowStart);
    weekStart.setUTCDate(trendsWindowStart.getUTCDate() + i * 7);
    const weekEnd = new Date(weekStart.getTime() + 6 * DAY_MS);
    const key = toIsoDateKey(weekStart);
    const isCurrentWeek = key === toIsoDateKey(currentWeekStart);
    weeklyTrends.push({
      weekStart: key,
      weekEnd: toIsoDateKey(weekEnd),
      label: formatShortUtc(weekStart),
      count: weeklyMap.get(key) || 0,
      isPartial: isCurrentWeek && startOfToday < weekEnd,
    });
  }

  const currentWeekCount = weeklyMap.get(toIsoDateKey(currentWeekStart)) || 0;
  const weeklyGoal = {
    goal,
    currentWeekCount,
    remaining: Math.max(0, goal - currentWeekCount),
    percent: Math.min(100, Math.round((currentWeekCount / goal) * 100)),
    rawPercent: Math.round((currentWeekCount / goal) * 100),
    weekStart: toIsoDateKey(currentWeekStart),
    weekEnd: toIsoDateKey(currentWeekEnd),
  };

  // Top 5 normalized companies
  const topCompanies = (rangeRes?.topCompanies || []).map((entry) => ({
    company: entry.company,
    count: entry.count,
    percent: roundPercent(entry.count, total) ?? 0,
  }));

  // Follow-up categorization (live active applications only, excluding Offer/Rejected/Withdrawn)
  const followUps = {
    overdueCount: liveRes?.overdueCount?.[0]?.count || 0,
    dueTodayCount: liveRes?.dueTodayCount?.[0]?.count || 0,
    upcomingCount: liveRes?.upcomingCount?.[0]?.count || 0,
    overdue: liveRes?.overdueItems || [],
    dueToday: liveRes?.dueTodayItems || [],
    upcoming: liveRes?.upcomingItems || [],
  };

  const totalAllTime = liveRes?.totalAllTime?.[0]?.count || 0;
  const insights = buildSmartInsights({
    totalAllTime,
    summary,
    weeklyGoal,
    workModeDistribution,
    followUps,
    topCompanies,
  });

  return res.status(200).json({
    success: true,
    data: {
      range: {
        key: rangeConfig.range,
        startDate: rangeConfig.startDate,
        endDate: rangeConfig.endDate,
        granularity: rangeConfig.granularity,
        dateBasis: "appliedDate_or_createdAt",
        timezone: "UTC",
      },
      summary,
      statusBreakdown,
      activitySeries,
      workModeDistribution,
      topCompanies,
      weeklyTrends,
      weeklyGoal,
      followUps,
      insights,
      totalAllTime,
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
  getApplicationAnalytics,
  getApplicationById,
  updateApplication,
  deleteApplication,
};

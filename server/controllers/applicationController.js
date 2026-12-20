const mongoose = require("mongoose");
const {
  JobApplication,
  WORK_MODES,
  APPLICATION_STATUSES,
} = require("../models/JobApplication");
const { StatusHistory } = require("../models/StatusHistory");
const { Interview } = require("../models/Interview");
const { Reminder } = require("../models/Reminder");
const { Notification } = require("../models/Notification");
const { Resume } = require("../models/Resume");
const { ResumeAnalysis } = require("../models/ResumeAnalysis");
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
const {
  fetchApplicationHistory,
  recordInitialHistory,
  transitionApplicationAtomic,
} = require("../utils/statusHistory");
const { withTransaction } = require("../utils/transaction");
const { syncApplicationFollowUpReminder } = require("../utils/reminders");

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
 * Creates a new job application and its initial status event atomically in a transaction.
 */
const createApplication = async (req, res) => {
  const application = await withTransaction(async (session) => {
    // Write-lock the referenced resume inside the transaction so concurrent deleteResume serializes cleanly
    if (req.sanitizedBody.resume) {
      const touchedResume = await Resume.findOneAndUpdate(
        { _id: req.sanitizedBody.resume, owner: req.user.id },
        { $set: { lastLinkedAt: new Date() } },
        { returnDocument: "after", projection: { _id: 1 }, session }
      );
      if (!touchedResume) {
        throw createHttpError(404, "Linked resume not found");
      }
    }

    const [created] = await JobApplication.create(
      [{ ...req.sanitizedBody, owner: req.user.id }],
      { session }
    );
    await recordInitialHistory(created, session);
    await syncApplicationFollowUpReminder(created, session);
    return created;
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
const excludeSettledFollowUpStages = (ownerObjectId) => [
  {
    $addFields: {
      followUpDateKey: {
        $cond: [
          { $eq: [{ $type: "$nextFollowUpDate" }, "date"] },
          {
            $dateToString: {
              format: "%Y-%m-%d",
              date: "$nextFollowUpDate",
              timezone: "UTC",
            },
          },
          null,
        ],
      },
    },
  },
  {
    $lookup: {
      from: "reminders",
      let: { appId: "$_id", dateKey: "$followUpDateKey" },
      pipeline: [
        {
          $match: {
            $expr: {
              $and: [
                { $eq: ["$owner", ownerObjectId] },
                { $eq: ["$application", "$$appId"] },
                { $eq: ["$source", "application_followup"] },
                { $in: ["$status", ["Completed", "Dismissed"]] },
                { $eq: ["$sourceDateKey", "$$dateKey"] },
              ],
            },
          },
        },
        { $limit: 1 },
        { $project: { _id: 1 } },
      ],
      as: "_settledFollowUp",
    },
  },
  { $match: { _settledFollowUp: { $size: 0 } } },
];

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
          ...excludeSettledFollowUpStages(ownerObjectId),
          { $count: "count" },
        ],
        upcomingFollowUpsList: [
          {
            $match: {
              nextFollowUpDate: { $gte: startOfToday },
              status: { $nin: ["Rejected", "Withdrawn", "Offer"] },
            },
          },
          ...excludeSettledFollowUpStages(ownerObjectId),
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
          ...excludeSettledFollowUpStages(ownerObjectId),
          { $count: "count" },
        ],
        overdueItems: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $lt: startOfToday } } },
          ...excludeSettledFollowUpStages(ownerObjectId),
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
          ...excludeSettledFollowUpStages(ownerObjectId),
          { $count: "count" },
        ],
        dueTodayItems: [
          {
            $match: {
              ...activeFollowUpMatch,
              nextFollowUpDate: { $gte: startOfToday, $lt: startOfTomorrow },
            },
          },
          ...excludeSettledFollowUpStages(ownerObjectId),
          { $sort: { nextFollowUpDate: 1, _id: 1 } },
          { $limit: 10 },
          { $project: followUpProject },
        ],
        upcomingCount: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $gte: startOfTomorrow } } },
          ...excludeSettledFollowUpStages(ownerObjectId),
          { $count: "count" },
        ],
        upcomingItems: [
          { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $gte: startOfTomorrow } } },
          ...excludeSettledFollowUpStages(ownerObjectId),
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
  })
    .populate("resume", "_id title versionLabel fileType isDefault")
    .lean();

  if (!application) {
    throw createHttpError(404, "Job application not found");
  }

  return res.status(200).json({
    success: true,
    data: application,
  });
};

/**
 * GET /api/applications/board
 * Owner-scoped Kanban board endpoint returning all canonical columns with total counts
 * and bounded card lists (plus optional per-column pagination via status + offset).
 */
const BOARD_SORT_FIELDS = Object.freeze(["updatedAt", "appliedDate", "createdAt"]);
const DEFAULT_BOARD_LIMIT = 25;
const MAX_BOARD_LIMIT = 50;

const getBoard = async (req, res) => {
  const { search, workMode, sortBy = "updatedAt", order = "desc", status: targetStatus } = req.query;

  const baseFilter = { owner: new mongoose.Types.ObjectId(req.user.id) };

  if (typeof search === "string" && search.trim()) {
    const pattern = new RegExp(escapeRegex(search.trim()), "i");
    baseFilter.$or = [{ company: pattern }, { role: pattern }];
  }

  if (workMode !== undefined && workMode !== "") {
    if (typeof workMode !== "string" || !WORK_MODES.includes(workMode.trim())) {
      throw createHttpError(400, "Invalid workMode filter", [
        { field: "workMode", message: `Allowed values: ${WORK_MODES.join(", ")}` },
      ]);
    }
    baseFilter.workMode = workMode.trim();
  }

  if (typeof sortBy !== "string" || !BOARD_SORT_FIELDS.includes(sortBy.trim())) {
    throw createHttpError(400, "Invalid sortBy parameter", [
      { field: "sortBy", message: `Allowed values: ${BOARD_SORT_FIELDS.join(", ")}` },
    ]);
  }

  const normalizedOrder = typeof order === "string" ? order.trim().toLowerCase() : "";
  if (normalizedOrder !== "asc" && normalizedOrder !== "desc") {
    throw createHttpError(400, "Invalid order parameter", [
      { field: "order", message: 'Allowed values: "asc", "desc"' },
    ]);
  }

  const limitPerColumn = parsePositiveInt(req.query.limitPerColumn, DEFAULT_BOARD_LIMIT, {
    min: 1,
    max: MAX_BOARD_LIMIT,
    field: "limitPerColumn",
  });

  const sortDirection = normalizedOrder === "asc" ? 1 : -1;
  const sort = { [sortBy.trim()]: sortDirection, _id: sortDirection };

  // Single-column "Load More" pagination mode
  if (targetStatus !== undefined && targetStatus !== "") {
    if (typeof targetStatus !== "string" || !APPLICATION_STATUSES.includes(targetStatus.trim())) {
      throw createHttpError(400, "Invalid status parameter", [
        { field: "status", message: `Allowed values: ${APPLICATION_STATUSES.join(", ")}` },
      ]);
    }
    const statusKey = targetStatus.trim();
    const offset =
      req.query.offset === undefined || req.query.offset === ""
        ? 0
        : parsePositiveInt(req.query.offset, 0, { min: 0, field: "offset" });

    const colFilter = { ...baseFilter, status: statusKey };
    const [items, total] = await Promise.all([
      JobApplication.find(colFilter).sort(sort).skip(offset).limit(limitPerColumn).lean(),
      JobApplication.countDocuments(colFilter),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        status: statusKey,
        total,
        offset,
        items,
        hasMore: offset + items.length < total,
      },
    });
  }

  // Full board load via single owner-scoped aggregation
  const facets = {};
  for (const status of APPLICATION_STATUSES) {
    facets[`count_${status}`] = [
      { $match: { status } },
      { $count: "count" },
    ];
    facets[`items_${status}`] = [
      { $match: { status } },
      { $sort: sort },
      { $limit: limitPerColumn },
    ];
  }

  const [aggResult] = await JobApplication.aggregate([{ $match: baseFilter }, { $facet: facets }]);

  const columns = APPLICATION_STATUSES.map((status) => {
    const total = aggResult?.[`count_${status}`]?.[0]?.count || 0;
    const items = aggResult?.[`items_${status}`] || [];
    return {
      status,
      total,
      loaded: items.length,
      hasMore: items.length < total,
      items,
    };
  });

  const totalApplications = columns.reduce((sum, col) => sum + col.total, 0);

  return res.status(200).json({
    success: true,
    data: {
      columns,
      limitPerColumn,
      totalApplications,
    },
  });
};

/**
 * PATCH /api/applications/:id/status
 * Dedicated concurrency-safe status update endpoint recording transition history.
 */
const updateApplicationStatus = async (req, res) => {
  const { status, expectedStatus, expectedVersion, source } = req.sanitizedBody;

  const result = await transitionApplicationAtomic({
    appId: req.params.id,
    ownerId: req.user.id,
    toStatus: status,
    expectedStatus,
    expectedVersion,
    source,
  });

  if (result.kind === "not_found") {
    throw createHttpError(404, "Job application not found");
  }

  if (result.kind === "conflict") {
    const error = createHttpError(
      409,
      "This application was updated elsewhere. Please refresh to see the latest status."
    );
    error.data = {
      currentStatus: result.current.status,
      currentVersion:
        typeof result.current.statusVersion === "number" ? result.current.statusVersion : 0,
    };
    return res.status(409).json({
      success: false,
      message: error.message,
      data: error.data,
    });
  }

  if (result.kind === "unchanged") {
    return res.status(200).json({
      success: true,
      unchanged: true,
      message: "Status unchanged",
      data: result.application,
      historyEvent: null,
    });
  }

  return res.status(200).json({
    success: true,
    unchanged: false,
    message: `Status updated to ${status}`,
    data: result.application,
    historyEvent: result.event || null,
  });
};

/**
 * GET /api/applications/:id/history
 * Returns owner-scoped status transition timeline for an application.
 */
const getApplicationHistoryById = async (req, res) => {
  const history = await fetchApplicationHistory(req.params.id, req.user.id);
  if (!history) {
    throw createHttpError(404, "Job application not found");
  }

  return res.status(200).json({
    success: true,
    data: history,
  });
};

/**
 * PATCH /api/applications/:id
 * Updates allowlisted fields on an owned application and records status history if status changed.
 */
const updateApplication = async (req, res) => {
  const hasStatus = Object.prototype.hasOwnProperty.call(req.sanitizedBody, "status");

  if (hasStatus) {
    const { status, ...otherFields } = req.sanitizedBody;
    const result = await transitionApplicationAtomic({
      appId: req.params.id,
      ownerId: req.user.id,
      toStatus: status,
      source: "edit",
      extraSet: otherFields,
    });

    if (result.kind === "resume_not_found") {
      throw createHttpError(404, "Linked resume not found");
    }

    if (result.kind === "not_found") {
      throw createHttpError(404, "Job application not found");
    }

    if (result.kind === "conflict") {
      return res.status(409).json({
        success: false,
        message: "This application was updated elsewhere. Please refresh and try again.",
        data: {
          currentStatus: result.current.status,
          currentVersion:
            typeof result.current.statusVersion === "number" ? result.current.statusVersion : 0,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: "Application updated successfully",
      data: result.application,
    });
  }

  const updated = await withTransaction(async (session) => {
    if (req.sanitizedBody.resume) {
      const touchedResume = await Resume.findOneAndUpdate(
        { _id: req.sanitizedBody.resume, owner: req.user.id },
        { $set: { lastLinkedAt: new Date() } },
        { returnDocument: "after", projection: { _id: 1 }, session }
      );
      if (!touchedResume) {
        throw createHttpError(404, "Linked resume not found");
      }
    }

    const doc = await JobApplication.findOneAndUpdate(
      { _id: req.params.id, owner: req.user.id },
      { $set: req.sanitizedBody },
      { returnDocument: "after", runValidators: true, session }
    ).lean();

    if (!doc) return null;
    await syncApplicationFollowUpReminder(doc, session);
    return doc;
  });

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
 * Deletes an owned application, its status history, and its interviews atomically in a transaction.
 */
const deleteApplication = async (req, res) => {
  const deleted = await withTransaction(async (session) => {
    const removed = await JobApplication.findOneAndDelete(
      { _id: req.params.id, owner: req.user.id },
      { session }
    ).lean();

    if (!removed) return null;

    const interviews = await Interview.find(
      { application: removed._id, owner: req.user.id },
      { _id: 1 }
    )
      .session(session)
      .lean();
    const interviewIds = interviews.map((iv) => iv._id);

    const reminderMatch =
      interviewIds.length > 0
        ? {
            owner: req.user.id,
            $or: [{ application: removed._id }, { interview: { $in: interviewIds } }],
          }
        : { owner: req.user.id, application: removed._id };

    const reminders = await Reminder.find(reminderMatch, { _id: 1 }).session(session).lean();
    const reminderIds = reminders.map((r) => r._id);

    const notifOr = [{ application: removed._id }];
    if (interviewIds.length > 0) notifOr.push({ interview: { $in: interviewIds } });
    if (reminderIds.length > 0) notifOr.push({ reminder: { $in: reminderIds } });

    await StatusHistory.deleteMany(
      { application: removed._id, owner: req.user.id },
      { session }
    );
    await Interview.deleteMany(
      { application: removed._id, owner: req.user.id },
      { session }
    );
    await Reminder.deleteMany(reminderMatch, { session });
    await Notification.deleteMany({ owner: req.user.id, $or: notifOr }, { session });
    // Unlink saved analyses without deleting analyses or resumes
    await ResumeAnalysis.updateMany(
      { owner: req.user.id, application: removed._id },
      { $set: { application: null } },
      { session }
    );

    return removed;
  });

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
  getBoard,
  getApplicationById,
  getApplicationHistoryById,
  updateApplication,
  updateApplicationStatus,
  deleteApplication,
};

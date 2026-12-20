const mongoose = require("mongoose");
const { User } = require("../models/User");
const { JobApplication, APPLICATION_STATUSES, WORK_MODES } = require("../models/JobApplication");
const { StatusHistory } = require("../models/StatusHistory");
const { Interview, INTERVIEW_STATUSES, INTERVIEW_OUTCOMES } = require("../models/Interview");
const { Reminder, REMINDER_LIFECYCLE_STATUSES } = require("../models/Reminder");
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
} = require("../utils/analytics");
const { deriveReminderState } = require("../utils/reminders");
const {
  buildContentDisposition,
  buildCsvBuffer,
  formatExportDate,
  sanitizeExportFilename,
} = require("../utils/csvGenerator");
const {
  EXPORT_DATASETS,
  EXPORT_FORMAT_VERSION,
  MAX_CONCURRENT_EXPORTS,
  MAX_EXPORT_BYTES,
  MAX_EXPORT_ROWS,
  getExportCatalog,
  resolveSelectedColumns,
} = require("../utils/exportSchemas");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

let activeExports = 0;

/**
 * Acquires a bounded concurrent export slot (prevents Render 512MB RSS saturation).
 */
const withExportSlot = async (fn) => {
  if (activeExports >= MAX_CONCURRENT_EXPORTS) {
    throw createHttpError(
      503,
      "Too many concurrent exports in progress. Please wait a moment and try again."
    );
  }
  activeExports += 1;
  try {
    return await fn();
  } finally {
    activeExports = Math.max(0, activeExports - 1);
  }
};

const buildApplicationFilter = (ownerId, filters = {}, rangeConfig = null) => {
  const filter = { owner: ownerId };
  if (filters.useFilters !== false) {
    if (typeof filters.search === "string" && filters.search.trim()) {
      const rx = new RegExp(escapeRegex(filters.search.trim().slice(0, 120)), "i");
      filter.$or = [{ company: rx }, { role: rx }, { location: rx }];
    }
    if (typeof filters.status === "string" && filters.status.trim()) {
      if (!APPLICATION_STATUSES.includes(filters.status.trim())) {
        throw createHttpError(400, "Invalid status filter");
      }
      filter.status = filters.status.trim();
    }
    if (typeof filters.workMode === "string" && filters.workMode.trim()) {
      if (!WORK_MODES.includes(filters.workMode.trim())) {
        throw createHttpError(400, "Invalid workMode filter");
      }
      filter.workMode = filters.workMode.trim();
    }
  }
  if (rangeConfig && rangeConfig.start && rangeConfig.endExclusive) {
    filter.$expr = {
      $and: [
        { $gte: [{ $ifNull: ["$appliedDate", "$createdAt"] }, rangeConfig.start] },
        { $lt: [{ $ifNull: ["$appliedDate", "$createdAt"] }, rangeConfig.endExclusive] },
      ],
    };
  }
  return filter;
};

const buildInterviewFilter = (ownerId, filters = {}, rangeConfig = null) => {
  const filter = { owner: ownerId };
  if (filters.useFilters !== false) {
    if (typeof filters.status === "string" && filters.status.trim()) {
      if (!INTERVIEW_STATUSES.includes(filters.status.trim())) {
        throw createHttpError(400, "Invalid interview status filter");
      }
      filter.status = filters.status.trim();
    }
    if (typeof filters.outcome === "string" && filters.outcome.trim()) {
      if (!INTERVIEW_OUTCOMES.includes(filters.outcome.trim())) {
        throw createHttpError(400, "Invalid interview outcome filter");
      }
      filter.outcome = filters.outcome.trim();
    }
  }
  if (rangeConfig && rangeConfig.start && rangeConfig.endExclusive) {
    filter.startAt = { $gte: rangeConfig.start, $lt: rangeConfig.endExclusive };
  }
  return filter;
};

const buildReminderFilter = (ownerId, filters = {}, rangeConfig = null) => {
  const filter = { owner: ownerId };
  if (filters.useFilters !== false) {
    if (typeof filters.status === "string" && filters.status.trim()) {
      const s = filters.status.trim();
      if (REMINDER_LIFECYCLE_STATUSES.includes(s)) {
        filter.status = s;
      } else if (["Overdue", "Due Today", "Upcoming", "Snoozed"].includes(s)) {
        // Derived states require Pending persistence status; filtered cleanly in JS after load
        filter.status = "Pending";
      } else {
        throw createHttpError(400, "Invalid reminder status filter");
      }
    }
  }
  if (rangeConfig && rangeConfig.start && rangeConfig.endExclusive) {
    filter.dueAt = { $gte: rangeConfig.start, $lt: rangeConfig.endExclusive };
  }
  return filter;
};

const parseRangeFromInput = (input = {}) => {
  if (!input.range || input.range === "all") {
    return resolveAnalyticsRange({ range: "all" });
  }
  return resolveAnalyticsRange({
    range: input.range,
    startDate: input.startDate,
    endDate: input.endDate,
  });
};

const sendCsvResponse = (res, { filenamePrefix, buffer }) => {
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = sanitizeExportFilename(`${filenamePrefix}-${dateTag}`, "csv");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", buildContentDisposition(filename));
  res.setHeader("Content-Length", String(buffer.length));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(buffer);
};

/**
 * Computes consistent owner-scoped analytics metrics reusing server/utils/analytics.js definitions.
 */
const computeAnalyticsReportData = async (ownerId, rangeConfig, weeklyGoalTarget = 10) => {
  const now = new Date();
  const startOfToday = getUtcDayStart(now);
  const startOfTomorrow = new Date(startOfToday.getTime() + DAY_MS);
  const currentWeekStart = getIsoWeekStart(now);
  const trendsWindowStart = new Date(currentWeekStart.getTime() - 7 * 7 * DAY_MS);

  const rangeMatch = { owner: ownerId };
  if (rangeConfig.start && rangeConfig.endExclusive) {
    rangeMatch.$expr = {
      $and: [
        { $gte: [{ $ifNull: ["$appliedDate", "$createdAt"] }, rangeConfig.start] },
        { $lt: [{ $ifNull: ["$appliedDate", "$createdAt"] }, rangeConfig.endExclusive] },
      ],
    };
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

  const activeFollowUpMatch = {
    nextFollowUpDate: { $type: "date" },
    status: { $nin: ["Rejected", "Withdrawn", "Offer"] },
  };

  const [rangeResArr, liveResArr] = await Promise.all([
    JobApplication.aggregate([
      { $match: rangeMatch },
      { $addFields: { effectiveDate: { $ifNull: ["$appliedDate", "$createdAt"] } } },
      {
        $facet: {
          totalCount: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byWorkMode: [
            {
              $group: {
                _id: { $cond: [{ $in: ["$workMode", WORK_MODES] }, "$workMode", "Unknown"] },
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
        },
      },
    ]),
    JobApplication.aggregate([
      { $match: { owner: ownerId } },
      { $addFields: { effectiveDate: { $ifNull: ["$appliedDate", "$createdAt"] } } },
      {
        $facet: {
          totalAllTime: [{ $count: "count" }],
          weeklyTrends: [
            { $match: { effectiveDate: { $gte: trendsWindowStart, $lt: startOfTomorrow } } },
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
          dueTodayCount: [
            {
              $match: {
                ...activeFollowUpMatch,
                nextFollowUpDate: { $gte: startOfToday, $lt: startOfTomorrow },
              },
            },
            { $count: "count" },
          ],
          upcomingCount: [
            { $match: { ...activeFollowUpMatch, nextFollowUpDate: { $gte: startOfTomorrow } } },
            { $count: "count" },
          ],
        },
      },
    ]),
  ]);

  const rangeRes = rangeResArr[0] || {};
  const liveRes = liveResArr[0] || {};

  const byStatus = {};
  for (const s of APPLICATION_STATUSES) byStatus[s] = 0;
  for (const entry of rangeRes.byStatus || []) {
    if (entry._id in byStatus) byStatus[entry._id] = entry.count;
  }

  const total = rangeRes.totalCount?.[0]?.count || 0;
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

  const statusBreakdown = APPLICATION_STATUSES.map((status) => ({
    status,
    count: byStatus[status],
    percent: roundPercent(byStatus[status], total) ?? 0,
  }));

  const modeCounts = new Map([
    ["Remote", 0],
    ["Hybrid", 0],
    ["Onsite", 0],
  ]);
  for (const entry of rangeRes.byWorkMode || []) {
    if (entry._id === "Unknown" && entry.count > 0) modeCounts.set("Unknown", entry.count);
    else if (modeCounts.has(entry._id)) modeCounts.set(entry._id, entry.count);
  }
  const workModeDistribution = Array.from(modeCounts.entries()).map(([mode, count]) => ({
    mode,
    count,
    percent: roundPercent(count, total) ?? 0,
  }));

  const activityMap = new Map((rangeRes.activity || []).map((a) => [a._id, a.count]));
  const activitySeries = [];
  if (rangeConfig.granularity === "day" && rangeConfig.start && rangeConfig.endExclusive) {
    for (let ts = rangeConfig.start.getTime(); ts < rangeConfig.endExclusive.getTime(); ts += DAY_MS) {
      const d = new Date(ts);
      const key = toIsoDateKey(d);
      activitySeries.push({ date: key, label: formatShortUtc(d), count: activityMap.get(key) || 0 });
    }
  } else {
    for (const [key, count] of [...activityMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const d = new Date(`${key}T00:00:00.000Z`);
      activitySeries.push({ date: key, label: formatShortUtc(d), count });
    }
  }

  const weeklyMap = new Map((liveRes.weeklyTrends || []).map((w) => [w._id, w.count]));
  const weeklyTrends = [];
  for (let i = 0; i < 8; i += 1) {
    const wk = new Date(trendsWindowStart.getTime() + i * 7 * DAY_MS);
    const key = toIsoDateKey(wk);
    weeklyTrends.push({
      weekStart: key,
      label: formatShortUtc(wk),
      count: weeklyMap.get(key) || 0,
      isCurrentWeek: key === toIsoDateKey(currentWeekStart),
    });
  }

  const currentWeekCount = weeklyMap.get(toIsoDateKey(currentWeekStart)) || 0;
  const weeklyGoal = {
    goal: weeklyGoalTarget,
    currentWeekCount,
    remaining: Math.max(0, weeklyGoalTarget - currentWeekCount),
    percentComplete: roundPercent(currentWeekCount, weeklyGoalTarget) ?? 0,
    weekStart: toIsoDateKey(currentWeekStart),
  };

  const followUps = {
    overdueCount: liveRes.overdueCount?.[0]?.count || 0,
    dueTodayCount: liveRes.dueTodayCount?.[0]?.count || 0,
    upcomingCount: liveRes.upcomingCount?.[0]?.count || 0,
  };

  return {
    range: {
      key: rangeConfig.range,
      startDate: rangeConfig.startDate,
      endDate: rangeConfig.endDate,
      granularity: rangeConfig.granularity,
      dateBasis: "appliedDate_or_createdAt",
      timezone: "UTC",
    },
    totalAllTime: liveRes.totalAllTime?.[0]?.count || 0,
    summary,
    statusBreakdown,
    activitySeries,
    workModeDistribution,
    topCompanies: (rangeRes.topCompanies || []).map((c) => ({ company: c.company, count: c.count })),
    weeklyTrends,
    weeklyGoal,
    followUps,
  };
};

/**
 * GET /api/reports/summary
 * Unified owner-scoped summary for /reports & Printable Report view (live + range-scoped).
 */
const getReportsSummary = async (req, res) => {
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const rangeConfig = resolveAnalyticsRange(req.query);
  const weeklyGoalTarget = typeof req.user.weeklyGoal === "number" ? req.user.weeklyGoal : 10;
  const userTz = req.user.timezone || "UTC";
  const now = new Date();

  const ivMatch = { owner: ownerId };
  if (rangeConfig.start && rangeConfig.endExclusive) {
    ivMatch.startAt = { $gte: rangeConfig.start, $lt: rangeConfig.endExclusive };
  }

  const [analytics, interviewAgg, remindersList, resumeAgg, analysisAgg] = await Promise.all([
    computeAnalyticsReportData(ownerId, rangeConfig, weeklyGoalTarget),
    Interview.aggregate([
      { $match: ivMatch },
      {
        $facet: {
          total: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byOutcome: [{ $group: { _id: "$outcome", count: { $sum: 1 } } }],
        },
      },
    ]),
    Reminder.find({ owner: ownerId })
      .select("status dueAt snoozedUntil priority")
      .lean(),
    Resume.aggregate([
      { $match: { owner: ownerId } },
      {
        $lookup: {
          from: "job_applications",
          let: { rId: "$_id" },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ["$owner", ownerId] }, { $eq: ["$resume", "$$rId"] }] } } },
            { $group: { _id: "$status", count: { $sum: 1 } } },
          ],
          as: "_apps",
        },
      },
      { $project: { title: 1, versionLabel: 1, fileType: 1, fileSize: 1, isDefault: 1, extractionStatus: 1, _apps: 1 } },
      { $sort: { isDefault: -1, title: 1 } },
    ]),
    ResumeAnalysis.aggregate([
      { $match: { owner: ownerId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          avgScore: { $avg: "$overallScore" },
          latestAt: { $max: "$createdAt" },
        },
      },
    ]),
  ]);

  const ivRes = interviewAgg[0] || {};
  const interviewByStatus = { Scheduled: 0, Completed: 0, Cancelled: 0 };
  for (const s of ivRes.byStatus || []) if (s._id in interviewByStatus) interviewByStatus[s._id] = s.count;
  const interviewByOutcome = { Pending: 0, Passed: 0, Failed: 0, "No Response": 0 };
  for (const o of ivRes.byOutcome || []) if (o._id in interviewByOutcome) interviewByOutcome[o._id] = o.count;

  const reminderCounts = { Overdue: 0, "Due Today": 0, Upcoming: 0, Snoozed: 0, Completed: 0, Dismissed: 0 };
  for (const rem of remindersList) {
    const derived = deriveReminderState(rem, now, userTz);
    if (derived.displayState in reminderCounts) reminderCounts[derived.displayState] += 1;
  }

  const resumesSummary = resumeAgg.map((r) => {
    const linkedOutcomes = {};
    let linkedCount = 0;
    for (const a of r._apps || []) {
      linkedOutcomes[a._id] = a.count;
      linkedCount += a.count;
    }
    return {
      _id: r._id,
      title: r.title,
      versionLabel: r.versionLabel,
      fileType: r.fileType,
      fileSize: r.fileSize,
      isDefault: r.isDefault,
      extractionStatus: r.extractionStatus,
      linkedCount,
      linkedOutcomes,
    };
  });

  const aInfo = analysisAgg[0] || { total: 0, avgScore: null, latestAt: null };

  return res.status(200).json({
    success: true,
    data: {
      generatedAt: now.toISOString(),
      exportLimits: {
        maxRows: MAX_EXPORT_ROWS,
        maxBytes: MAX_EXPORT_BYTES,
        maxConcurrent: MAX_CONCURRENT_EXPORTS,
      },
      catalog: getExportCatalog(),
      analytics,
      interviews: {
        total: ivRes.total?.[0]?.count || 0,
        byStatus: interviewByStatus,
        byOutcome: interviewByOutcome,
        dateScope: "selected_range",
      },
      reminders: {
        total: remindersList.length,
        counts: reminderCounts,
        dateScope: "live",
        timezone: userTz,
      },
      resumes: {
        total: resumesSummary.length,
        items: resumesSummary,
        dateScope: "live",
      },
      analyses: {
        total: aInfo.total || 0,
        averageEstimatedScore:
          typeof aInfo.avgScore === "number" ? Math.round(aInfo.avgScore * 10) / 10 : null,
        latestAt: aInfo.latestAt || null,
        dateScope: "live",
      },
    },
  });
};

/**
 * POST /api/exports/preview
 * Returns exact record count, validated columns, sensitive flags & limit check (read-only).
 */
const previewExport = async (req, res) => {
  const { dataset, columns, includeSensitive = false, filters = {} } = req.body || {};
  if (!EXPORT_DATASETS[dataset]) {
    throw createHttpError(400, "Invalid export dataset");
  }

  const selectedCols = resolveSelectedColumns(dataset, columns, Boolean(includeSensitive));
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const rangeConfig = parseRangeFromInput(filters);

  let count = 0;
  if (dataset === "applications") {
    count = await JobApplication.countDocuments(buildApplicationFilter(ownerId, filters, rangeConfig));
  } else if (dataset === "interviews") {
    count = await Interview.countDocuments(buildInterviewFilter(ownerId, filters, rangeConfig));
  } else if (dataset === "reminders") {
    const rFilter = buildReminderFilter(ownerId, filters, rangeConfig);
    const derivedFilter =
      filters.useFilters !== false &&
      typeof filters.status === "string" &&
      ["Overdue", "Due Today", "Upcoming", "Snoozed"].includes(filters.status.trim())
        ? filters.status.trim()
        : null;
    if (derivedFilter) {
      const now = new Date();
      const userTz = req.user.timezone || "UTC";
      const candidates = await Reminder.find(rFilter).select("status dueAt snoozedUntil").lean();
      count = candidates.filter((r) => deriveReminderState(r, now, userTz).displayState === derivedFilter).length;
    } else {
      count = await Reminder.countDocuments(rFilter);
    }
  } else if (dataset === "resumes") {
    count = await Resume.countDocuments({ owner: ownerId });
  } else if (dataset === "analyses") {
    const f = { owner: ownerId };
    if (rangeConfig.start && rangeConfig.endExclusive) {
      f.createdAt = { $gte: rangeConfig.start, $lt: rangeConfig.endExclusive };
    }
    count = await ResumeAnalysis.countDocuments(f);
  } else if (dataset === "analytics") {
    const data = await computeAnalyticsReportData(ownerId, rangeConfig, req.user.weeklyGoal || 10);
    count =
      10 +
      data.statusBreakdown.length +
      data.workModeDistribution.length +
      data.topCompanies.length +
      data.activitySeries.length +
      data.weeklyTrends.length;
  }

  return res.status(200).json({
    success: true,
    data: {
      dataset,
      exactCount: count,
      exceedsRowLimit: count > MAX_EXPORT_ROWS,
      maxRows: MAX_EXPORT_ROWS,
      maxBytes: MAX_EXPORT_BYTES,
      selectedColumns: selectedCols,
      includesSensitive: selectedCols.some((c) => c.sensitive),
    },
  });
};

/**
 * Shared CSV cursor helper enforcing MAX_EXPORT_ROWS and client-disconnect cleanup.
 */
const collectCursorRows = async (req, res, query, mapDocToRow) => {
  let disconnected = false;
  const onClose = () => {
    disconnected = true;
  };
  res.on("close", onClose);

  const cursor = query.cursor({ batchSize: 200 });
  const rows = [];
  try {
    for await (const doc of cursor) {
      if (disconnected || res.writableEnded) {
        return null;
      }
      if (rows.length >= MAX_EXPORT_ROWS) {
        throw createHttpError(
          413,
          `Export exceeds maximum limit of ${MAX_EXPORT_ROWS} rows. Narrow your date range or filters to continue.`
        );
      }
      rows.push(mapDocToRow(doc));
    }
    return rows;
  } finally {
    res.off("close", onClose);
    await cursor.close().catch(() => {});
  }
};

/**
 * POST /api/exports/applications
 */
const exportApplications = async (req, res) =>
  withExportSlot(async () => {
    const {
      columns,
      includeSensitive = false,
      includeBom = true,
      timestampFormat = "iso",
      filters = {},
      sortBy = "createdAt",
      order = "desc",
    } = req.body || {};

    const selectedCols = resolveSelectedColumns("applications", columns, Boolean(includeSensitive));
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const rangeConfig = parseRangeFromInput(filters);
    const filter = buildApplicationFilter(ownerId, filters, rangeConfig);
    const allowedSorts = new Set(["createdAt", "updatedAt", "company", "role", "status", "appliedDate", "nextFollowUpDate"]);
    const safeSort = allowedSorts.has(sortBy) ? sortBy : "createdAt";
    const dir = String(order).toLowerCase() === "asc" ? 1 : -1;
    const tz = req.user.timezone || "UTC";

    const selectFields = [
      "company", "role", "status", "workMode", "location", "appliedDate", "nextFollowUpDate",
      "jobUrl", "resume", "createdAt", "updatedAt", "salary", "contactName", "contactEmail",
    ];
    if (selectedCols.some((c) => c.key === "notes")) selectFields.push("notes");
    if (selectedCols.some((c) => c.key === "jobDescription")) selectFields.push("jobDescription");

    const query = JobApplication.find(filter)
      .select(selectFields.join(" "))
      .populate("resume", "title versionLabel")
      .sort({ [safeSort]: dir, _id: dir })
      .lean();

    const rows = await collectCursorRows(req, res, query, (doc) =>
      selectedCols.map((col) => {
        switch (col.key) {
          case "company": return doc.company || "";
          case "role": return doc.role || "";
          case "status": return doc.status || "";
          case "workMode": return doc.workMode || "";
          case "location": return doc.location || "";
          case "appliedDate": return formatExportDate(doc.appliedDate, { timestampFormat, timeZone: tz, dateOnly: true });
          case "nextFollowUpDate": return formatExportDate(doc.nextFollowUpDate, { timestampFormat, timeZone: tz, dateOnly: true });
          case "jobUrl": return doc.jobUrl || "";
          case "resumeTitle": return doc.resume?.title || "";
          case "resumeVersion": return doc.resume?.versionLabel || "";
          case "createdAt": return formatExportDate(doc.createdAt, { timestampFormat, timeZone: tz });
          case "updatedAt": return formatExportDate(doc.updatedAt, { timestampFormat, timeZone: tz });
          case "salary": return doc.salary || "";
          case "contactName": return doc.contactName || "";
          case "contactEmail": return doc.contactEmail || "";
          case "notes": return doc.notes || "";
          case "jobDescription": return doc.jobDescription || "";
          default: return "";
        }
      })
    );
    if (rows === null) return;

    const buffer = buildCsvBuffer({
      headers: selectedCols.map((c) => c.label),
      rows,
      includeBom: Boolean(includeBom),
      maxBytes: MAX_EXPORT_BYTES,
    });
    return sendCsvResponse(res, { filenamePrefix: "careertrack-applications", buffer });
  });

/**
 * POST /api/exports/interviews
 */
const exportInterviews = async (req, res) =>
  withExportSlot(async () => {
    const {
      columns,
      includeSensitive = false,
      includeBom = true,
      timestampFormat = "iso",
      filters = {},
    } = req.body || {};

    const selectedCols = resolveSelectedColumns("interviews", columns, Boolean(includeSensitive));
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const rangeConfig = parseRangeFromInput(filters);
    const filter = buildInterviewFilter(ownerId, filters, rangeConfig);
    const tz = req.user.timezone || "UTC";

    const selectFields = [
      "application", "title", "roundNumber", "interviewType", "startAt", "endAt",
      "timezone", "meetingMode", "status", "outcome",
    ];
    for (const opt of ["meetingUrl", "interviewerName", "location", "preparationNotes", "notes"]) {
      if (selectedCols.some((c) => c.key === opt)) selectFields.push(opt);
    }

    const query = Interview.find(filter)
      .select(selectFields.join(" "))
      .populate("application", "company role")
      .sort({ startAt: 1, _id: 1 })
      .lean();

    const rows = await collectCursorRows(req, res, query, (doc) =>
      selectedCols.map((col) => {
        switch (col.key) {
          case "company": return doc.application?.company || "";
          case "role": return doc.application?.role || "";
          case "title": return doc.title || "";
          case "roundNumber": return typeof doc.roundNumber === "number" ? doc.roundNumber : "";
          case "interviewType": return doc.interviewType || "";
          case "startAt": return formatExportDate(doc.startAt, { timestampFormat, timeZone: doc.timezone || tz });
          case "endAt": return formatExportDate(doc.endAt, { timestampFormat, timeZone: doc.timezone || tz });
          case "timezone": return doc.timezone || "UTC";
          case "meetingMode": return doc.meetingMode || "";
          case "status": return doc.status || "";
          case "outcome": return doc.outcome || "";
          case "meetingUrl": return doc.meetingUrl || "";
          case "interviewerName": return doc.interviewerName || "";
          case "location": return doc.location || "";
          case "preparationNotes": return doc.preparationNotes || "";
          case "notes": return doc.notes || "";
          default: return "";
        }
      })
    );
    if (rows === null) return;

    const buffer = buildCsvBuffer({
      headers: selectedCols.map((c) => c.label),
      rows,
      includeBom: Boolean(includeBom),
      maxBytes: MAX_EXPORT_BYTES,
    });
    return sendCsvResponse(res, { filenamePrefix: "careertrack-interviews", buffer });
  });

/**
 * POST /api/exports/reminders (STRICTLY read-only — never mutates reminders or creates notifications!)
 */
const exportReminders = async (req, res) =>
  withExportSlot(async () => {
    const {
      columns,
      includeSensitive = false,
      includeBom = true,
      timestampFormat = "iso",
      filters = {},
    } = req.body || {};

    const selectedCols = resolveSelectedColumns("reminders", columns, Boolean(includeSensitive));
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const rangeConfig = parseRangeFromInput(filters);
    const filter = buildReminderFilter(ownerId, filters, rangeConfig);
    const derivedFilter =
      filters.useFilters !== false &&
      typeof filters.status === "string" &&
      ["Overdue", "Due Today", "Upcoming", "Snoozed"].includes(filters.status.trim())
        ? filters.status.trim()
        : null;
    const now = new Date();
    const tz = req.user.timezone || "UTC";

    const selectFields = [
      "title", "type", "priority", "dueAt", "snoozedUntil", "status", "completedAt",
      "timezone", "source", "application", "interview",
    ];
    if (selectedCols.some((c) => c.key === "description")) selectFields.push("description");

    const query = Reminder.find(filter)
      .select(selectFields.join(" "))
      .populate("application", "company role")
      .populate("interview", "title roundNumber")
      .sort({ dueAt: 1, _id: 1 })
      .lean();

    let disconnected = false;
    const onClose = () => { disconnected = true; };
    res.on("close", onClose);

    const rows = [];
    const cursor = query.cursor({ batchSize: 200 });
    try {
      for await (const doc of cursor) {
        if (disconnected || res.writableEnded) return;
        const derived = deriveReminderState(doc, now, tz);
        if (derivedFilter && derived.displayState !== derivedFilter) continue;
        if (rows.length >= MAX_EXPORT_ROWS) {
          throw createHttpError(413, `Export exceeds maximum limit of ${MAX_EXPORT_ROWS} rows. Narrow your filters.`);
        }
        const linkedParts = [];
        if (doc.application?.company) {
          linkedParts.push(`${doc.application.company}${doc.application.role ? ` — ${doc.application.role}` : ""}`);
        }
        if (doc.interview?.title) {
          linkedParts.push(`Interview: ${doc.interview.title}`);
        }
        rows.push(
          selectedCols.map((col) => {
            switch (col.key) {
              case "title": return doc.title || "";
              case "type": return doc.type || "";
              case "linkedEntity": return linkedParts.join(" | ");
              case "priority": return doc.priority || "";
              case "dueAt": return formatExportDate(doc.dueAt, { timestampFormat, timeZone: doc.timezone || tz });
              case "effectiveDueAt": return formatExportDate(derived.effectiveDueAt, { timestampFormat, timeZone: doc.timezone || tz });
              case "derivedStatus": return derived.displayState;
              case "completedAt": return formatExportDate(doc.completedAt, { timestampFormat, timeZone: tz });
              case "timezone": return doc.timezone || "UTC";
              case "source": return doc.source || "";
              case "description": return doc.description || "";
              default: return "";
            }
          })
        );
      }
    } finally {
      res.off("close", onClose);
      await cursor.close().catch(() => {});
    }

    const buffer = buildCsvBuffer({
      headers: selectedCols.map((c) => c.label),
      rows,
      includeBom: Boolean(includeBom),
      maxBytes: MAX_EXPORT_BYTES,
    });
    return sendCsvResponse(res, { filenamePrefix: "careertrack-reminders", buffer });
  });

/**
 * POST /api/exports/resumes (metadata ONLY — never binary contents or extractedText!)
 */
const exportResumes = async (req, res) =>
  withExportSlot(async () => {
    const {
      columns,
      includeBom = true,
      timestampFormat = "iso",
    } = req.body || {};

    const selectedCols = resolveSelectedColumns("resumes", columns, false);
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const tz = req.user.timezone || "UTC";

    const resumes = await Resume.aggregate([
      { $match: { owner: ownerId } },
      {
        $lookup: {
          from: "job_applications",
          let: { rId: "$_id" },
          pipeline: [
            { $match: { $expr: { $and: [{ $eq: ["$owner", ownerId] }, { $eq: ["$resume", "$$rId"] }] } } },
            { $group: { _id: "$status", count: { $sum: 1 } } },
          ],
          as: "_apps",
        },
      },
      { $project: { extractedText: 0, fileReference: 0, fileHash: 0 } },
      { $sort: { isDefault: -1, uploadedAt: -1 } },
      { $limit: MAX_EXPORT_ROWS + 1 },
    ]);

    if (resumes.length > MAX_EXPORT_ROWS) {
      throw createHttpError(413, `Export exceeds maximum limit of ${MAX_EXPORT_ROWS} rows.`);
    }

    const rows = resumes.map((doc) => {
      const outcomePairs = [];
      let linkedCount = 0;
      for (const a of doc._apps || []) {
        outcomePairs.push(`${a._id}: ${a.count}`);
        linkedCount += a.count;
      }
      return selectedCols.map((col) => {
        switch (col.key) {
          case "title": return doc.title || "";
          case "versionLabel": return doc.versionLabel || "";
          case "targetRole": return doc.targetRole || "";
          case "fileType": return (doc.fileType || "").toUpperCase();
          case "fileSizeBytes": return typeof doc.fileSize === "number" ? doc.fileSize : "";
          case "uploadedAt": return formatExportDate(doc.uploadedAt, { timestampFormat, timeZone: tz });
          case "extractionStatus": return doc.extractionStatus || "";
          case "isDefault": return Boolean(doc.isDefault);
          case "linkedCount": return linkedCount;
          case "linkedOutcomes": return outcomePairs.join("; ");
          default: return "";
        }
      });
    });

    const buffer = buildCsvBuffer({
      headers: selectedCols.map((c) => c.label),
      rows,
      includeBom: Boolean(includeBom),
      maxBytes: MAX_EXPORT_BYTES,
    });
    return sendCsvResponse(res, { filenamePrefix: "careertrack-resumes-metadata", buffer });
  });

/**
 * POST /api/exports/analyses
 */
const exportAnalyses = async (req, res) =>
  withExportSlot(async () => {
    const {
      columns,
      includeSensitive = false,
      includeBom = true,
      timestampFormat = "iso",
      filters = {},
    } = req.body || {};

    const selectedCols = resolveSelectedColumns("analyses", columns, Boolean(includeSensitive));
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const rangeConfig = parseRangeFromInput(filters);
    const filter = { owner: ownerId };
    if (rangeConfig.start && rangeConfig.endExclusive) {
      filter.createdAt = { $gte: rangeConfig.start, $lt: rangeConfig.endExclusive };
    }
    const tz = req.user.timezone || "UTC";

    const selectFields = [
      "jobTitle", "company", "resume", "overallScore", "componentScores",
      "matchedSkills", "missingSkills", "unassessedRequirements",
      "createdAt", "engineVersion", "scoringVersion",
    ];
    if (selectedCols.some((c) => c.key === "recommendations")) selectFields.push("recommendations");
    if (selectedCols.some((c) => c.key === "jobDescription")) selectFields.push("jobDescription");

    const query = ResumeAnalysis.find(filter)
      .select(selectFields.join(" "))
      .populate("resume", "title versionLabel")
      .sort({ createdAt: -1, _id: -1 })
      .lean();

    const rows = await collectCursorRows(req, res, query, (doc) =>
      selectedCols.map((col) => {
        switch (col.key) {
          case "jobTitle": return doc.jobTitle || "";
          case "company": return doc.company || "";
          case "resumeTitle": return doc.resume?.title || "";
          case "resumeVersion": return doc.resume?.versionLabel || "";
          case "overallScore": return typeof doc.overallScore === "number" ? doc.overallScore : "";
          case "componentScores":
            return Array.isArray(doc.componentScores)
              ? doc.componentScores
                  .map((c) => `${c.label || c.key}: ${c.assessed ? `${c.score}/100 (w${c.effectiveWeight ?? c.weight}%)` : "Not assessed"}`)
                  .join("; ")
              : "";
          case "matchedSkills":
            return Array.isArray(doc.matchedSkills)
              ? doc.matchedSkills.map((s) => s.name || s).join("; ")
              : "";
          case "missingSkills":
            return Array.isArray(doc.missingSkills)
              ? doc.missingSkills.map((s) => s.name || s).join("; ")
              : "";
          case "unassessedRequirements":
            return Array.isArray(doc.unassessedRequirements)
              ? doc.unassessedRequirements.join("; ")
              : "";
          case "createdAt": return formatExportDate(doc.createdAt, { timestampFormat, timeZone: tz });
          case "engineVersion": return doc.engineVersion || "";
          case "scoringVersion": return doc.scoringVersion || "";
          case "recommendations":
            return Array.isArray(doc.recommendations)
              ? doc.recommendations.map((r) => r.title || r.message || r).join("; ")
              : "";
          case "jobDescription": return doc.jobDescription || "";
          default: return "";
        }
      })
    );
    if (rows === null) return;

    const buffer = buildCsvBuffer({
      headers: selectedCols.map((c) => c.label),
      rows,
      includeBom: Boolean(includeBom),
      maxBytes: MAX_EXPORT_BYTES,
    });
    return sendCsvResponse(res, { filenamePrefix: "careertrack-resume-analyses", buffer });
  });

/**
 * POST /api/exports/analytics
 * Tabular structured analytics CSV strictly matching /api/applications/analytics definitions.
 */
const exportAnalytics = async (req, res) =>
  withExportSlot(async () => {
    const { includeBom = true, filters = {} } = req.body || {};
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const rangeConfig = parseRangeFromInput(filters);
    const data = await computeAnalyticsReportData(ownerId, rangeConfig, req.user.weeklyGoal || 10);
    const scopeLabel = `${rangeConfig.startDate || "all-time"} to ${rangeConfig.endDate} (UTC)`;

    const headers = ["Section", "Metric", "Label / Date", "Value", "Unit", "Date Scope", "Definition / Notes"];
    const rows = [
      ["Summary", "Total Applications", scopeLabel, data.summary.total, "count", "selected_range", "All applications in range"],
      ["Summary", "Total Submitted", scopeLabel, data.summary.submitted, "count", "selected_range", "Total minus Saved"],
      ["Summary", "Active Pipeline", scopeLabel, data.summary.active, "count", "selected_range", "Applied + Assessment + Interview"],
      ["Summary", "Current Interview-Status Rate", scopeLabel, data.summary.interviewStageRate ?? "", "%", "selected_range", "Current Interview / (Applied+Assessment+Interview+Offer+Rejected)"],
      ["Summary", "Current Offer-Status Rate", scopeLabel, data.summary.offerStageRate ?? "", "%", "selected_range", "Current Offer / outcome denominator"],
      ["Summary", "Positive Outcome Rate", scopeLabel, data.summary.positiveOutcomeRate ?? "", "%", "selected_range", "(Assessment+Interview+Offer) / outcome denominator"],
      ["Follow-ups", "Overdue Follow-ups", "Live", data.followUps.overdueCount, "count", "live", "Active apps with nextFollowUpDate < today UTC"],
      ["Follow-ups", "Due Today Follow-ups", "Live", data.followUps.dueTodayCount, "count", "live", "Active apps with nextFollowUpDate today UTC"],
      ["Follow-ups", "Upcoming Follow-ups", "Live", data.followUps.upcomingCount, "count", "live", "Active apps with nextFollowUpDate > today UTC"],
      ["Weekly Goal", "Current Week Progress", data.weeklyGoal.weekStart, data.weeklyGoal.currentWeekCount, "count", "live", `Target: ${data.weeklyGoal.goal} (Mon-Sun UTC)`],
      ...data.statusBreakdown.map((s) => ["Status Distribution", s.status, s.status, s.count, "count", "selected_range", `${s.percent}% of total in range`]),
      ...data.workModeDistribution.map((w) => ["Work Mode Distribution", w.mode, w.mode, w.count, "count", "selected_range", `${w.percent}% of total in range`]),
      ...data.topCompanies.map((c) => ["Top Companies", "Applications", c.company, c.count, "count", "selected_range", "Case-insensitive trimmed grouping"]),
      ...data.activitySeries.map((a) => ["Activity Series", data.range.granularity === "week" ? "Weekly Count" : "Daily Count", a.date, a.count, "count", "selected_range", "effectiveDate = appliedDate || createdAt (UTC)"]),
      ...data.weeklyTrends.map((w) => ["Weekly Trends", w.isCurrentWeek ? "Current Week (Partial)" : "Completed Week", w.weekStart, w.count, "count", "live", "ISO Monday-Sunday UTC"]),
    ];

    const buffer = buildCsvBuffer({
      headers,
      rows,
      includeBom: Boolean(includeBom),
      maxBytes: MAX_EXPORT_BYTES,
    });
    return sendCsvResponse(res, { filenamePrefix: "careertrack-analytics-report", buffer });
  });

/**
 * POST /api/exports/personal-data
 * Sensitive password-confirmed versioned JSON export of user-owned CareerTrack records.
 * Strictly excludes password hash, refresh tokens, JWT secrets, auth internals, binary resume files,
 * and extracted resume text. Never logs supplied password or exported payload.
 */
const exportPersonalData = async (req, res) =>
  withExportSlot(async () => {
    const { currentPassword, includeJobDescriptions = false } = req.body || {};
    if (typeof currentPassword !== "string" || !currentPassword) {
      throw createHttpError(400, "Current password confirmation is required to export personal data.");
    }

    const userDoc = await User.findById(req.user.id).select("+password");
    if (!userDoc) throw createHttpError(404, "Account not found");

    const valid = await userDoc.comparePassword(currentPassword);
    if (!valid) throw createHttpError(401, "Current password is incorrect.");

    const ownerId = userDoc._id;
    const safeUser = userDoc.toSafeObject();

    const appSelect = includeJobDescriptions ? "-owner -__v" : "-owner -__v -jobDescription";
    const analysisSelect = includeJobDescriptions
      ? "-owner -__v -resumeFileHash -inputHash +jobDescription"
      : "-owner -__v -resumeFileHash -inputHash -jobDescription";

    const [applications, statusHistory, interviews, reminders, notifications, resumes, analyses] =
      await Promise.all([
        JobApplication.find({ owner: ownerId }).select(appSelect).limit(MAX_EXPORT_ROWS).lean(),
        StatusHistory.find({ owner: ownerId }).select("-owner -__v").limit(MAX_EXPORT_ROWS).lean(),
        Interview.find({ owner: ownerId }).select("-owner -__v").limit(MAX_EXPORT_ROWS).lean(),
        Reminder.find({ owner: ownerId }).select("-owner -__v").limit(MAX_EXPORT_ROWS).lean(),
        Notification.find({ owner: ownerId }).select("-owner -__v").limit(MAX_EXPORT_ROWS).lean(),
        Resume.find({ owner: ownerId })
          .select("-owner -__v -extractedText -fileReference -fileHash")
          .limit(100)
          .lean(),
        ResumeAnalysis.find({ owner: ownerId })
          .select(analysisSelect)
          .limit(200)
          .lean(),
      ]);

    const payload = {
      exportVersion: EXPORT_FORMAT_VERSION,
      generatedAt: new Date().toISOString(),
      disclaimer:
        "This export contains your CareerTrack application records for convenience. It is not a full database backup and excludes authentication credentials and binary resume files (download resume files individually from /resumes).",
      included: [
        "Non-sensitive profile fields and preferences",
        "Job applications",
        "Status transition history",
        "Interviews",
        "Reminders",
        "Notifications",
        "Resume metadata",
        "Saved resume match analyses",
      ],
      excluded: [
        "Password hashes",
        "Raw refresh tokens and refresh-token hashes",
        "JWT secrets and internal authentication/session metadata",
        "Database credentials",
        "Binary resume file contents (download separately from Resumes page)",
        "Complete extracted resume plain text",
        ...(includeJobDescriptions ? [] : ["Full job description texts (opt-in not selected)"]),
      ],
      data: {
        profile: {
          name: safeUser.name,
          email: safeUser.email,
          headline: safeUser.headline,
          bio: safeUser.bio,
          location: safeUser.location,
          targetJobTitle: safeUser.targetJobTitle,
          experienceLevel: safeUser.experienceLevel,
          linkedinUrl: safeUser.linkedinUrl,
          githubUrl: safeUser.githubUrl,
          portfolioUrl: safeUser.portfolioUrl,
          avatarColor: safeUser.avatarColor,
          createdAt: safeUser.createdAt,
        },
        preferences: {
          weeklyGoal: safeUser.weeklyGoal,
          targetRoles: safeUser.targetRoles,
          preferredIndustries: safeUser.preferredIndustries,
          preferredLocations: safeUser.preferredLocations,
          preferredWorkModes: safeUser.preferredWorkModes,
          preferredEmploymentTypes: safeUser.preferredEmploymentTypes,
          timezone: safeUser.timezone,
          timeFormat: safeUser.timeFormat,
          dateFormat: safeUser.dateFormat,
          appearance: safeUser.appearance,
          notificationPreferences: safeUser.notificationPreferences,
        },
        applications,
        statusHistory,
        interviews,
        reminders,
        notifications,
        resumeMetadata: resumes,
        resumeAnalyses: analyses,
      },
    };

    const jsonBuffer = Buffer.from(JSON.stringify(payload, null, 2), "utf8");
    if (jsonBuffer.length > MAX_EXPORT_BYTES) {
      throw createHttpError(413, "Personal data export exceeded maximum 10 MB size limit.");
    }

    const filename = sanitizeExportFilename(
      `careertrack-personal-data-${new Date().toISOString().slice(0, 10)}`,
      "json"
    );
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", buildContentDisposition(filename));
    res.setHeader("Content-Length", String(jsonBuffer.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(jsonBuffer);
  });

module.exports = {
  getReportsSummary,
  previewExport,
  exportApplications,
  exportInterviews,
  exportReminders,
  exportResumes,
  exportAnalyses,
  exportAnalytics,
  exportPersonalData,
};

const ALLOWED_RANGES = Object.freeze(["7d", "30d", "90d", "all", "custom"]);
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CUSTOM_SPAN_DAYS = 3660;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns UTC midnight for a given Date.
 */
const getUtcDayStart = (date = new Date()) => {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  return start;
};

/**
 * Returns ISO week Monday 00:00:00.000Z for the given UTC date.
 */
const getIsoWeekStart = (date) => {
  const start = getUtcDayStart(date);
  const utcDay = start.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  start.setUTCDate(start.getUTCDate() + diffToMonday);
  return start;
};

/**
 * Parses a strict YYYY-MM-DD calendar date into UTC midnight, rejecting rollovers (e.g., 2026-02-30).
 */
const parseStrictDateKey = (value) => {
  if (typeof value !== "string" || !DATE_KEY_REGEX.test(value.trim())) return null;
  const trimmed = value.trim();
  const [year, month, day] = trimmed.split("-").map((n) => Number.parseInt(n, 10));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
};

const toIsoDateKey = (date) => date.toISOString().slice(0, 10);

const formatShortUtc = (date) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);

const roundPercent = (numerator, denominator) =>
  denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : null;

/**
 * Validates and resolves date range query params into UTC inclusive-start / exclusive-end bounds.
 */
const resolveAnalyticsRange = (query = {}, now = new Date()) => {
  const rawRange = query.range === undefined || query.range === "" ? "30d" : query.range;
  if (typeof rawRange !== "string" || !ALLOWED_RANGES.includes(rawRange.trim())) {
    const err = new Error("Invalid range parameter");
    err.statusCode = 400;
    err.details = [
      { field: "range", message: `Allowed values: ${ALLOWED_RANGES.join(", ")}` },
    ];
    throw err;
  }

  const range = rawRange.trim();
  const startOfToday = getUtcDayStart(now);
  const endExclusive = new Date(startOfToday.getTime() + DAY_MS);

  if (range === "all") {
    return {
      range,
      start: null,
      endExclusive: null,
      startDate: null,
      endDate: toIsoDateKey(startOfToday),
      granularity: "week",
    };
  }

  if (range === "custom") {
    const start = parseStrictDateKey(query.startDate);
    const endInclusive = parseStrictDateKey(query.endDate);
    const details = [];

    if (!start) {
      details.push({ field: "startDate", message: "Valid startDate (YYYY-MM-DD) is required" });
    }
    if (!endInclusive) {
      details.push({ field: "endDate", message: "Valid endDate (YYYY-MM-DD) is required" });
    }
    if (start && endInclusive && start > endInclusive) {
      details.push({ field: "endDate", message: "endDate must be on or after startDate" });
    }

    if (details.length > 0) {
      const err = new Error("Invalid custom date range");
      err.statusCode = 400;
      err.details = details;
      throw err;
    }

    const spanDays = Math.round((endInclusive.getTime() - start.getTime()) / DAY_MS) + 1;
    if (spanDays > MAX_CUSTOM_SPAN_DAYS) {
      const err = new Error("Custom date range is too large");
      err.statusCode = 400;
      err.details = [
        { field: "endDate", message: `Date range cannot exceed ${MAX_CUSTOM_SPAN_DAYS} days` },
      ];
      throw err;
    }

    return {
      range,
      start,
      endExclusive: new Date(endInclusive.getTime() + DAY_MS),
      startDate: toIsoDateKey(start),
      endDate: toIsoDateKey(endInclusive),
      granularity: spanDays > 120 ? "week" : "day",
    };
  }

  const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  const start = new Date(startOfToday);
  start.setUTCDate(start.getUTCDate() - (days - 1));

  return {
    range,
    start,
    endExclusive,
    startDate: toIsoDateKey(start),
    endDate: toIsoDateKey(startOfToday),
    granularity: "day",
  };
};

/**
 * Generates rule-based, factual insights strictly from real user data (zero external AI APIs).
 */
const buildSmartInsights = ({
  totalAllTime,
  summary,
  weeklyGoal,
  workModeDistribution,
  followUps,
  topCompanies,
}) => {
  const insights = [];

  if (totalAllTime === 0) {
    insights.push({
      id: "get-started",
      tone: "info",
      title: "Ready to build your pipeline",
      description:
        "Add your first job application to unlock weekly goal tracking, work-mode trends, and follow-up reminders.",
    });
    return insights;
  }

  // Weekly goal insight (always live current ISO week)
  if (weeklyGoal.remaining === 0) {
    insights.push({
      id: "weekly-goal-met",
      tone: "success",
      title: "Weekly application goal reached",
      description: `You have recorded ${weeklyGoal.currentWeekCount} of your ${weeklyGoal.goal} target applications this week (Mon–Sun UTC).`,
    });
  } else {
    insights.push({
      id: "weekly-goal-progress",
      tone: "info",
      title: "Weekly goal in progress",
      description: `You have recorded ${weeklyGoal.currentWeekCount} of your ${weeklyGoal.goal} target applications this week (${weeklyGoal.remaining} remaining).`,
    });
  }

  // Follow-up insights (real active applications only)
  if (followUps.overdueCount > 0) {
    insights.push({
      id: "overdue-followups",
      tone: "warning",
      title: `${followUps.overdueCount} overdue ${followUps.overdueCount === 1 ? "follow-up" : "follow-ups"}`,
      description: "Consider checking in on these active applications or updating their status.",
    });
  } else if (followUps.dueTodayCount > 0) {
    insights.push({
      id: "due-today-followups",
      tone: "info",
      title: `${followUps.dueTodayCount} ${followUps.dueTodayCount === 1 ? "follow-up" : "follow-ups"} due today`,
      description: "Review your follow-up list below to stay responsive with recruiters.",
    });
  } else if (followUps.upcomingCount > 0) {
    insights.push({
      id: "upcoming-followups",
      tone: "info",
      title: `${followUps.upcomingCount} upcoming ${followUps.upcomingCount === 1 ? "follow-up" : "follow-ups"}`,
      description: "You have no overdue items — keep tracking next steps on active roles.",
    });
  }

  // Active interview stage count
  if (summary.byStatus.Interview > 0) {
    insights.push({
      id: "active-interviews",
      tone: "success",
      title: `${summary.byStatus.Interview} ${summary.byStatus.Interview === 1 ? "application" : "applications"} in interview stage`,
      description: "Keep notes and contact details up to date before each round.",
    });
  }

  // Most targeted work mode (only when sample size >= 3 to avoid tiny-sample noise)
  if (summary.total >= 3) {
    const sortedModes = [...workModeDistribution].sort((a, b) => b.count - a.count);
    if (sortedModes[0]?.count > 0 && sortedModes[0].count > (sortedModes[1]?.count ?? 0)) {
      insights.push({
        id: "top-work-mode",
        tone: "neutral",
        title: `Most targeted work mode: ${sortedModes[0].mode}`,
        description: `${sortedModes[0].count} of ${summary.total} applications in the selected range are ${sortedModes[0].mode}.`,
      });
    }
  }

  // Repeat applications to same company
  if (topCompanies.length > 0 && topCompanies[0].count >= 2) {
    insights.push({
      id: "top-company",
      tone: "neutral",
      title: `Top target company: ${topCompanies[0].company}`,
      description: `You have tracked ${topCompanies[0].count} applications for ${topCompanies[0].company} in the selected range.`,
    });
  }

  // Saved-but-unsubmitted reminder
  if (summary.byStatus.Saved >= 3 && summary.submitted === 0) {
    insights.push({
      id: "saved-reminder",
      tone: "info",
      title: `${summary.byStatus.Saved} saved roles waiting to submit`,
      description: "When you apply, update the status to Applied and log the applied date.",
    });
  }

  return insights.slice(0, 6);
};

module.exports = {
  ALLOWED_RANGES,
  DAY_MS,
  getUtcDayStart,
  getIsoWeekStart,
  toIsoDateKey,
  formatShortUtc,
  roundPercent,
  resolveAnalyticsRange,
  buildSmartInsights,
};

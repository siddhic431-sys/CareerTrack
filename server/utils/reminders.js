const { Reminder } = require("../models/Reminder");
const { Notification } = require("../models/Notification");
const { getZonedParts, isValidTimeZone, zonedDateTimeToUtc } = require("./timezone");

// Canonical closed statuses matching applicationController.js and analytics.js
const CLOSED_APPLICATION_STATUSES = Object.freeze(["Offer", "Rejected", "Withdrawn"]);

const PRIORITY_WEIGHT = Object.freeze({
  High: 3,
  Medium: 2,
  Low: 1,
});

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const NOTIFICATION_RETENTION_DAYS = 90;

const pad2 = (n) => String(n).padStart(2, "0");

/**
 * Normalizes a requested timezone, falling back to "UTC" if missing or invalid.
 */
const resolveDisplayTimeZone = (rawTz) => {
  if (typeof rawTz === "string" && isValidTimeZone(rawTz.trim())) {
    return rawTz.trim();
  }
  return "UTC";
};

/**
 * Computes UTC instants for start of today and start of tomorrow in the given IANA timezone.
 * Handles DST transitions cleanly using zonedDateTimeToUtc.
 */
const getDayBoundsInTimeZone = (now = new Date(), timeZone = "UTC") => {
  const tz = resolveDisplayTimeZone(timeZone);
  const parts = getZonedParts(now, tz);
  const todayKey = `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;

  const tomorrowDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  const tomorrowKey = `${tomorrowDate.getUTCFullYear()}-${pad2(tomorrowDate.getUTCMonth() + 1)}-${pad2(tomorrowDate.getUTCDate())}`;

  const startTodayRes = zonedDateTimeToUtc({ dateStr: todayKey, timeStr: "00:00", timeZone: tz });
  const startTomorrowRes = zonedDateTimeToUtc({ dateStr: tomorrowKey, timeStr: "00:00", timeZone: tz });

  const startOfToday = startTodayRes.valid
    ? startTodayRes.date
    : new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0));
  const startOfTomorrow = startTomorrowRes.valid
    ? startTomorrowRes.date
    : new Date(startOfToday.getTime() + DAY_MS);

  return { timeZone: tz, todayKey, tomorrowKey, startOfToday, startOfTomorrow };
};

/**
 * Returns effective due timestamp (uses active snoozedUntil when snoozed, else original dueAt).
 */
const getEffectiveDueAt = (reminder) => {
  if (reminder.status === "Pending" && reminder.snoozedUntil) {
    return new Date(reminder.snoozedUntil);
  }
  return new Date(reminder.dueAt);
};

/**
 * Computes derived display state without mutating or persisting time-dependent labels.
 */
const deriveReminderState = (reminder, now = new Date(), timeZone = "UTC") => {
  const effectiveDueAt = getEffectiveDueAt(reminder);
  const { startOfToday, startOfTomorrow } = getDayBoundsInTimeZone(now, timeZone);

  let displayState = reminder.status;
  let isPastDueTime = false;

  if (reminder.status === "Pending") {
    const snoozedDate = reminder.snoozedUntil ? new Date(reminder.snoozedUntil) : null;
    if (snoozedDate && snoozedDate.getTime() > now.getTime()) {
      displayState = "Snoozed";
    } else if (effectiveDueAt.getTime() < startOfToday.getTime()) {
      displayState = "Overdue";
      isPastDueTime = true;
    } else if (effectiveDueAt.getTime() < startOfTomorrow.getTime()) {
      displayState = "Due Today";
      isPastDueTime = effectiveDueAt.getTime() <= now.getTime();
    } else {
      displayState = "Upcoming";
    }
  }

  return {
    effectiveDueAt,
    displayState,
    isPastDueTime,
    priorityWeight: PRIORITY_WEIGHT[reminder.priority] || 0,
  };
};

/**
 * Enriches a lean reminder document with derived display fields.
 */
const enrichReminder = (reminder, now = new Date(), timeZone = "UTC") => {
  const derived = deriveReminderState(reminder, now, timeZone);
  return {
    ...reminder,
    effectiveDueAt: derived.effectiveDueAt.toISOString(),
    displayState: derived.displayState,
    isPastDueTime: derived.isPastDueTime,
  };
};

/**
 * Computes a snoozedUntil Date for a preset or custom timestamp.
 * "tomorrow" resolves to 09:00 local time in the provided IANA timezone (DST-safe).
 */
const computeSnoozeUntil = ({ preset, customDate, customTime, timezone, now = new Date() }) => {
  const tz = resolveDisplayTimeZone(timezone);

  if (preset === "15m") return { valid: true, date: new Date(now.getTime() + 15 * MINUTE_MS) };
  if (preset === "1h") return { valid: true, date: new Date(now.getTime() + HOUR_MS) };
  if (preset === "1w") return { valid: true, date: new Date(now.getTime() + 7 * DAY_MS) };

  if (preset === "tomorrow") {
    const parts = getZonedParts(now, tz);
    const tomorrowUtc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
    const tomorrowKey = `${tomorrowUtc.getUTCFullYear()}-${pad2(tomorrowUtc.getUTCMonth() + 1)}-${pad2(tomorrowUtc.getUTCDate())}`;
    const res = zonedDateTimeToUtc({ dateStr: tomorrowKey, timeStr: "09:00", timeZone: tz });
    if (!res.valid) {
      // Fallback safely to 10:00 if 09:00 somehow hits a DST gap
      const fallback = zonedDateTimeToUtc({ dateStr: tomorrowKey, timeStr: "10:00", timeZone: tz });
      return fallback.valid ? { valid: true, date: fallback.date } : { valid: false, message: res.message };
    }
    return { valid: true, date: res.date };
  }

  if (preset === "custom") {
    const res = zonedDateTimeToUtc({ dateStr: customDate, timeStr: customTime, timeZone: tz });
    if (!res.valid) return { valid: false, message: res.message };
    if (res.date.getTime() <= now.getTime()) {
      return { valid: false, message: "Snooze time must be in the future." };
    }
    return { valid: true, date: res.date };
  }

  return { valid: false, message: "Invalid snooze preset." };
};

/**
 * Computes canonical UTC reminder timestamp representing 09:00 local time on the date-only
 * YYYY-MM-DD key inside the user's saved IANA timezone.
 * Preserves the exact intended local calendar date across every timezone (UTC-10 Honolulu,
 * America/New_York DST, Asia/Kolkata, UTC+14 Kiritimati).
 */
const getFollowUpDueAtUtc = (nextFollowUpDate, timeZone = "UTC") => {
  const tz = resolveDisplayTimeZone(timeZone);
  const dateKey = new Date(nextFollowUpDate).toISOString().slice(0, 10);
  const conv = zonedDateTimeToUtc({ dateStr: dateKey, timeStr: "09:00", timeZone: tz });
  if (conv.valid) {
    return { dateKey, dueAt: conv.date, timezone: tz };
  }
  const fallback = zonedDateTimeToUtc({ dateStr: dateKey, timeStr: "10:00", timeZone: tz });
  if (fallback.valid) {
    return { dateKey, dueAt: fallback.date, timezone: tz };
  }
  const [y, m, d] = dateKey.split("-").map(Number);
  return { dateKey, dueAt: new Date(Date.UTC(y, m - 1, d, 9, 0, 0, 0)), timezone: "UTC" };
};

const loadUserPrefs = async (ownerId, session = null) => {
  const { User, DEFAULT_NOTIFICATION_PREFS } = require("../models/User");
  const user = await User.findById(ownerId)
    .select("timezone notificationPreferences")
    .session(session || null)
    .lean();
  const tz = resolveDisplayTimeZone(user?.timezone);
  const np = { ...DEFAULT_NOTIFICATION_PREFS, ...(user?.notificationPreferences || {}) };
  return { timezone: tz, notificationPreferences: np };
};

/**
 * Idempotently creates/updates/dismisses the automatic follow-up reminder for a JobApplication.
 * Source of truth: JobApplication.nextFollowUpDate (date-only), anchored to 09:00 in user's saved timezone.
 * Respects existing user Completion, Dismissal, or Snooze when sourceDateKey has not changed.
 */
const syncApplicationFollowUpReminder = async (application, session = null, options = {}) => {
  if (!application || !application._id || !application.owner) return null;

  const opts = session ? { session } : {};
  const dedupKey = `app-followup:${application._id}`;
  const isClosed = CLOSED_APPLICATION_STATUSES.includes(application.status);
  const hasDate = Boolean(application.nextFollowUpDate);

  const existing = await Reminder.findOne({
    owner: application.owner,
    deduplicationKey: dedupKey,
  }).session(session || null);

  if (!hasDate || isClosed) {
    if (existing && existing.status === "Pending") {
      existing.status = "Dismissed";
      existing.dismissedAt = new Date();
      existing.autoDismissed = true;
      existing.snoozedUntil = null;
      existing.version = (existing.version || 0) + 1;
      await existing.save(opts);
      return existing;
    }
    return existing;
  }

  const userTz = options.timeZone
    ? resolveDisplayTimeZone(options.timeZone)
    : (await loadUserPrefs(application.owner, session)).timezone;

  const { dateKey, dueAt, timezone } = getFollowUpDueAtUtc(application.nextFollowUpDate, userTz);
  const title = `Follow up: ${application.company} (${application.role})`.slice(0, 140);
  const description = `Scheduled follow-up for your ${application.status} application at ${application.company}.`.slice(
    0,
    2000
  );

  if (!existing) {
    const [created] = await Reminder.create(
      [
        {
          owner: application.owner,
          application: application._id,
          interview: null,
          title,
          description,
          type: "Application Follow-up",
          priority: application.status === "Interview" ? "High" : "Medium",
          dueAt,
          timezone,
          status: "Pending",
          source: "application_followup",
          sourceDateKey: dateKey,
          deduplicationKey: dedupKey,
          version: 0,
        },
      ],
      opts
    );
    return created;
  }

  // If the source date changed meaningfully, update dueAt and reopen cleanly
  if (existing.sourceDateKey !== dateKey) {
    existing.title = title;
    existing.description = description;
    existing.dueAt = dueAt;
    existing.timezone = timezone;
    existing.sourceDateKey = dateKey;
    existing.status = "Pending";
    existing.completedAt = null;
    existing.dismissedAt = null;
    existing.autoDismissed = false;
    existing.snoozedUntil = null;
    existing.version = (existing.version || 0) + 1;
    await existing.save(opts);
    return existing;
  }

  // Application reopened after closure: restore auto-dismissed reminder (preserve manual dismissals!)
  if (existing.status === "Dismissed" && existing.autoDismissed) {
    existing.title = title;
    existing.description = description;
    existing.dueAt = dueAt;
    existing.timezone = timezone;
    existing.priority = application.status === "Interview" ? "High" : existing.priority;
    existing.status = "Pending";
    existing.dismissedAt = null;
    existing.autoDismissed = false;
    existing.version = (existing.version || 0) + 1;
    await existing.save(opts);
    return existing;
  }

  // User changed saved timezone preference: re-anchor pending non-snoozed follow-up cleanly
  if (
    existing.status === "Pending" &&
    !existing.snoozedUntil &&
    (existing.timezone !== timezone || existing.dueAt.getTime() !== dueAt.getTime())
  ) {
    existing.dueAt = dueAt;
    existing.timezone = timezone;
    existing.version = (existing.version || 0) + 1;
    await existing.save(opts);
    return existing;
  }

  // Source date unchanged: preserve user Completed/Dismissed/Snoozed intentionally
  return existing;
};

/**
 * Reconciles a single automatic interview reminder (24h prep or 1h reminder).
 */
const upsertInterviewAutoReminder = async ({
  interview,
  appSummary,
  kind,
  offsetMs,
  title,
  description,
  type,
  priority,
  now,
  session,
}) => {
  const opts = session ? { session } : {};
  const dedupKey = `${kind}:${interview._id}`;
  const isScheduled = interview.status === "Scheduled";
  const targetDueAt = new Date(new Date(interview.startAt).getTime() - offsetMs);
  const sourceDateKey = new Date(interview.startAt).toISOString();

  const existing = await Reminder.findOne({
    owner: interview.owner,
    deduplicationKey: dedupKey,
  }).session(session || null);

  // Dismiss obsolete pending reminder if interview is no longer Scheduled
  if (!isScheduled) {
    if (existing && existing.status === "Pending") {
      existing.status = "Dismissed";
      existing.dismissedAt = now;
      existing.autoDismissed = true;
      existing.snoozedUntil = null;
      existing.version = (existing.version || 0) + 1;
      await existing.save(opts);
    }
    return existing;
  }

  // Do not generate obsolete reminders for already-elapsed offsets
  if (targetDueAt.getTime() <= now.getTime()) {
    if (existing && existing.status === "Pending" && existing.sourceDateKey !== sourceDateKey) {
      existing.status = "Dismissed";
      existing.dismissedAt = now;
      existing.autoDismissed = true;
      existing.snoozedUntil = null;
      existing.version = (existing.version || 0) + 1;
      await existing.save(opts);
    }
    return existing;
  }

  if (!existing) {
    const [created] = await Reminder.create(
      [
        {
          owner: interview.owner,
          application: appSummary?._id || interview.application?._id || interview.application || null,
          interview: interview._id,
          title: title.slice(0, 140),
          description: description.slice(0, 2000),
          type,
          priority,
          dueAt: targetDueAt,
          timezone: interview.timezone || "UTC",
          status: "Pending",
          source: kind === "iv-prep" ? "interview_prep" : "interview_reminder",
          sourceDateKey,
          deduplicationKey: dedupKey,
          version: 0,
        },
      ],
      opts
    );
    return created;
  }

  // Interview rescheduled: update dueAt and reopen cleanly
  if (existing.sourceDateKey !== sourceDateKey) {
    existing.title = title.slice(0, 140);
    existing.description = description.slice(0, 2000);
    existing.dueAt = targetDueAt;
    existing.timezone = interview.timezone || existing.timezone || "UTC";
    existing.sourceDateKey = sourceDateKey;
    existing.status = "Pending";
    existing.completedAt = null;
    existing.dismissedAt = null;
    existing.autoDismissed = false;
    existing.snoozedUntil = null;
    existing.version = (existing.version || 0) + 1;
    await existing.save(opts);
  } else if (existing.status === "Dismissed" && existing.autoDismissed) {
    existing.dueAt = targetDueAt;
    existing.description = description.slice(0, 2000);
    existing.status = "Pending";
    existing.dismissedAt = null;
    existing.autoDismissed = false;
    existing.version = (existing.version || 0) + 1;
    await existing.save(opts);
  } else if (
    existing.status === "Pending" &&
    !existing.snoozedUntil &&
    existing.dueAt.getTime() !== targetDueAt.getTime()
  ) {
    // User updated interview lead-time preference: adjust pending non-snoozed auto-reminder
    existing.dueAt = targetDueAt;
    existing.description = description.slice(0, 2000);
    existing.version = (existing.version || 0) + 1;
    await existing.save(opts);
  }

  return existing;
};

const formatLeadLabel = (minutes) => {
  if (minutes >= 60 && minutes % 60 === 0) {
    const hrs = minutes / 60;
    return `${hrs} ${hrs === 1 ? "hour" : "hours"}`;
  }
  return `${minutes} minutes`;
};

/**
 * Idempotently reconciles default/custom lead-time prep & reminder items for an Interview.
 */
const syncInterviewReminders = async (
  interview,
  appSummary = null,
  session = null,
  now = new Date(),
  options = {}
) => {
  if (!interview || !interview._id || !interview.owner) return [];

  let prepLeadMin = options.prepLeadMinutes;
  let remLeadMin = options.reminderLeadMinutes;
  if (prepLeadMin === undefined || remLeadMin === undefined) {
    const { notificationPreferences } = await loadUserPrefs(interview.owner, session);
    if (prepLeadMin === undefined) prepLeadMin = notificationPreferences.interviewPrepLeadMinutes;
    if (remLeadMin === undefined) remLeadMin = notificationPreferences.interviewReminderLeadMinutes;
  }

  const label = appSummary?.company
    ? `${appSummary.company} — ${interview.title}`
    : interview.title;

  const prep = await upsertInterviewAutoReminder({
    interview,
    appSummary,
    kind: "iv-prep",
    offsetMs: prepLeadMin * MINUTE_MS,
    title: `Prepare for interview: ${label}`,
    description: `Round ${interview.roundNumber || 1} (${interview.interviewType || "Interview"}) starts in ${formatLeadLabel(prepLeadMin)}.`,
    type: "Interview Preparation",
    priority: "High",
    now,
    session,
  });

  const rem = await upsertInterviewAutoReminder({
    interview,
    appSummary,
    kind: "iv-rem",
    offsetMs: remLeadMin * MINUTE_MS,
    title: `Interview starting soon: ${label}`,
    description: `Round ${interview.roundNumber || 1} (${interview.interviewType || "Interview"}) starts in ${formatLeadLabel(remLeadMin)}.`,
    type: "Interview Reminder",
    priority: "High",
    now,
    session,
  });

  return [prep, rem].filter(Boolean);
};

const isNotificationCategoryEnabled = (source, np) => {
  if (source === "application_followup") return np.applicationFollowUps !== false;
  if (source === "interview_prep") return np.interviewPrep !== false;
  if (source === "interview_reminder") return np.interviewReminders !== false;
  return np.customReminders !== false;
};

/**
 * Idempotently generates persistent in-app Notification records for due Pending reminders
 * within the 90-day retention window, honoring user notification delivery preferences
 * (disabling a category never deletes reminder records), and prunes notifications >90d old.
 */
const reconcileDueNotificationsForUser = async (ownerId, now = new Date()) => {
  const cutoff = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
  const { notificationPreferences } = await loadUserPrefs(ownerId);

  const dueReminders = await Reminder.find({
    owner: ownerId,
    status: "Pending",
    $or: [
      { snoozedUntil: null, dueAt: { $gte: cutoff, $lte: now } },
      { snoozedUntil: { $gte: cutoff, $lte: now } },
    ],
  })
    .select("_id owner application interview title priority source dueAt snoozedUntil")
    .sort({ dueAt: 1 })
    .limit(50)
    .lean();

  let createdCount = 0;

  for (const rem of dueReminders) {
    if (!isNotificationCategoryEnabled(rem.source, notificationPreferences)) {
      continue;
    }

    const effective = getEffectiveDueAt(rem);
    const dedupKey = `rem-due:${rem._id}:${effective.toISOString()}`;
    const isOverdue = now.getTime() - effective.getTime() >= DAY_MS;

    try {
      const result = await Notification.updateOne(
        { owner: ownerId, deduplicationKey: dedupKey },
        {
          $setOnInsert: {
            owner: ownerId,
            reminder: rem._id,
            application: rem.application || null,
            interview: rem.interview || null,
            title: rem.title.slice(0, 160),
            message: isOverdue
              ? `Reminder is overdue (${rem.priority} priority).`
              : `Reminder is due (${rem.priority} priority).`,
            kind: isOverdue ? "reminder_overdue" : "reminder_due",
            deduplicationKey: dedupKey,
            read: false,
            readAt: null,
            occurredAt: effective,
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount > 0) createdCount += 1;
    } catch (err) {
      // Ignore concurrent duplicate-key race safely
      if (err?.code !== 11000) throw err;
    }
  }

  // Apply 90-day retention cleanup
  const pruned = await Notification.deleteMany({
    owner: ownerId,
    occurredAt: { $lt: cutoff },
  });

  return { createdCount, prunedCount: pruned.deletedCount || 0 };
};

module.exports = {
  CLOSED_APPLICATION_STATUSES,
  PRIORITY_WEIGHT,
  NOTIFICATION_RETENTION_DAYS,
  resolveDisplayTimeZone,
  getDayBoundsInTimeZone,
  getEffectiveDueAt,
  deriveReminderState,
  enrichReminder,
  computeSnoozeUntil,
  getFollowUpDueAtUtc,
  syncApplicationFollowUpReminder,
  syncInterviewReminders,
  reconcileDueNotificationsForUser,
};

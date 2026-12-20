/**
 * Pure native Intl timezone utilities (zero external dependencies).
 * Supports full IANA timezones (including half-hour offsets like Asia/Kolkata
 * and DST transitions like America/New_York).
 */

const isValidTimeZone = (timeZone) => {
  if (typeof timeZone !== "string" || !timeZone.trim()) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timeZone.trim() });
    return true;
  } catch {
    return false;
  }
};

/**
 * Extracts numeric wall-clock parts for a UTC Date inside the given IANA timezone.
 */
const getZonedParts = (date, timeZone) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") {
      parts[part.type] = Number.parseInt(part.value, 10);
    }
  }

  // Normalize midnight reported as 24 in some ICU implementations
  if (parts.hour === 24) parts.hour = 0;
  return parts;
};

/**
 * Returns timezone offset in minutes (local - UTC) at the given instant.
 */
const getTimeZoneOffsetMinutes = (date, timeZone) => {
  const p = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
};

/**
 * Checks whether wall-clock parts match expected date/time integers.
 */
const matchesParts = (date, timeZone, year, month, day, hour, minute) => {
  const p = getZonedParts(date, timeZone);
  return (
    p.year === year &&
    p.month === month &&
    p.day === day &&
    p.hour === hour &&
    p.minute === minute
  );
};

/**
 * Converts a local date ("YYYY-MM-DD") and time ("HH:mm") in an IANA timezone to a UTC Date.
 * Detects DST spring-forward nonexistent times and fall-back ambiguous times.
 */
const zonedDateTimeToUtc = ({
  dateStr,
  timeStr,
  timeZone,
  resolveAmbiguous = "earlier",
}) => {
  if (!isValidTimeZone(timeZone)) {
    return { valid: false, reason: "invalid_timezone", message: `Invalid IANA timezone: ${timeZone}` };
  }

  const dateMatch = typeof dateStr === "string" ? dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  const timeMatch = typeof timeStr === "string" ? timeStr.trim().match(/^(\d{2}):(\d{2})$/) : null;
  if (!dateMatch || !timeMatch) {
    return { valid: false, reason: "invalid_format", message: "Expected date YYYY-MM-DD and time HH:mm" };
  }

  const year = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const day = Number.parseInt(dateMatch[3], 10);
  const hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);

  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return { valid: false, reason: "invalid_date", message: "Invalid calendar date or time" };
  }

  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // Probe offsets spanning [-18h, +18h] around naive UTC (covers UTC-12..UTC+14 plus DST transitions)
  const probeHours = [-18, -12, -6, 0, 6, 12, 18];
  const offsetsToTest = probeHours.map((h) =>
    getTimeZoneOffsetMinutes(new Date(naiveUtcMs + h * 3600000), timeZone)
  );

  const uniqueOffsets = [...new Set(offsetsToTest)];
  const matches = [];

  for (const offsetMin of uniqueOffsets) {
    const candidate = new Date(naiveUtcMs - offsetMin * 60000);
    if (matchesParts(candidate, timeZone, year, month, day, hour, minute)) {
      if (!matches.some((d) => d.getTime() === candidate.getTime())) {
        matches.push(candidate);
      }
    }
  }

  if (matches.length === 0) {
    return {
      valid: false,
      reason: "nonexistent",
      message: `The time ${dateStr} ${timeStr} does not exist in ${timeZone} due to a daylight saving time transition.`,
    };
  }

  matches.sort((a, b) => a.getTime() - b.getTime());
  const isAmbiguous = matches.length > 1;
  const chosen = isAmbiguous && resolveAmbiguous === "later" ? matches[matches.length - 1] : matches[0];

  return {
    valid: true,
    date: chosen,
    isAmbiguous,
  };
};

module.exports = {
  isValidTimeZone,
  getZonedParts,
  getTimeZoneOffsetMinutes,
  zonedDateTimeToUtc,
};

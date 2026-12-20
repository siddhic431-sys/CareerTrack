/**
 * Reusable RFC 4180 CSV generation utility with spreadsheet formula injection defense,
 * UTF-8 / optional BOM encoding, safe filename sanitization, and incremental byte caps.
 */

const FORMULA_TRIGGER_CHARS = new Set(["=", "+", "-", "@", "|", "%"]);
// Strip leading whitespace, control chars, BOM, and zero-width chars before checking trigger chars
const LEADING_HIDDEN_OR_WS_REGEX = /^[\s\u0000-\u0020\u007f-\u009f\uFEFF\u200B-\u200F\u2028\u2029]+/;
const STARTS_WITH_CONTROL_REGEX = /^[\u0000-\u001F\u007F-\u009F]/;

/**
 * Neutralizes spreadsheet formula injection on untrusted string values.
 * Genuine finite numbers are preserved as numeric literals.
 * Prefixing with a single quote prevents spreadsheet engines from evaluating formulas.
 */
const sanitizeCsvCellValue = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }

  let str = String(value);
  if (str.length === 0) return "";

  const startsWithControl = STARTS_WITH_CONTROL_REGEX.test(str);
  const stripped = str.replace(LEADING_HIDDEN_OR_WS_REGEX, "");
  const firstMeaningful = stripped.charAt(0);

  if (startsWithControl || FORMULA_TRIGGER_CHARS.has(firstMeaningful)) {
    str = `'${str}`;
  }

  return str;
};

/**
 * Escapes a single cell according to RFC 4180 after applying formula-injection neutralization.
 */
const escapeCsvField = (value) => {
  const safe = sanitizeCsvCellValue(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

/**
 * Formats an array of cell values as an RFC 4180 row terminated by CRLF.
 */
const formatCsvRow = (values) => `${values.map(escapeCsvField).join(",")}\r\n`;

/**
 * Builds a UTF-8 CSV Buffer from headers + row arrays with incremental byte-limit enforcement.
 * Throws a 413 error if maxBytes is exceeded (never silently truncates).
 */
const buildCsvBuffer = ({ headers, rows, includeBom = true, maxBytes = 10 * 1024 * 1024 }) => {
  const chunks = [];
  let totalBytes = 0;

  if (includeBom) {
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    chunks.push(bom);
    totalBytes += bom.length;
  }

  const pushLine = (line) => {
    const buf = Buffer.from(line, "utf8");
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err = new Error(
        `Export exceeds maximum size limit (${Math.round(maxBytes / (1024 * 1024))} MB). Narrow your filters or deselect optional text columns.`
      );
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  };

  pushLine(formatCsvRow(headers));
  for (const row of rows) {
    pushLine(formatCsvRow(row));
  }

  return Buffer.concat(chunks, totalBytes);
};

/**
 * Sanitizes a download filename to prevent HTTP header injection and path traversal.
 */
const sanitizeExportFilename = (baseName, extension = "csv") => {
  const safeExt = String(extension || "csv")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "csv";
  const cleaned = String(baseName || "careertrack-export")
    .replace(/\.\.+/g, "-")
    .replace(/[/\\:*?"<>|\r\n\u0000-\u001F\u007F-\u009F]/g, "-")
    .replace(/[^\x20-\x7E]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const stem = cleaned || "careertrack-export";
  return `${stem}.${safeExt}`;
};

/**
 * Builds safe RFC 5987 Content-Disposition attachment header.
 */
const buildContentDisposition = (filename) => {
  const safe = sanitizeExportFilename(
    filename.replace(/\.[^.]+$/, ""),
    filename.includes(".") ? filename.split(".").pop() : "csv"
  );
  return `attachment; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(safe)}`;
};

/**
 * Formats a Date value for export using either unambiguous ISO 8601 UTC or user's saved timezone/preferences.
 */
const formatExportDate = (
  value,
  { timestampFormat = "iso", timeZone = "UTC", dateOnly = false } = {}
) => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  if (timestampFormat === "iso") {
    return dateOnly ? date.toISOString().slice(0, 10) : date.toISOString();
  }

  try {
    if (dateOnly) {
      return new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone,
      }).format(date);
    }
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return dateOnly ? date.toISOString().slice(0, 10) : date.toISOString();
  }
};

module.exports = {
  sanitizeCsvCellValue,
  escapeCsvField,
  formatCsvRow,
  buildCsvBuffer,
  sanitizeExportFilename,
  buildContentDisposition,
  formatExportDate,
};

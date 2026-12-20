/**
 * Canonical server-side allowlists for all CareerTrack export datasets and columns.
 * Clients can only select keys declared here; arbitrary DB projections are never permitted.
 */

const EXPORT_FORMAT_VERSION = "1.0.0";
const MAX_EXPORT_ROWS = 5000;
const MAX_EXPORT_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_CONCURRENT_EXPORTS = 3;

const EXPORT_DATASETS = Object.freeze({
  applications: {
    label: "Job Applications",
    filenamePrefix: "careertrack-applications",
    columns: Object.freeze([
      { key: "company", label: "Company", defaultSelected: true, sensitive: false },
      { key: "role", label: "Job Title", defaultSelected: true, sensitive: false },
      { key: "status", label: "Application Status", defaultSelected: true, sensitive: false },
      { key: "workMode", label: "Work Mode", defaultSelected: true, sensitive: false },
      { key: "location", label: "Location", defaultSelected: true, sensitive: false },
      { key: "appliedDate", label: "Applied Date", defaultSelected: true, sensitive: false },
      { key: "nextFollowUpDate", label: "Next Follow-up Date", defaultSelected: true, sensitive: false },
      { key: "jobUrl", label: "Job Posting URL", defaultSelected: true, sensitive: false },
      { key: "resumeTitle", label: "Resume Title", defaultSelected: true, sensitive: false },
      { key: "resumeVersion", label: "Resume Version", defaultSelected: true, sensitive: false },
      { key: "createdAt", label: "Created Date", defaultSelected: true, sensitive: false },
      { key: "updatedAt", label: "Updated Date", defaultSelected: true, sensitive: false },
      { key: "salary", label: "Salary / Compensation", defaultSelected: false, sensitive: false },
      { key: "contactName", label: "Contact Name", defaultSelected: false, sensitive: true },
      { key: "contactEmail", label: "Contact Email", defaultSelected: false, sensitive: true },
      { key: "notes", label: "Private Notes", defaultSelected: false, sensitive: true },
      { key: "jobDescription", label: "Job Description", defaultSelected: false, sensitive: true },
    ]),
  },
  interviews: {
    label: "Interviews",
    filenamePrefix: "careertrack-interviews",
    columns: Object.freeze([
      { key: "company", label: "Company", defaultSelected: true, sensitive: false },
      { key: "role", label: "Job Title", defaultSelected: true, sensitive: false },
      { key: "title", label: "Interview Title", defaultSelected: true, sensitive: false },
      { key: "roundNumber", label: "Round Number", defaultSelected: true, sensitive: false },
      { key: "interviewType", label: "Interview Type", defaultSelected: true, sensitive: false },
      { key: "startAt", label: "Start Date / Time", defaultSelected: true, sensitive: false },
      { key: "endAt", label: "End Date / Time", defaultSelected: true, sensitive: false },
      { key: "timezone", label: "Timezone", defaultSelected: true, sensitive: false },
      { key: "meetingMode", label: "Meeting Mode", defaultSelected: true, sensitive: false },
      { key: "status", label: "Interview Status", defaultSelected: true, sensitive: false },
      { key: "outcome", label: "Outcome", defaultSelected: true, sensitive: false },
      { key: "meetingUrl", label: "Meeting URL", defaultSelected: false, sensitive: true },
      { key: "interviewerName", label: "Interviewer Name", defaultSelected: false, sensitive: true },
      { key: "location", label: "Location", defaultSelected: false, sensitive: true },
      { key: "preparationNotes", label: "Preparation Notes", defaultSelected: false, sensitive: true },
      { key: "notes", label: "Private Notes", defaultSelected: false, sensitive: true },
    ]),
  },
  reminders: {
    label: "Reminders & Follow-ups",
    filenamePrefix: "careertrack-reminders",
    columns: Object.freeze([
      { key: "title", label: "Reminder Title", defaultSelected: true, sensitive: false },
      { key: "type", label: "Reminder Type", defaultSelected: true, sensitive: false },
      { key: "linkedEntity", label: "Associated Application / Interview", defaultSelected: true, sensitive: false },
      { key: "priority", label: "Priority", defaultSelected: true, sensitive: false },
      { key: "dueAt", label: "Due Date / Time", defaultSelected: true, sensitive: false },
      { key: "effectiveDueAt", label: "Effective Due Date (After Snooze)", defaultSelected: true, sensitive: false },
      { key: "derivedStatus", label: "Status", defaultSelected: true, sensitive: false },
      { key: "completedAt", label: "Completed Date", defaultSelected: true, sensitive: false },
      { key: "timezone", label: "Timezone", defaultSelected: false, sensitive: false },
      { key: "source", label: "Source", defaultSelected: false, sensitive: false },
      { key: "description", label: "Description / Private Notes", defaultSelected: false, sensitive: true },
    ]),
  },
  resumes: {
    label: "Resume Metadata",
    filenamePrefix: "careertrack-resumes-metadata",
    columns: Object.freeze([
      { key: "title", label: "Resume Title", defaultSelected: true, sensitive: false },
      { key: "versionLabel", label: "Version", defaultSelected: true, sensitive: false },
      { key: "targetRole", label: "Target Role", defaultSelected: true, sensitive: false },
      { key: "fileType", label: "File Type", defaultSelected: true, sensitive: false },
      { key: "fileSizeBytes", label: "File Size (Bytes)", defaultSelected: true, sensitive: false },
      { key: "uploadedAt", label: "Upload Date", defaultSelected: true, sensitive: false },
      { key: "extractionStatus", label: "Extraction Status", defaultSelected: true, sensitive: false },
      { key: "isDefault", label: "Default Resume", defaultSelected: true, sensitive: false },
      { key: "linkedCount", label: "Linked Application Count", defaultSelected: true, sensitive: false },
      { key: "linkedOutcomes", label: "Current Linked Outcomes", defaultSelected: true, sensitive: false },
    ]),
  },
  analyses: {
    label: "Resume Match Analyses",
    filenamePrefix: "careertrack-resume-analyses",
    columns: Object.freeze([
      { key: "jobTitle", label: "Job Title", defaultSelected: true, sensitive: false },
      { key: "company", label: "Company", defaultSelected: true, sensitive: false },
      { key: "resumeTitle", label: "Resume Title", defaultSelected: true, sensitive: false },
      { key: "resumeVersion", label: "Resume Version", defaultSelected: true, sensitive: false },
      { key: "overallScore", label: "Estimated Alignment Score (0-100)", defaultSelected: true, sensitive: false },
      { key: "componentScores", label: "Component Scores", defaultSelected: true, sensitive: false },
      { key: "matchedSkills", label: "Matched Skills", defaultSelected: true, sensitive: false },
      { key: "missingSkills", label: "Skills Not Found", defaultSelected: true, sensitive: false },
      { key: "unassessedRequirements", label: "Unassessed Components", defaultSelected: true, sensitive: false },
      { key: "createdAt", label: "Analysis Date", defaultSelected: true, sensitive: false },
      { key: "engineVersion", label: "Engine Version", defaultSelected: true, sensitive: false },
      { key: "scoringVersion", label: "Scoring Version", defaultSelected: true, sensitive: false },
      { key: "recommendations", label: "Recommendations", defaultSelected: false, sensitive: true },
      { key: "jobDescription", label: "Job Description", defaultSelected: false, sensitive: true },
    ]),
  },
  analytics: {
    label: "Analytics Summary Report",
    filenamePrefix: "careertrack-analytics-report",
    columns: Object.freeze([
      { key: "section", label: "Section", defaultSelected: true, sensitive: false },
      { key: "metric", label: "Metric", defaultSelected: true, sensitive: false },
      { key: "label", label: "Label / Date", defaultSelected: true, sensitive: false },
      { key: "value", label: "Value", defaultSelected: true, sensitive: false },
      { key: "unit", label: "Unit", defaultSelected: true, sensitive: false },
      { key: "dateScope", label: "Date Scope", defaultSelected: true, sensitive: false },
      { key: "notes", label: "Definition / Notes", defaultSelected: true, sensitive: false },
    ]),
  },
});

/**
 * Resolves and validates requested columns strictly against the dataset allowlist.
 * Sensitive columns are excluded unless explicitly requested AND includeSensitive === true.
 */
const resolveSelectedColumns = (datasetKey, requestedKeys, includeSensitive = false) => {
  const dataset = EXPORT_DATASETS[datasetKey];
  if (!dataset) {
    const err = new Error(`Unsupported export dataset: ${datasetKey}`);
    err.statusCode = 400;
    throw err;
  }

  const allowedByKey = new Map(dataset.columns.map((c) => [c.key, c]));

  let candidates;
  if (!requestedKeys || (Array.isArray(requestedKeys) && requestedKeys.length === 0)) {
    candidates = dataset.columns.filter((c) => c.defaultSelected);
  } else if (Array.isArray(requestedKeys)) {
    candidates = [];
    for (const rawKey of requestedKeys) {
      const key = typeof rawKey === "string" ? rawKey.trim() : "";
      const col = allowedByKey.get(key);
      if (!col) {
        const err = new Error(`Invalid or unsupported column "${key}" for ${dataset.label}`);
        err.statusCode = 400;
        throw err;
      }
      if (col.sensitive && !includeSensitive) {
        // Explicit consent required for sensitive columns
        continue;
      }
      if (!candidates.some((existing) => existing.key === col.key)) {
        candidates.push(col);
      }
    }
  } else {
    const err = new Error("columns must be an array of valid column keys");
    err.statusCode = 400;
    throw err;
  }

  if (candidates.length === 0) {
    const err = new Error("Select at least one export column.");
    err.statusCode = 400;
    throw err;
  }

  return candidates;
};

const getExportCatalog = () =>
  Object.fromEntries(
    Object.entries(EXPORT_DATASETS).map(([key, def]) => [
      key,
      {
        key,
        label: def.label,
        columns: def.columns,
      },
    ])
  );

module.exports = {
  EXPORT_FORMAT_VERSION,
  MAX_EXPORT_ROWS,
  MAX_EXPORT_BYTES,
  MAX_CONCURRENT_EXPORTS,
  EXPORT_DATASETS,
  resolveSelectedColumns,
  getExportCatalog,
};

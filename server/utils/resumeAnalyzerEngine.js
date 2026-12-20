const crypto = require("node:crypto");
const {
  SKILL_DICTIONARY_VERSION,
  SKILL_ENTRIES,
  STOP_WORDS,
} = require("./skillDictionary");

const ENGINE_VERSION = `rule-based-${SKILL_DICTIONARY_VERSION}`;
const SCORING_VERSION = "weighted-v1";

const MAX_JOB_DESCRIPTION_CHARS = 20000;
const MAX_RESUME_TEXT_CHARS = 100000;
const MAX_EVIDENCE_CHARS = 140;
const MAX_KEYWORDS = 30;

const BASE_WEIGHTS = Object.freeze({
  requiredSkills: 40,
  preferredSkills: 15,
  keywordCoverage: 20,
  experienceAlignment: 15,
  educationAndCerts: 10,
});

const REQUIRED_HEADING_RX = /^(?:required(?:\s+qualifications|\s+skills|\s+experience)?|minimum(?:\s+qualifications|\s+requirements)?|must[- ]haves?|what\s+you(?:'|’)ll\s+need|basic\s+qualifications|core\s+requirements)\s*:?$/i;
const PREFERRED_HEADING_RX = /^(?:preferred(?:\s+qualifications|\s+skills)?|nice[- ]to[- ]haves?|bonus(?:\s+skills|\s+points)?|desired(?:\s+qualifications|\s+skills)?|good\s+to\s+have)\s*:?$/i;
const RESPONSIBILITY_HEADING_RX = /^(?:responsibilities|what\s+you(?:'|’)ll\s+do|day[- ]to[- ]day|key\s+duties)\s*:?$/i;

const ACTION_VERBS = [
  "built", "designed", "implemented", "developed", "led", "launched", "reduced",
  "improved", "optimized", "architected", "delivered", "automated", "migrated",
  "created", "scaled", "shipped", "maintained", "engineered", "mentored", "increased",
];

const EDUCATION_PATTERNS = [
  { label: "Bachelor's degree", rx: /\b(?:bachelor(?:'s)?|b\.?s\.?|b\.?tech|b\.?e\.?|b\.?a\.?)\b/i },
  { label: "Master's degree", rx: /\b(?:master(?:'s)?|m\.?s\.?|m\.?tech|m\.?e\.?|mba)\b/i },
  { label: "PhD / Doctorate", rx: /\b(?:ph\.?d\.?|doctorate)\b/i },
  { label: "Computer Science / Engineering degree", rx: /\bcomputer\s+science|software\s+engineering\b/i },
];

const CERT_PATTERNS = [
  { label: "AWS Certification", rx: /\baws\s+certified\b/i },
  { label: "Kubernetes (CKA/CKAD)", rx: /\b(?:cka|ckad|cks)\b/i },
  { label: "PMP", rx: /\bpmp\b/i },
  { label: "CISSP / Security+", rx: /\b(?:cissp|security\+)\b/i },
];

const normalizeText = (raw) =>
  String(raw || "")
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const truncateSnippet = (line) => {
  const clean = String(line || "").replace(/\s+/g, " ").trim();
  return clean.length <= MAX_EVIDENCE_CHARS ? clean : `${clean.slice(0, MAX_EVIDENCE_CHARS - 1)}…`;
};

const extractSkillsFromText = (text) => {
  const found = [];
  for (const entry of SKILL_ENTRIES) {
    if (entry.pattern.test(text)) {
      found.push({ name: entry.name, category: entry.category });
    }
  }
  return found;
};

/**
 * Splits a job description into explicit Required, Preferred, and Unspecified segments
 * using heading cues and inline must-have / nice-to-have phrases.
 */
const classifyJobSections = (jdText) => {
  const lines = jdText.split("\n");
  const requiredLines = [];
  const preferredLines = [];
  const unspecifiedLines = [];
  let bucket = "unspecified";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (REQUIRED_HEADING_RX.test(line)) {
      bucket = "required";
      continue;
    }
    if (PREFERRED_HEADING_RX.test(line)) {
      bucket = "preferred";
      continue;
    }
    if (RESPONSIBILITY_HEADING_RX.test(line)) {
      bucket = "unspecified";
      continue;
    }

    if (/\b(?:nice\s+to\s+have|preferred|bonus|a\s+plus)\b/i.test(line)) {
      preferredLines.push(line);
    } else if (/\b(?:must\s+have|required|mandatory|minimum)\b/i.test(line)) {
      requiredLines.push(line);
    } else if (bucket === "required") {
      requiredLines.push(line);
    } else if (bucket === "preferred") {
      preferredLines.push(line);
    } else {
      unspecifiedLines.push(line);
    }
  }

  return { requiredLines, preferredLines, unspecifiedLines };
};

const findEvidenceSnippet = (lines, pattern) => {
  for (const line of lines) {
    if (pattern.test(line)) return truncateSnippet(line);
  }
  return "";
};

const tokenizeKeywords = (text) => {
  const tokens = String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));
  return tokens;
};

/**
 * Extracts explicit total-years requirement conservatively (never guesses from ambiguous date ranges).
 */
const extractExplicitYears = (text) => {
  const matches = [];
  const rx = /\b(\d{1,2})\s*\+?\s*(?:to\s*\d{1,2}\s*)?years?\s+(?:of\s+)?(?:experience|exp\b)/gi;
  let m;
  while ((m = rx.exec(text)) !== null) {
    const val = Number.parseInt(m[1], 10);
    if (val >= 1 && val <= 30) matches.push(val);
  }
  return matches.length > 0 ? Math.max(...matches) : null;
};

const extractEducationAndCerts = (text) => {
  const items = [];
  for (const p of EDUCATION_PATTERNS) {
    if (p.rx.test(text)) items.push(p.label);
  }
  for (const c of CERT_PATTERNS) {
    if (c.rx.test(text)) items.push(c.label);
  }
  return [...new Set(items)];
};

const computeInputHash = ({ resumeFileHash, jobDescription, jobTitle = "", company = "" }) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        resumeFileHash: String(resumeFileHash || ""),
        jobDescription: normalizeText(jobDescription),
        jobTitle: normalizeText(jobTitle),
        company: normalizeText(company),
        engineVersion: ENGINE_VERSION,
        scoringVersion: SCORING_VERSION,
      })
    )
    .digest("hex");

/**
 * Advisory plain-text resume quality checks (never factored into match score,
 * never leaks detected email/phone values, never penalizes students/career changers).
 */
const buildQualityChecks = (resumeText) => {
  const lower = resumeText.toLowerCase();
  const hasEmail = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(resumeText);
  const hasPhone = /(?:\+?\d[\d\s().-]{7,}\d)/.test(resumeText);
  const wordCount = resumeText ? resumeText.split(/\s+/).filter(Boolean).length : 0;

  const verbsFound = ACTION_VERBS.filter((v) => new RegExp(`\\b${v}\\b`, "i").test(lower));
  const hasQuantified = /\b\d+(?:\.\d+)?%|\$\s?\d|\b\d+\+?\s*(?:users|customers|ms|seconds|hrs|hours|projects|engineers|requests|x)\b/i.test(
    resumeText
  );

  // Detect repeated 3-word phrases (3+ times) conservatively
  const words = lower.split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  const trigramCounts = new Map();
  for (let i = 0; i <= words.length - 3; i++) {
    const tri = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
    trigramCounts.set(tri, (trigramCounts.get(tri) || 0) + 1);
  }
  const repeatedPhrases = Array.from(trigramCounts.entries())
    .filter(([, count]) => count >= 3)
    .slice(0, 5)
    .map(([phrase]) => phrase);

  return [
    {
      id: "contact_info",
      label: "Contact cues detected",
      status: hasEmail || hasPhone ? "present" : "note",
      detail:
        hasEmail || hasPhone
          ? "Contact information appears present (actual email/phone values are not stored in this check)."
          : "No obvious email or phone pattern detected in extracted text.",
    },
    {
      id: "skills_section",
      label: "Skills section",
      status: /\b(?:technical\s+)?skills\b/i.test(resumeText) ? "present" : "note",
      detail: /\b(?:technical\s+)?skills\b/i.test(resumeText)
        ? "Skills heading detected."
        : "Optional: adding a clear Skills heading can make key tools easier to spot.",
    },
    {
      id: "experience_section",
      label: "Experience section",
      status: /\b(?:work\s+|professional\s+)?experience\b/i.test(resumeText) ? "present" : "note",
      detail: /\b(?:work\s+|professional\s+)?experience\b/i.test(resumeText)
        ? "Experience heading detected."
        : "Optional for students/career changers; project work can also demonstrate ability.",
    },
    {
      id: "education_section",
      label: "Education section",
      status: /\beducation\b/i.test(resumeText) ? "present" : "note",
      detail: /\beducation\b/i.test(resumeText)
        ? "Education heading detected."
        : "No Education heading detected (optional depending on role).",
    },
    {
      id: "projects_section",
      label: "Projects section",
      status: /\bprojects?\b/i.test(resumeText) ? "present" : "note",
      detail: /\bprojects?\b/i.test(resumeText)
        ? "Projects heading detected."
        : "Optional: a Projects section can highlight applied technical work.",
    },
    {
      id: "action_language",
      label: "Achievement-oriented language",
      status: verbsFound.length >= 3 ? "present" : "note",
      detail:
        verbsFound.length >= 3
          ? `Found ${verbsFound.length} distinct action verbs in extracted text.`
          : "Consider using clear action verbs (e.g., built, improved, automated) where accurate.",
    },
    {
      id: "quantified_impact",
      label: "Quantified achievements",
      status: hasQuantified ? "present" : "note",
      detail: hasQuantified
        ? "Numeric or metric-based outcome cues detected."
        : "Consider adding genuine measurable outcomes (e.g., latency, scale, percentage) where available.",
    },
    {
      id: "text_length",
      label: "Extracted text volume",
      status: wordCount < 80 ? "note" : "present",
      detail:
        wordCount < 80
          ? `Extracted text appears unusually short (${wordCount} words). Check if the document is scanned or heavily graphical.`
          : `${wordCount} words extracted for plain-text analysis.`,
    },
    ...(repeatedPhrases.length > 0
      ? [
          {
            id: "repeated_phrases",
            label: "Repeated phrases",
            status: "note",
            detail: `Repeated wording noticed (${repeatedPhrases.join(", ")}). Varying descriptions can improve readability.`,
          },
        ]
      : []),
  ];
};

/**
 * Deterministic, rule-based resume-to-job alignment analyzer.
 * Zero external API calls, zero ML models, 100% reproducible.
 */
const runRuleBasedAnalysis = ({
  resumeText: rawResume,
  jobDescription: rawJd,
  jobTitle = "",
  company = "",
}) => {
  const resumeText = normalizeText(rawResume).slice(0, MAX_RESUME_TEXT_CHARS);
  const jobDescription = normalizeText(rawJd).slice(0, MAX_JOB_DESCRIPTION_CHARS);

  const limitations = [
    "Built-in engine uses deterministic dictionary & rule-based matching (not generative AI).",
    "Results are estimated alignment indicators — NOT an official ATS score, hiring probability, or interview guarantee.",
    "A skill marked 'Not found' means it was not detected in extracted text; it does not prove you lack that skill.",
    "Visual formatting, columns, fonts, and scanned images cannot be evaluated from plain text.",
  ];

  if (jobDescription.length < 30 || resumeText.length < 20) {
    return {
      engineVersion: ENGINE_VERSION,
      scoringVersion: SCORING_VERSION,
      status: "insufficient_evidence",
      overallScore: null,
      componentScores: [],
      matchedSkills: [],
      missingSkills: [],
      unassessedRequirements: [],
      keywordCoverage: { matched: [], missing: [], ratio: null },
      qualityChecks: buildQualityChecks(resumeText),
      recommendations: [
        {
          priority: "high",
          title: "Provide more complete job description text",
          evidence: "Fewer than 30 characters were available in the job description (or 20 in extracted resume text).",
          suggestion: "Paste the full role requirements and ensure the selected resume has Ready extracted text.",
        },
      ],
      limitations,
    };
  }

  const { requiredLines, preferredLines, unspecifiedLines } = classifyJobSections(jobDescription);
  const requiredText = requiredLines.join("\n");
  const preferredText = preferredLines.join("\n");
  const unspecifiedText = unspecifiedLines.join("\n");

  const resumeSkillMap = new Map(extractSkillsFromText(resumeText).map((s) => [s.name, s]));

  // Categorize JD skills cleanly without duplicates
  const seenSkills = new Set();
  const reqSkills = [];
  const prefSkills = [];

  for (const s of extractSkillsFromText(requiredText)) {
    if (!seenSkills.has(s.name)) {
      seenSkills.add(s.name);
      const entry = SKILL_ENTRIES.find((e) => e.name === s.name);
      reqSkills.push({ ...s, importance: "required", evidence: findEvidenceSnippet(requiredLines, entry.pattern) });
    }
  }
  for (const s of extractSkillsFromText(preferredText)) {
    if (!seenSkills.has(s.name)) {
      seenSkills.add(s.name);
      const entry = SKILL_ENTRIES.find((e) => e.name === s.name);
      prefSkills.push({ ...s, importance: "preferred", evidence: findEvidenceSnippet(preferredLines, entry.pattern) });
    }
  }
  // If JD had no explicit Required heading, treat unspecified skills conservatively as required cues
  const unspecSkills = [];
  for (const s of extractSkillsFromText(unspecifiedText)) {
    if (!seenSkills.has(s.name)) {
      seenSkills.add(s.name);
      const entry = SKILL_ENTRIES.find((e) => e.name === s.name);
      unspecSkills.push({
        ...s,
        importance: reqSkills.length === 0 ? "unspecified" : "preferred",
        evidence: findEvidenceSnippet(unspecifiedLines, entry.pattern),
      });
    }
  }

  const effectiveRequired = reqSkills.length > 0 ? reqSkills : unspecSkills;
  const effectivePreferred = reqSkills.length > 0 ? [...prefSkills, ...unspecSkills] : prefSkills;

  const matchedSkills = [];
  const missingSkills = [];

  for (const s of effectiveRequired) {
    if (resumeSkillMap.has(s.name)) matchedSkills.push({ ...s, status: "matched" });
    else missingSkills.push({ ...s, status: "not_found" });
  }
  for (const s of effectivePreferred) {
    if (resumeSkillMap.has(s.name)) matchedSkills.push({ ...s, status: "matched" });
    else missingSkills.push({ ...s, status: "not_found" });
  }

  // Unique top JD keyword coverage (deduplicated: keyword stuffing yields ZERO bonus!)
  const jdFreq = new Map();
  for (const token of tokenizeKeywords(jobDescription)) {
    jdFreq.set(token, (jdFreq.get(token) || 0) + 1);
  }
  const topJdKeywords = Array.from(jdFreq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_KEYWORDS)
    .map(([k]) => k);
  const resumeTokenSet = new Set(tokenizeKeywords(resumeText));

  const kwMatched = topJdKeywords.filter((k) => resumeTokenSet.has(k));
  const kwMissing = topJdKeywords.filter((k) => !resumeTokenSet.has(k));

  // Conservative experience & education alignment
  const jdYears = extractExplicitYears(jobDescription);
  const resumeYears = extractExplicitYears(resumeText);
  const jdEdu = extractEducationAndCerts(jobDescription);
  const resumeEdu = new Set(extractEducationAndCerts(resumeText));

  const unassessedRequirements = [];
  const rawComponents = [];

  if (effectiveRequired.length > 0) {
    const m = effectiveRequired.filter((s) => resumeSkillMap.has(s.name)).length;
    rawComponents.push({
      key: "requiredSkills",
      label: reqSkills.length > 0 ? "Required Skill Coverage" : "Core Skill Coverage (Unspecified Section)",
      baseWeight: BASE_WEIGHTS.requiredSkills,
      score: Math.round((m / effectiveRequired.length) * 100),
      assessed: true,
      detail: `${m} of ${effectiveRequired.length} identified skills matched in extracted text.`,
    });
  } else {
    rawComponents.push({
      key: "requiredSkills",
      label: "Required Skill Coverage",
      baseWeight: BASE_WEIGHTS.requiredSkills,
      score: null,
      assessed: false,
      detail: "No dictionary-recognized required skills found in job description.",
    });
  }

  if (effectivePreferred.length > 0) {
    const m = effectivePreferred.filter((s) => resumeSkillMap.has(s.name)).length;
    rawComponents.push({
      key: "preferredSkills",
      label: "Preferred Skill Coverage",
      baseWeight: BASE_WEIGHTS.preferredSkills,
      score: Math.round((m / effectivePreferred.length) * 100),
      assessed: true,
      detail: `${m} of ${effectivePreferred.length} preferred skills matched in extracted text.`,
    });
  } else {
    rawComponents.push({
      key: "preferredSkills",
      label: "Preferred Skill Coverage",
      baseWeight: BASE_WEIGHTS.preferredSkills,
      score: null,
      assessed: false,
      detail: "No separate preferred skills section detected (weight redistributed).",
    });
  }

  if (topJdKeywords.length > 0) {
    rawComponents.push({
      key: "keywordCoverage",
      label: "Relevant Keyword Coverage",
      baseWeight: BASE_WEIGHTS.keywordCoverage,
      score: Math.round((kwMatched.length / topJdKeywords.length) * 100),
      assessed: true,
      detail: `${kwMatched.length} of ${topJdKeywords.length} unique job description terms present (frequency ignored).`,
    });
  }

  if (jdYears !== null && resumeYears !== null) {
    const expScore = resumeYears >= jdYears ? 100 : Math.max(0, Math.round((resumeYears / jdYears) * 100));
    rawComponents.push({
      key: "experienceAlignment",
      label: "Experience Evidence Alignment",
      baseWeight: BASE_WEIGHTS.experienceAlignment,
      score: expScore,
      assessed: true,
      detail: `Explicit total experience cue: ~${resumeYears} yr(s) vs. ~${jdYears}+ yr(s) requested.`,
    });
  } else {
    rawComponents.push({
      key: "experienceAlignment",
      label: "Experience Evidence Alignment",
      baseWeight: BASE_WEIGHTS.experienceAlignment,
      score: null,
      assessed: false,
      detail:
        jdYears !== null
          ? `Job mentions ${jdYears}+ years, but resume did not state explicit total years (not inferred from dates).`
          : "No explicit years-of-experience requirement detected (weight redistributed).",
    });
    if (jdYears !== null) {
      unassessedRequirements.push(`${jdYears}+ years of experience (not inferred from ambiguous date ranges)`);
    }
  }

  if (jdEdu.length > 0) {
    const matchedEdu = jdEdu.filter((item) => resumeEdu.has(item));
    rawComponents.push({
      key: "educationAndCerts",
      label: "Education & Certification Evidence",
      baseWeight: BASE_WEIGHTS.educationAndCerts,
      score: Math.round((matchedEdu.length / jdEdu.length) * 100),
      assessed: true,
      detail: `${matchedEdu.length} of ${jdEdu.length} education/certification cues detected.`,
    });
  } else {
    rawComponents.push({
      key: "educationAndCerts",
      label: "Education & Certification Evidence",
      baseWeight: BASE_WEIGHTS.educationAndCerts,
      score: null,
      assessed: false,
      detail: "No explicit education or certification requirements detected (weight redistributed).",
    });
  }

  const assessable = rawComponents.filter((c) => c.assessed && c.score !== null);
  const totalAssessableWeight = assessable.reduce((sum, c) => sum + c.baseWeight, 0);

  let overallScore = null;
  const componentScores = rawComponents.map((c) => {
    const effectiveWeight =
      c.assessed && totalAssessableWeight > 0
        ? Math.round((c.baseWeight / totalAssessableWeight) * 1000) / 10
        : 0;
    return { ...c, effectiveWeight };
  });

  if (totalAssessableWeight > 0) {
    const weightedSum = assessable.reduce(
      (sum, c) => sum + c.score * (c.baseWeight / totalAssessableWeight),
      0
    );
    overallScore = Math.max(0, Math.min(100, Math.round(weightedSum)));
  }

  // Evidence-grounded, honest recommendations (no keyword stuffing, no fabrication)
  const recommendations = [];
  const missingReq = missingSkills.filter((s) => s.importance === "required" || s.importance === "unspecified");
  const missingPref = missingSkills.filter((s) => s.importance === "preferred");

  if (missingReq.length > 0) {
    const names = missingReq.slice(0, 5).map((s) => s.name).join(", ");
    recommendations.push({
      priority: "high",
      title: `Address required skills not detected: ${names}`,
      evidence: missingReq[0].evidence || "Identified inside the job description requirements.",
      suggestion: "Add these skills only if you genuinely possess them — or consider highlighting related projects / addressing gaps honestly in a cover letter.",
    });
  }

  if (missingPref.length > 0) {
    const names = missingPref.slice(0, 4).map((s) => s.name).join(", ");
    recommendations.push({
      priority: "medium",
      title: `Optional preferred skills to review: ${names}`,
      evidence: missingPref[0].evidence || "Listed as preferred or nice-to-have.",
      suggestion: "If you have used any of these tools in projects or coursework, mention them clearly in context.",
    });
  }

  const matchedReq = matchedSkills.filter((s) => s.importance === "required");
  if (matchedReq.length > 0) {
    recommendations.push({
      priority: "low",
      title: `Reinforce matched core skills: ${matchedReq.slice(0, 4).map((s) => s.name).join(", ")}`,
      evidence: "Detected in both your resume text and the role requirements.",
      suggestion: "Make sure these skills appear in concrete experience or project bullets with measurable impact where accurate.",
    });
  }

  if (jdYears !== null && resumeYears === null) {
    recommendations.push({
      priority: "medium",
      title: "Clarify total relevant experience",
      evidence: `Job description mentions ${jdYears}+ years of experience.`,
      suggestion: "Your resume did not include an explicit summary stating total years (we intentionally avoid guessing from dates). Add a brief factual summary if helpful.",
    });
  }

  const qualityChecks = buildQualityChecks(resumeText);
  const shortNote = qualityChecks.find((q) => q.id === "text_length" && q.status === "note");
  if (shortNote) {
    recommendations.push({
      priority: "medium",
      title: "Verify extracted resume completeness",
      evidence: shortNote.detail,
      suggestion: "Ensure the uploaded file contains selectable text rather than scanned images.",
    });
  }

  return {
    engineVersion: ENGINE_VERSION,
    scoringVersion: SCORING_VERSION,
    status: overallScore === null ? "insufficient_evidence" : "completed",
    overallScore,
    componentScores,
    matchedSkills: matchedSkills.slice(0, 60),
    missingSkills: missingSkills.slice(0, 60),
    unassessedRequirements: unassessedRequirements.slice(0, 20),
    keywordCoverage: {
      matched: kwMatched,
      missing: kwMissing,
      ratio: topJdKeywords.length > 0 ? Math.round((kwMatched.length / topJdKeywords.length) * 100) : null,
    },
    qualityChecks,
    recommendations: recommendations.slice(0, 10),
    limitations,
  };
};

// Pluggable provider interface (default local deterministic engine; future LLM providers can implement this contract)
const defaultAnalysisProvider = {
  id: "local-rule-based",
  version: ENGINE_VERSION,
  analyze: runRuleBasedAnalysis,
};

module.exports = {
  ENGINE_VERSION,
  SCORING_VERSION,
  MAX_JOB_DESCRIPTION_CHARS,
  MAX_RESUME_TEXT_CHARS,
  BASE_WEIGHTS,
  normalizeText,
  computeInputHash,
  extractSkillsFromText,
  runRuleBasedAnalysis,
  defaultAnalysisProvider,
};

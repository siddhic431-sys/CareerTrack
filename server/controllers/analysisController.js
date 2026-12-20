const mongoose = require("mongoose");
const { Resume } = require("../models/Resume");
const { ResumeAnalysis, MAX_ANALYSES_PER_USER } = require("../models/ResumeAnalysis");
const { AnalysisQuota } = require("../models/AnalysisQuota");
const { JobApplication } = require("../models/JobApplication");
const { withTransaction } = require("../utils/transaction");
const {
  ENGINE_VERSION,
  MAX_JOB_DESCRIPTION_CHARS,
  computeInputHash,
  defaultAnalysisProvider,
  normalizeText,
} = require("../utils/resumeAnalyzerEngine");

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const isStrictObjectId = (v) => typeof v === "string" && OBJECT_ID_REGEX.test(v.trim());

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * POST /api/analyses
 * Runs deterministic local rule-based analysis, enforces owner-scoped atomic 30-analysis quota,
 * deduplicates identical inputs + engine version, and guards against resume deletion races via transaction.
 */
const createAnalysis = async (req, res) => {
  const body = req.body || {};
  const { resumeId, applicationId, jobTitle = "", company = "", jobDescription } = body;

  if (!isStrictObjectId(resumeId)) throw createHttpError(400, "Select a valid resume.");
  if (typeof jobDescription !== "string" || !normalizeText(jobDescription)) {
    throw createHttpError(400, "Job description text is required.");
  }
  const cleanJd = normalizeText(jobDescription);
  if (cleanJd.length > MAX_JOB_DESCRIPTION_CHARS) {
    throw createHttpError(400, `Job description cannot exceed ${MAX_JOB_DESCRIPTION_CHARS} characters.`);
  }
  const cleanTitle = typeof jobTitle === "string" ? jobTitle.trim().slice(0, 150) : "";
  const cleanCompany = typeof company === "string" ? company.trim().slice(0, 150) : "";

  let validAppId = null;
  if (applicationId !== undefined && applicationId !== null && applicationId !== "") {
    if (!isStrictObjectId(applicationId)) throw createHttpError(400, "Invalid application ID.");
    const ownedApp = await JobApplication.exists({ _id: applicationId, owner: req.user.id });
    if (!ownedApp) throw createHttpError(404, "Linked job application not found.");
    validAppId = new mongoose.Types.ObjectId(applicationId);
  }

  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const resumeObjId = new mongoose.Types.ObjectId(resumeId);

  const resume = await Resume.findOne({ _id: resumeObjId, owner: ownerId })
    .select("+extractedText title versionLabel fileHash extractionStatus extractionErrorCode")
    .lean();

  if (!resume) throw createHttpError(404, "Resume not found.");
  if (resume.extractionStatus !== "Ready" || !resume.extractedText) {
    throw createHttpError(
      400,
      `Resume text extraction is "${resume.extractionStatus}". Upload a text-based PDF/DOCX or retry extraction before analyzing.`
    );
  }

  const inputHash = computeInputHash({
    resumeFileHash: resume.fileHash,
    jobDescription: cleanJd,
    jobTitle: cleanTitle,
    company: cleanCompany,
  });

  // Fast deduplication check (never shares cached results across owners)
  const existing = await ResumeAnalysis.findOne({ owner: ownerId, inputHash })
    .populate("resume", "_id title versionLabel fileType")
    .populate("application", "_id company role status")
    .lean();
  if (existing) {
    return res.status(200).json({
      success: true,
      deduplicated: true,
      message: "Returned existing analysis for identical resume, job description, and engine version.",
      data: existing,
    });
  }

  const result = defaultAnalysisProvider.analyze({
    resumeText: resume.extractedText,
    jobDescription: cleanJd,
    jobTitle: cleanTitle,
    company: cleanCompany,
  });

  let saved;
  try {
    saved = await withTransaction(async (session) => {
      // Perform a conditional WRITE on the Resume document inside the transaction so WiredTiger
      // raises a write-conflict against any concurrent deleteResume (a read-only exists() would not).
      const touched = await Resume.findOneAndUpdate(
        { _id: resumeObjId, owner: ownerId, extractionStatus: "Ready" },
        { $set: { lastAnalyzedAt: new Date() } },
        { returnDocument: "after", projection: { _id: 1 }, session }
      );
      if (!touched) throw createHttpError(404, "Resume was deleted before analysis could be saved.");

      await AnalysisQuota.updateOne(
        { owner: ownerId },
        { $setOnInsert: { owner: ownerId, count: 0 } },
        { upsert: true, session }
      );

      const reserved = await AnalysisQuota.findOneAndUpdate(
        { owner: ownerId, count: { $lt: MAX_ANALYSES_PER_USER } },
        { $inc: { count: 1 } },
        { returnDocument: "after", session }
      );
      if (!reserved) {
        throw createHttpError(
          409,
          `Analysis history limit reached (maximum ${MAX_ANALYSES_PER_USER} saved analyses). Delete an older analysis to continue.`
        );
      }

      const [doc] = await ResumeAnalysis.create(
        [
          {
            owner: ownerId,
            resume: resumeObjId,
            application: validAppId,
            jobTitle: cleanTitle,
            company: cleanCompany,
            jobDescription: cleanJd,
            resumeFileHash: resume.fileHash,
            inputHash,
            ...result,
          },
        ],
        { session }
      );
      return doc.toObject();
    });
  } catch (err) {
    if (err?.code === 11000) {
      const dedup = await ResumeAnalysis.findOne({ owner: ownerId, inputHash })
        .populate("resume", "_id title versionLabel fileType")
        .populate("application", "_id company role status")
        .lean();
      if (dedup) {
        return res.status(200).json({
          success: true,
          deduplicated: true,
          message: "Returned existing analysis for identical inputs.",
          data: dedup,
        });
      }
    }
    throw err;
  }

  const populated = {
    ...saved,
    resume: { _id: resume._id, title: resume.title, versionLabel: resume.versionLabel },
    application: null,
  };
  delete populated.jobDescription;

  return res.status(201).json({
    success: true,
    deduplicated: false,
    message: "Resume analysis completed.",
    data: populated,
  });
};

/**
 * POST /api/analyses/compare
 * Compares 2–3 owned Ready resumes against the exact same job description using identical engine & version.
 */
const compareResumes = async (req, res) => {
  const { resumeIds, jobDescription, jobTitle = "", company = "" } = req.body || {};

  if (!Array.isArray(resumeIds) || resumeIds.length < 2 || resumeIds.length > 3) {
    throw createHttpError(400, "Select 2 or 3 resumes to compare.");
  }
  const uniqueIds = [...new Set(resumeIds.map((id) => String(id || "").trim()))];
  if (uniqueIds.length !== resumeIds.length || uniqueIds.some((id) => !isStrictObjectId(id))) {
    throw createHttpError(400, "Provide 2 or 3 distinct valid resume IDs.");
  }
  if (typeof jobDescription !== "string" || !normalizeText(jobDescription)) {
    throw createHttpError(400, "Job description text is required.");
  }
  const cleanJd = normalizeText(jobDescription).slice(0, MAX_JOB_DESCRIPTION_CHARS);
  const cleanTitle = typeof jobTitle === "string" ? jobTitle.trim().slice(0, 150) : "";
  const cleanCompany = typeof company === "string" ? company.trim().slice(0, 150) : "";

  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const resumes = await Resume.find({
    _id: { $in: uniqueIds.map((id) => new mongoose.Types.ObjectId(id)) },
    owner: ownerId,
  })
    .select("+extractedText title versionLabel fileType extractionStatus")
    .lean();

  if (resumes.length !== uniqueIds.length) {
    throw createHttpError(404, "One or more selected resumes were not found.");
  }

  for (const r of resumes) {
    if (r.extractionStatus !== "Ready" || !r.extractedText) {
      throw createHttpError(400, `Resume "${r.title}" does not have Ready extracted text.`);
    }
  }

  const comparisons = resumes.map((r) => {
    const analysis = defaultAnalysisProvider.analyze({
      resumeText: r.extractedText,
      jobDescription: cleanJd,
      jobTitle: cleanTitle,
      company: cleanCompany,
    });
    return {
      resume: {
        _id: r._id,
        title: r.title,
        versionLabel: r.versionLabel,
        fileType: r.fileType,
      },
      ...analysis,
    };
  });

  comparisons.sort((a, b) => (b.overallScore ?? -1) - (a.overallScore ?? -1));

  return res.status(200).json({
    success: true,
    data: {
      engineVersion: ENGINE_VERSION,
      jobTitle: cleanTitle,
      company: cleanCompany,
      highestEstimatedAlignmentId:
        comparisons[0]?.overallScore !== null ? comparisons[0].resume._id : null,
      comparisons,
    },
  });
};

/**
 * GET /api/analyses
 * Lightweight history list (never returns full jobDescription or heavy detail arrays).
 */
const listAnalyses = async (req, res) => {
  const { search, resumeId, applicationId, minScore, maxScore, sortBy = "createdAt", order = "desc" } =
    req.query;
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const filter = { owner: ownerId };

  if (resumeId && resumeId !== "") {
    if (!isStrictObjectId(String(resumeId))) throw createHttpError(400, "Invalid resumeId filter");
    filter.resume = new mongoose.Types.ObjectId(String(resumeId));
  }
  if (applicationId && applicationId !== "") {
    if (!isStrictObjectId(String(applicationId))) throw createHttpError(400, "Invalid applicationId filter");
    filter.application = new mongoose.Types.ObjectId(String(applicationId));
  }
  if (minScore !== undefined && minScore !== "") {
    const min = Number(minScore);
    if (Number.isFinite(min)) filter.overallScore = { ...(filter.overallScore || {}), $gte: min };
  }
  if (maxScore !== undefined && maxScore !== "") {
    const max = Number(maxScore);
    if (Number.isFinite(max)) filter.overallScore = { ...(filter.overallScore || {}), $lte: max };
  }
  if (typeof search === "string" && search.trim()) {
    const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ jobTitle: rx }, { company: rx }];
  }

  const allowedSorts = { createdAt: "createdAt", overallScore: "overallScore" };
  const sortField = allowedSorts[sortBy] || "createdAt";
  const dir = String(order).toLowerCase() === "asc" ? 1 : -1;

  const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || "20"), 10) || 20));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    ResumeAnalysis.find(filter)
      .select("resume application jobTitle company overallScore status engineVersion scoringVersion createdAt updatedAt")
      .populate("resume", "_id title versionLabel fileType")
      .populate("application", "_id company role status")
      .sort({ [sortField]: dir, _id: dir })
      .skip(skip)
      .limit(limit)
      .lean(),
    ResumeAnalysis.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    data: items,
    pagination: {
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      hasNextPage: skip + items.length < total,
      hasPrevPage: page > 1 && total > 0,
    },
  });
};

/**
 * GET /api/analyses/summary
 */
const getAnalysisSummary = async (req, res) => {
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const [totalAnalyses, latest] = await Promise.all([
    ResumeAnalysis.countDocuments({ owner: ownerId }),
    ResumeAnalysis.findOne({ owner: ownerId })
      .select("resume application jobTitle company overallScore status engineVersion createdAt")
      .populate("resume", "_id title versionLabel")
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      totalAnalyses,
      maxAnalyses: MAX_ANALYSES_PER_USER,
      latestAnalysis: latest || null,
      engineVersion: ENGINE_VERSION,
    },
  });
};

/**
 * GET /api/analyses/:id
 */
const getAnalysisById = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid analysis ID");
  const doc = await ResumeAnalysis.findOne({ _id: req.params.id, owner: req.user.id })
    .select("+jobDescription")
    .populate("resume", "_id title versionLabel fileType extractionStatus")
    .populate("application", "_id company role status")
    .lean();

  if (!doc) throw createHttpError(404, "Analysis not found");

  return res.status(200).json({
    success: true,
    data: doc,
  });
};

/**
 * DELETE /api/analyses/:id
 */
const deleteAnalysis = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid analysis ID");
  const ownerId = new mongoose.Types.ObjectId(req.user.id);

  const deleted = await withTransaction(async (session) => {
    const removed = await ResumeAnalysis.findOneAndDelete(
      { _id: req.params.id, owner: ownerId },
      { session }
    ).lean();
    if (!removed) return null;

    const quota = await AnalysisQuota.findOne({ owner: ownerId }).session(session);
    if (quota) {
      quota.count = Math.max(0, (quota.count || 0) - 1);
      await quota.save({ session });
    }
    return removed;
  });

  if (!deleted) throw createHttpError(404, "Analysis not found");

  return res.status(200).json({
    success: true,
    message: "Analysis deleted successfully",
    data: { id: deleted._id },
  });
};

module.exports = {
  createAnalysis,
  compareResumes,
  listAnalyses,
  getAnalysisSummary,
  getAnalysisById,
  deleteAnalysis,
};

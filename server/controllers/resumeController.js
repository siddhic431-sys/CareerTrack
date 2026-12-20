const mongoose = require("mongoose");
const {
  Resume,
  MAX_RESUME_FILE_BYTES,
  MAX_RESUMES_PER_USER,
  MAX_TOTAL_RESUME_BYTES,
  EXTRACTION_STATUSES,
  RESUME_FILE_TYPES,
} = require("../models/Resume");
const { ResumeFile } = require("../models/ResumeFile");
const { ResumeQuota } = require("../models/ResumeQuota");
const { ResumeAnalysis } = require("../models/ResumeAnalysis");
const { AnalysisQuota } = require("../models/AnalysisQuota");
const { JobApplication, APPLICATION_STATUSES } = require("../models/JobApplication");
const { withTransaction } = require("../utils/transaction");
const { validateUploadedResume } = require("../utils/resumeSecurity");
const { extractResumeText } = require("../utils/resumeExtractor");

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const isStrictObjectId = (v) => typeof v === "string" && OBJECT_ID_REGEX.test(v.trim());

const createHttpError = (statusCode, message, details) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
};

const parseTags = (raw) => {
  if (raw === undefined || raw === null || raw === "") return [];
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const out = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const t = item.trim().slice(0, 40);
    if (t && !out.includes(t) && out.length < 10) out.push(t);
  }
  return out;
};

/**
 * POST /api/resumes
 * Validates binary signature & DOCX OOXML structure, reserves quota atomically inside
 * a MongoDB transaction, persists metadata & native Buffer separately, then runs bounded text extraction.
 */
const uploadResume = async (req, res) => {
  if (!req.file) {
    throw createHttpError(400, "Please select a PDF or DOCX resume file to upload.");
  }

  const validated = await validateUploadedResume({
    buffer: req.file.buffer,
    originalname: req.file.originalname,
  });

  const body = req.body || {};
  const title = typeof body.title === "string" && body.title.trim()
    ? body.title.trim().slice(0, 140)
    : validated.safeFilename.replace(/\.(pdf|docx)$/i, "").slice(0, 140);

  if (!title) throw createHttpError(400, "Resume title is required.");

  const description = typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";
  const versionLabel = typeof body.versionLabel === "string" && body.versionLabel.trim()
    ? body.versionLabel.trim().slice(0, 40)
    : "v1";
  const targetRole = typeof body.targetRole === "string" ? body.targetRole.trim().slice(0, 120) : "";
  const tags = parseTags(body.tags);
  const wantDefault = body.isDefault === true || body.isDefault === "true" || body.isDefault === "1";

  const ownerId = new mongoose.Types.ObjectId(req.user.id);

  // Atomically reserve quota + persist Resume & ResumeFile inside one ACID transaction
  let created;
  try {
    created = await withTransaction(async (session) => {
      // Ensure quota document exists for owner
      await ResumeQuota.updateOne(
        { owner: ownerId },
        { $setOnInsert: { owner: ownerId, fileCount: 0, totalBytes: 0 } },
        { upsert: true, session }
      );

      // Atomic conditional quota reservation prevents concurrent uploads from bypassing limits
      const reserved = await ResumeQuota.findOneAndUpdate(
        {
          owner: ownerId,
          fileCount: { $lt: MAX_RESUMES_PER_USER },
          totalBytes: { $lte: MAX_TOTAL_RESUME_BYTES - validated.fileSize },
        },
        { $inc: { fileCount: 1, totalBytes: validated.fileSize } },
        { returnDocument: "after", session }
      );

      if (!reserved) {
        const currentQuota = await ResumeQuota.findOne({ owner: ownerId }).session(session).lean();
        const reason =
          (currentQuota?.fileCount || 0) >= MAX_RESUMES_PER_USER
            ? `Resume limit reached (maximum ${MAX_RESUMES_PER_USER} files per account).`
            : "Storage limit reached (maximum 10 MB total per account).";
        throw createHttpError(409, reason);
      }

      // Check owner-scoped duplicate file hash (never reveals duplicates across accounts)
      const duplicate = await Resume.exists({
        owner: ownerId,
        fileHash: validated.fileHash,
      }).session(session);
      if (duplicate) {
        throw createHttpError(409, "This exact file is already in your resume library.");
      }

      const existingCount = await Resume.countDocuments({ owner: ownerId }).session(session);
      const makeDefault = wantDefault || existingCount === 0;

      if (makeDefault) {
        await Resume.updateMany(
          { owner: ownerId, isDefault: true },
          { $set: { isDefault: false } },
          { session }
        );
      }

      const resumeId = new mongoose.Types.ObjectId();
      const fileId = new mongoose.Types.ObjectId();

      await ResumeFile.create(
        [
          {
            _id: fileId,
            owner: ownerId,
            resume: resumeId,
            mimeType: validated.mimeType,
            fileSize: validated.fileSize,
            data: req.file.buffer,
          },
        ],
        { session }
      );

      const [resumeDoc] = await Resume.create(
        [
          {
            _id: resumeId,
            owner: ownerId,
            title,
            description,
            originalFileName: validated.safeFilename,
            fileReference: fileId,
            mimeType: validated.mimeType,
            fileType: validated.fileType,
            fileSize: validated.fileSize,
            fileHash: validated.fileHash,
            versionLabel,
            targetRole,
            tags,
            isDefault: makeDefault,
            extractionStatus: "Pending",
            uploadedAt: new Date(),
            version: 0,
          },
        ],
        { session }
      );

      return resumeDoc.toObject();
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw createHttpError(409, "Duplicate file or conflicting default resume. Please try again.");
    }
    throw err;
  }

  // Extract plain text in isolated child worker; wrap defensively so jobs never stay Pending forever
  let extraction;
  try {
    extraction = await extractResumeText(req.file.buffer, validated.fileType);
  } catch {
    extraction = { status: "Failed", text: "", pageCount: null, errorCode: "EXTRACTION_FAILED" };
  }

  const finalized = await Resume.findOneAndUpdate(
    { _id: created._id, owner: ownerId },
    {
      $set: {
        extractedText: extraction.text,
        extractionStatus: extraction.status,
        extractionErrorCode: extraction.errorCode || "",
        pageCount: extraction.pageCount,
      },
    },
    { returnDocument: "after" }
  )
    .select("-extractedText")
    .lean();

  if (!finalized) {
    throw createHttpError(404, "Resume was deleted before text extraction completed.");
  }

  return res.status(201).json({
    success: true,
    message: "Resume uploaded successfully",
    data: { ...finalized, linkedCount: 0 },
  });
};

/**
 * GET /api/resumes
 * Metadata-only owner-scoped listing with linked application counts via single $lookup.
 * Never returns binary file data or extractedText.
 */
const listResumes = async (req, res) => {
  const { search, fileType, extractionStatus, isDefault, sortBy = "uploadedAt", order = "desc" } = req.query;
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const match = { owner: ownerId };

  if (fileType && fileType !== "") {
    if (!RESUME_FILE_TYPES.includes(String(fileType).trim())) {
      throw createHttpError(400, "Invalid fileType filter");
    }
    match.fileType = String(fileType).trim();
  }

  if (extractionStatus && extractionStatus !== "") {
    if (!EXTRACTION_STATUSES.includes(String(extractionStatus).trim())) {
      throw createHttpError(400, "Invalid extractionStatus filter");
    }
    match.extractionStatus = String(extractionStatus).trim();
  }

  if (isDefault === "true") match.isDefault = true;
  if (isDefault === "false") match.isDefault = false;

  if (typeof search === "string" && search.trim()) {
    const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rx = new RegExp(escaped, "i");
    match.$or = [{ title: rx }, { targetRole: rx }, { tags: rx }];
  }

  const allowedSorts = {
    uploadedAt: "uploadedAt",
    title: "title",
    fileSize: "fileSize",
    linkedCount: "linkedCount",
  };
  if (!allowedSorts[sortBy]) throw createHttpError(400, "Invalid sortBy parameter");
  const dir = String(order).toLowerCase() === "asc" ? 1 : -1;

  const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || "20"), 10) || 20));
  const skip = (page - 1) * limit;

  const [agg] = await Resume.aggregate([
    { $match: match },
    {
      $lookup: {
        from: "job_applications",
        let: { rId: "$_id" },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ["$owner", ownerId] }, { $eq: ["$resume", "$$rId"] }] } } },
          { $count: "count" },
        ],
        as: "_linked",
      },
    },
    {
      $addFields: {
        linkedCount: { $ifNull: [{ $arrayElemAt: ["$_linked.count", 0] }, 0] },
      },
    },
    { $project: { _linked: 0, extractedText: 0 } },
    { $sort: { [allowedSorts[sortBy]]: dir, _id: dir } },
    {
      $facet: {
        items: [{ $skip: skip }, { $limit: limit }],
        total: [{ $count: "count" }],
      },
    },
  ]);

  const items = agg?.items || [];
  const total = agg?.total?.[0]?.count || 0;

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
 * GET /api/resumes/summary
 */
const getResumeSummary = async (req, res) => {
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const [totalResumes, linkedApplications, defaultDoc, quota] = await Promise.all([
    Resume.countDocuments({ owner: ownerId }),
    JobApplication.countDocuments({ owner: ownerId, resume: { $ne: null } }),
    Resume.findOne({ owner: ownerId, isDefault: true }).select("_id title versionLabel").lean(),
    ResumeQuota.findOne({ owner: ownerId }).select("fileCount totalBytes").lean(),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      totalResumes,
      linkedApplications,
      defaultResume: defaultDoc || null,
      storageUsedBytes: quota?.totalBytes || 0,
      limits: {
        maxFileBytes: MAX_RESUME_FILE_BYTES,
        maxResumes: MAX_RESUMES_PER_USER,
        maxTotalBytes: MAX_TOTAL_RESUME_BYTES,
      },
    },
  });
};

/**
 * GET /api/resumes/:id
 * Returns metadata + real current linked-application outcome distribution (no extractedText!).
 */
const getResumeById = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const ownerId = new mongoose.Types.ObjectId(req.user.id);
  const resume = await Resume.findOne({ _id: req.params.id, owner: ownerId })
    .select("-extractedText")
    .lean();
  if (!resume) throw createHttpError(404, "Resume not found");

  const statusAgg = await JobApplication.aggregate([
    { $match: { owner: ownerId, resume: resume._id } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);

  const byStatus = {};
  for (const s of APPLICATION_STATUSES) byStatus[s] = 0;
  let linkedCount = 0;
  for (const entry of statusAgg) {
    if (entry._id in byStatus) byStatus[entry._id] = entry.count;
    linkedCount += entry.count;
  }

  return res.status(200).json({
    success: true,
    data: {
      ...resume,
      linkedCount,
      insights: {
        linkedApplications: linkedCount,
        interviewCount: byStatus.Interview,
        offerCount: byStatus.Offer,
        byStatus,
      },
    },
  });
};

/**
 * GET /api/resumes/:id/text
 * Explicit owner-scoped access to extracted plain text. Never logged.
 */
const getResumeText = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const resume = await Resume.findOne({ _id: req.params.id, owner: req.user.id })
    .select("title fileType extractionStatus extractionErrorCode pageCount extractedText")
    .lean();
  if (!resume) throw createHttpError(404, "Resume not found");

  return res.status(200).json({
    success: true,
    data: {
      id: resume._id,
      title: resume.title,
      fileType: resume.fileType,
      extractionStatus: resume.extractionStatus,
      extractionErrorCode: resume.extractionErrorCode,
      pageCount: resume.pageCount,
      text: resume.extractedText || "",
    },
  });
};

/**
 * GET /api/resumes/:id/download
 * Authenticated owner-scoped binary download (no public URLs, strict nosniff + no-store).
 */
const downloadResume = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const resume = await Resume.findOne({ _id: req.params.id, owner: req.user.id })
    .select("originalFileName mimeType fileType fileReference fileSize")
    .lean();
  if (!resume) throw createHttpError(404, "Resume not found");

  const fileDoc = await ResumeFile.findOne({
    _id: resume.fileReference,
    owner: req.user.id,
    resume: resume._id,
  }).lean();
  if (!fileDoc || !fileDoc.data) throw createHttpError(404, "Resume file contents not found");

  const rawBuffer = Buffer.isBuffer(fileDoc.data)
    ? fileDoc.data
    : Buffer.from(fileDoc.data.buffer || fileDoc.data);

  const safeAscii = resume.originalFileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");

  // Always serve binary resume downloads strictly as attachments (never execute inline PDF content)
  res.setHeader("Content-Type", resume.mimeType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(resume.originalFileName)}`
  );
  res.setHeader("Content-Length", String(rawBuffer.length));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");

  return res.status(200).send(rawBuffer);
};

/**
 * PATCH /api/resumes/:id
 * Metadata update with mandatory optimistic concurrency guard (expectedVersion).
 */
const updateResume = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const body = req.body || {};

  if (
    typeof body.expectedVersion !== "number" ||
    !Number.isInteger(body.expectedVersion) ||
    body.expectedVersion < 0
  ) {
    throw createHttpError(400, "expectedVersion (non-negative integer) is required.");
  }

  const updates = {};
  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      throw createHttpError(400, "Resume title cannot be empty.");
    }
    updates.title = body.title.trim().slice(0, 140);
  }
  if (body.description !== undefined) {
    updates.description = typeof body.description === "string" ? body.description.trim().slice(0, 1000) : "";
  }
  if (body.versionLabel !== undefined) {
    updates.versionLabel = typeof body.versionLabel === "string" ? body.versionLabel.trim().slice(0, 40) : "v1";
  }
  if (body.targetRole !== undefined) {
    updates.targetRole = typeof body.targetRole === "string" ? body.targetRole.trim().slice(0, 120) : "";
  }
  if (body.tags !== undefined) {
    updates.tags = parseTags(body.tags);
  }

  if (Object.keys(updates).length === 0) {
    throw createHttpError(400, "Provide at least one metadata field to update.");
  }

  const existing = await Resume.findOne({ _id: req.params.id, owner: req.user.id }).select("version").lean();
  if (!existing) throw createHttpError(404, "Resume not found");

  const updated = await Resume.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.id, version: body.expectedVersion },
    { $set: updates, $inc: { version: 1 } },
    { returnDocument: "after", runValidators: true }
  )
    .select("-extractedText")
    .lean();

  if (!updated) {
    return res.status(409).json({
      success: false,
      message: "This resume was updated elsewhere. Please refresh and try again.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Resume updated successfully",
    data: updated,
  });
};

/**
 * PATCH /api/resumes/:id/default
 * Transactionally sets one default resume (existing application links stay untouched!).
 */
const setDefaultResume = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const ownerId = new mongoose.Types.ObjectId(req.user.id);

  const updated = await withTransaction(async (session) => {
    const target = await Resume.findOne({ _id: req.params.id, owner: ownerId })
      .session(session)
      .lean();
    if (!target) return null;

    await Resume.updateMany(
      { owner: ownerId, isDefault: true, _id: { $ne: target._id } },
      { $set: { isDefault: false } },
      { session }
    );

    return Resume.findOneAndUpdate(
      { _id: target._id, owner: ownerId },
      { $set: { isDefault: true }, $inc: { version: 1 } },
      { returnDocument: "after", session }
    )
      .select("-extractedText")
      .lean();
  });

  if (!updated) throw createHttpError(404, "Resume not found");

  return res.status(200).json({
    success: true,
    message: "Default resume updated",
    data: updated,
  });
};

/**
 * POST /api/resumes/:id/retry-extraction
 */
const retryExtraction = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const resume = await Resume.findOne({ _id: req.params.id, owner: req.user.id })
    .select("_id fileType fileReference")
    .lean();
  if (!resume) throw createHttpError(404, "Resume not found");

  const fileDoc = await ResumeFile.findOne({
    _id: resume.fileReference,
    owner: req.user.id,
    resume: resume._id,
  }).lean();
  if (!fileDoc || !fileDoc.data) throw createHttpError(404, "Resume file contents not found");

  const buf = Buffer.isBuffer(fileDoc.data)
    ? fileDoc.data
    : Buffer.from(fileDoc.data.buffer || fileDoc.data);
  const extraction = await extractResumeText(buf, resume.fileType);

  const updated = await Resume.findOneAndUpdate(
    { _id: resume._id, owner: req.user.id },
    {
      $set: {
        extractedText: extraction.text,
        extractionStatus: extraction.status,
        extractionErrorCode: extraction.errorCode || "",
        pageCount: extraction.pageCount,
      },
      $inc: { version: 1 },
    },
    { returnDocument: "after" }
  )
    .select("-extractedText")
    .lean();

  return res.status(200).json({
    success: true,
    message: `Extraction finished with status: ${extraction.status}`,
    data: updated,
  });
};

/**
 * GET /api/resumes/:id/applications
 */
const getResumeApplications = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const exists = await Resume.exists({ _id: req.params.id, owner: req.user.id });
  if (!exists) throw createHttpError(404, "Resume not found");

  const apps = await JobApplication.find({
    owner: req.user.id,
    resume: req.params.id,
  })
    .select("_id company role status workMode appliedDate updatedAt")
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();

  return res.status(200).json({
    success: true,
    data: apps,
  });
};

/**
 * DELETE /api/resumes/:id
 * Transactionally unlinks applications (NEVER deletes them!), removes metadata & binary file,
 * and decrements quota safely.
 */
const deleteResume = async (req, res) => {
  if (!isStrictObjectId(req.params.id)) throw createHttpError(400, "Invalid resume ID");
  const ownerId = new mongoose.Types.ObjectId(req.user.id);

  const result = await withTransaction(async (session) => {
    const resume = await Resume.findOne({ _id: req.params.id, owner: ownerId })
      .session(session)
      .lean();
    if (!resume) return null;

    const unlinkRes = await JobApplication.updateMany(
      { owner: ownerId, resume: resume._id },
      { $set: { resume: null } },
      { session }
    );

    await ResumeFile.deleteOne({ _id: resume.fileReference, owner: ownerId }, { session });
    await Resume.deleteOne({ _id: resume._id, owner: ownerId }, { session });

    // Remove saved analyses tied to this deleted resume and adjust AnalysisQuota
    const delAnalyses = await ResumeAnalysis.deleteMany(
      { owner: ownerId, resume: resume._id },
      { session }
    );
    if (delAnalyses.deletedCount > 0) {
      const aQuota = await AnalysisQuota.findOne({ owner: ownerId }).session(session);
      if (aQuota) {
        aQuota.count = Math.max(0, (aQuota.count || 0) - delAnalyses.deletedCount);
        await aQuota.save({ session });
      }
    }

    // Decrement quota cleanly without dropping below 0
    const quota = await ResumeQuota.findOne({ owner: ownerId }).session(session);
    if (quota) {
      quota.fileCount = Math.max(0, (quota.fileCount || 0) - 1);
      quota.totalBytes = Math.max(0, (quota.totalBytes || 0) - resume.fileSize);
      await quota.save({ session });
    }

    return { id: resume._id, unlinkedApplications: unlinkRes.modifiedCount || 0 };
  });

  if (!result) throw createHttpError(404, "Resume not found");

  return res.status(200).json({
    success: true,
    message: "Resume deleted successfully",
    data: result,
  });
};

const STALE_PENDING_MS = 2 * 60 * 1000;

/**
 * Recovers resumes left in "Pending" extraction status after an interrupted server restart/crash.
 * Marks only records older than STALE_PENDING_MS as Failed ("EXTRACTION_INTERRUPTED").
 */
const recoverStalePendingExtractions = async (maxAgeMs = STALE_PENDING_MS) => {
  const cutoff = new Date(Date.now() - maxAgeMs);
  const res = await Resume.updateMany(
    {
      extractionStatus: "Pending",
      uploadedAt: { $lte: cutoff },
    },
    {
      $set: {
        extractionStatus: "Failed",
        extractionErrorCode: "EXTRACTION_INTERRUPTED",
      },
    }
  );
  return res.modifiedCount || 0;
};

module.exports = {
  uploadResume,
  listResumes,
  getResumeSummary,
  getResumeById,
  getResumeText,
  downloadResume,
  updateResume,
  setDefaultResume,
  retryExtraction,
  getResumeApplications,
  deleteResume,
  recoverStalePendingExtractions,
  STALE_PENDING_MS,
};

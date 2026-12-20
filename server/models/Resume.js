const mongoose = require("mongoose");

const MAX_RESUME_FILE_BYTES = 2 * 1024 * 1024; // 2 MB per file
const MAX_RESUMES_PER_USER = 5;
const MAX_TOTAL_RESUME_BYTES = 10 * 1024 * 1024; // 10 MB aggregate per user
const MAX_EXTRACTED_TEXT_CHARS = 100000;

const RESUME_MIME_TYPES = Object.freeze([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const RESUME_FILE_TYPES = Object.freeze(["pdf", "docx"]);

const EXTRACTION_STATUSES = Object.freeze([
  "Pending",
  "Ready",
  "Failed",
  "No Extractable Text",
]);

const resumeSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Resume owner is required"],
      index: true,
    },
    title: {
      type: String,
      required: [true, "Resume title is required"],
      trim: true,
      maxlength: [140, "Resume title cannot exceed 140 characters"],
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [1000, "Description cannot exceed 1000 characters"],
    },
    originalFileName: {
      type: String,
      required: [true, "Original filename is required"],
      trim: true,
      maxlength: [180, "Filename cannot exceed 180 characters"],
    },
    fileReference: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ResumeFile",
      required: [true, "Binary file reference is required"],
    },
    mimeType: {
      type: String,
      enum: RESUME_MIME_TYPES,
      required: true,
    },
    fileType: {
      type: String,
      enum: RESUME_FILE_TYPES,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: [1, "File cannot be empty"],
      max: [MAX_RESUME_FILE_BYTES, "File cannot exceed 2 MB"],
    },
    fileHash: {
      type: String,
      required: true,
      match: [/^[a-f0-9]{64}$/, "Invalid SHA-256 file hash"],
    },
    versionLabel: {
      type: String,
      trim: true,
      default: "v1",
      maxlength: [40, "Version label cannot exceed 40 characters"],
    },
    targetRole: {
      type: String,
      trim: true,
      default: "",
      maxlength: [120, "Target role cannot exceed 120 characters"],
    },
    tags: {
      type: [String],
      default: [],
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    // Never returned in ordinary list/metadata queries — explicit GET /:id/text only!
    extractedText: {
      type: String,
      default: "",
      maxlength: MAX_EXTRACTED_TEXT_CHARS,
      select: false,
    },
    extractionStatus: {
      type: String,
      enum: EXTRACTION_STATUSES,
      default: "Pending",
    },
    extractionErrorCode: {
      type: String,
      default: "",
      maxlength: 64,
    },
    pageCount: {
      type: Number,
      default: null,
      min: 0,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    lastAnalyzedAt: {
      type: Date,
      default: null,
    },
    lastLinkedAt: {
      type: Date,
      default: null,
    },
    version: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: "resumes",
  }
);

resumeSchema.index({ owner: 1, uploadedAt: -1 });
resumeSchema.index({ owner: 1, fileType: 1, extractionStatus: 1 });

// Unique duplicate-file hash per owner (never exposes duplicates across accounts)
resumeSchema.index(
  { owner: 1, fileHash: 1 },
  { unique: true, name: "unique_owner_resume_hash" }
);

// Guarantees at most ONE default resume per owner even under concurrent requests
resumeSchema.index(
  { owner: 1, isDefault: 1 },
  {
    unique: true,
    partialFilterExpression: { isDefault: true },
    name: "unique_owner_default_resume",
  }
);

const Resume = mongoose.models.Resume || mongoose.model("Resume", resumeSchema);

module.exports = {
  Resume,
  MAX_RESUME_FILE_BYTES,
  MAX_RESUMES_PER_USER,
  MAX_TOTAL_RESUME_BYTES,
  MAX_EXTRACTED_TEXT_CHARS,
  RESUME_MIME_TYPES,
  RESUME_FILE_TYPES,
  EXTRACTION_STATUSES,
};

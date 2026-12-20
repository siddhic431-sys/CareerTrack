const mongoose = require("mongoose");

const MAX_ANALYSES_PER_USER = 30;

const resumeAnalysisSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    resume: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Resume",
      required: true,
      index: true,
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobApplication",
      default: null,
      index: true,
    },
    jobTitle: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
    },
    company: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
    },
    // Private job description text — excluded from ordinary list queries via select: false
    jobDescription: {
      type: String,
      required: true,
      maxlength: 20000,
      select: false,
    },
    resumeFileHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    inputHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    engineVersion: {
      type: String,
      required: true,
      maxlength: 64,
    },
    scoringVersion: {
      type: String,
      required: true,
      maxlength: 64,
    },
    status: {
      type: String,
      enum: ["completed", "insufficient_evidence"],
      default: "completed",
    },
    overallScore: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    componentScores: { type: Array, default: [] },
    matchedSkills: { type: Array, default: [] },
    missingSkills: { type: Array, default: [] },
    unassessedRequirements: { type: [String], default: [] },
    keywordCoverage: {
      type: {
        matched: [String],
        missing: [String],
        ratio: Number,
      },
      default: { matched: [], missing: [], ratio: null },
    },
    qualityChecks: { type: Array, default: [] },
    recommendations: { type: Array, default: [] },
    limitations: { type: [String], default: [] },
  },
  {
    timestamps: true,
    collection: "resume_analyses",
  }
);

resumeAnalysisSchema.index({ owner: 1, createdAt: -1 });
resumeAnalysisSchema.index({ owner: 1, overallScore: -1 });
resumeAnalysisSchema.index(
  { owner: 1, inputHash: 1 },
  { unique: true, name: "unique_owner_analysis_input_hash" }
);

const ResumeAnalysis =
  mongoose.models.ResumeAnalysis || mongoose.model("ResumeAnalysis", resumeAnalysisSchema);

module.exports = {
  ResumeAnalysis,
  MAX_ANALYSES_PER_USER,
};

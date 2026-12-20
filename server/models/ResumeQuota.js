const mongoose = require("mongoose");
const { MAX_RESUMES_PER_USER, MAX_TOTAL_RESUME_BYTES } = require("./Resume");

/**
 * Owner-scoped atomic quota accounting document.
 * Serializes concurrent uploads inside MongoDB transactions so limits cannot be bypassed.
 */
const resumeQuotaSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    fileCount: {
      type: Number,
      default: 0,
      min: 0,
      max: MAX_RESUMES_PER_USER,
    },
    totalBytes: {
      type: Number,
      default: 0,
      min: 0,
      max: MAX_TOTAL_RESUME_BYTES,
    },
  },
  {
    timestamps: true,
    collection: "resume_quotas",
  }
);

const ResumeQuota =
  mongoose.models.ResumeQuota || mongoose.model("ResumeQuota", resumeQuotaSchema);

module.exports = { ResumeQuota };

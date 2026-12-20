const mongoose = require("mongoose");
const { MAX_ANALYSES_PER_USER } = require("./ResumeAnalysis");

const analysisQuotaSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    count: {
      type: Number,
      default: 0,
      min: 0,
      max: MAX_ANALYSES_PER_USER,
    },
  },
  {
    timestamps: true,
    collection: "analysis_quotas",
  }
);

const AnalysisQuota =
  mongoose.models.AnalysisQuota || mongoose.model("AnalysisQuota", analysisQuotaSchema);

module.exports = { AnalysisQuota };

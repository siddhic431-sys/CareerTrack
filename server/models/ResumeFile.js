const mongoose = require("mongoose");
const { MAX_RESUME_FILE_BYTES, RESUME_MIME_TYPES } = require("./Resume");

/**
 * Separate binary storage collection (native BSON BinData Buffer, NOT Base64).
 * Never queried during ordinary resume list/metadata operations.
 */
const resumeFileSchema = new mongoose.Schema(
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
      unique: true,
    },
    mimeType: {
      type: String,
      enum: RESUME_MIME_TYPES,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_RESUME_FILE_BYTES,
    },
    data: {
      type: Buffer,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: "resume_files",
  }
);

const ResumeFile = mongoose.models.ResumeFile || mongoose.model("ResumeFile", resumeFileSchema);

module.exports = { ResumeFile };

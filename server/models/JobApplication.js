const mongoose = require("mongoose");

const WORK_MODES = Object.freeze(["Remote", "Hybrid", "Onsite"]);

const APPLICATION_STATUSES = Object.freeze([
  "Saved",
  "Applied",
  "Assessment",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Validates optional http/https URLs (empty string allowed).
 */
const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (_error) {
    return false;
  }
};

/**
 * Validates optional email addresses (empty string allowed).
 */
const isValidEmail = (value) => {
  if (!value) return true;
  return EMAIL_REGEX.test(value);
};

const jobApplicationSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Application owner is required"],
      index: true,
    },
    company: {
      type: String,
      required: [true, "Company name is required"],
      trim: true,
      maxlength: [120, "Company name cannot exceed 120 characters"],
    },
    role: {
      type: String,
      required: [true, "Job role is required"],
      trim: true,
      maxlength: [120, "Job role cannot exceed 120 characters"],
    },
    location: {
      type: String,
      trim: true,
      default: "",
      maxlength: [120, "Location cannot exceed 120 characters"],
    },
    workMode: {
      type: String,
      enum: {
        values: WORK_MODES,
        message: "{VALUE} is not a valid work mode. Allowed values: Remote, Hybrid, Onsite",
      },
      default: "Onsite",
    },
    status: {
      type: String,
      enum: {
        values: APPLICATION_STATUSES,
        message:
          "{VALUE} is not a valid application status. Allowed values: Saved, Applied, Assessment, Interview, Offer, Rejected, Withdrawn",
      },
      default: "Saved",
    },
    appliedDate: {
      type: Date,
      default: null,
    },
    salary: {
      type: String,
      trim: true,
      default: "",
      maxlength: [80, "Salary cannot exceed 80 characters"],
    },
    jobUrl: {
      type: String,
      trim: true,
      default: "",
      maxlength: [2048, "Job URL cannot exceed 2048 characters"],
      validate: {
        validator: isValidHttpUrl,
        message: "Job URL must be a valid http:// or https:// URL",
      },
    },
    contactName: {
      type: String,
      trim: true,
      default: "",
      maxlength: [100, "Contact name cannot exceed 100 characters"],
    },
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
      maxlength: [254, "Contact email cannot exceed 254 characters"],
      validate: {
        validator: isValidEmail,
        message: "Contact email must be a valid email address",
      },
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: [5000, "Notes cannot exceed 5000 characters"],
    },
    jobDescription: {
      type: String,
      trim: true,
      default: "",
      maxlength: [20000, "Job description cannot exceed 20000 characters"],
    },
    nextFollowUpDate: {
      type: Date,
      default: null,
    },
    resume: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Resume",
      default: null,
    },
    statusVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: "job_applications",
  }
);

// Owner-scoped indexes for isolated filtering, sorting, and keyword search
jobApplicationSchema.index({ owner: 1, status: 1, createdAt: -1 });
jobApplicationSchema.index({ owner: 1, workMode: 1 });
jobApplicationSchema.index({ owner: 1, appliedDate: -1 });
jobApplicationSchema.index({ owner: 1, nextFollowUpDate: 1 });
jobApplicationSchema.index({ owner: 1, resume: 1 });
jobApplicationSchema.index(
  { company: "text", role: "text", location: "text", notes: "text" },
  { name: "job_application_search_text" }
);

// Reuse existing compiled model in dev/watch/test reloads to avoid OverwriteModelError
const JobApplication =
  mongoose.models.JobApplication ||
  mongoose.model("JobApplication", jobApplicationSchema);

module.exports = {
  JobApplication,
  WORK_MODES,
  APPLICATION_STATUSES,
};

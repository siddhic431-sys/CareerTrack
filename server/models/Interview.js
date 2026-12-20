const mongoose = require("mongoose");
const { isValidTimeZone } = require("../utils/timezone");

const INTERVIEW_TYPES = Object.freeze([
  "Recruiter Screening",
  "Technical",
  "Coding Assessment",
  "HR",
  "Managerial",
  "Behavioral",
  "System Design",
  "Final Round",
  "Other",
]);

const INTERVIEW_STATUSES = Object.freeze([
  "Scheduled",
  "Completed",
  "Cancelled",
]);

const INTERVIEW_OUTCOMES = Object.freeze([
  "Pending",
  "Passed",
  "Failed",
  "No Response",
]);

const MEETING_MODES = Object.freeze(["Online", "In Person", "Phone"]);

const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const interviewSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Interview owner is required"],
      index: true,
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobApplication",
      required: [true, "Associated job application is required"],
      index: true,
    },
    title: {
      type: String,
      required: [true, "Interview title is required"],
      trim: true,
      maxlength: [120, "Interview title cannot exceed 120 characters"],
    },
    roundNumber: {
      type: Number,
      default: 1,
      min: [1, "Round number must be at least 1"],
      max: [20, "Round number cannot exceed 20"],
      validate: {
        validator: Number.isInteger,
        message: "Round number must be a whole number",
      },
    },
    interviewType: {
      type: String,
      enum: {
        values: INTERVIEW_TYPES,
        message: "{VALUE} is not a valid interview type",
      },
      default: "Recruiter Screening",
    },
    startAt: {
      type: Date,
      required: [true, "Start time is required"],
    },
    endAt: {
      type: Date,
      required: [true, "End time is required"],
      validate: {
        validator(value) {
          return this.startAt && value && value.getTime() > this.startAt.getTime();
        },
        message: "End time must be later than start time",
      },
    },
    timezone: {
      type: String,
      required: [true, "Timezone is required"],
      trim: true,
      default: "UTC",
      validate: {
        validator: isValidTimeZone,
        message: "Please provide a valid IANA timezone identifier",
      },
    },
    meetingMode: {
      type: String,
      enum: {
        values: MEETING_MODES,
        message: "{VALUE} is not a valid meeting mode",
      },
      default: "Online",
    },
    meetingUrl: {
      type: String,
      trim: true,
      default: "",
      maxlength: [2048, "Meeting URL cannot exceed 2048 characters"],
      validate: {
        validator: isValidHttpUrl,
        message: "Meeting URL must be a valid http:// or https:// URL",
      },
    },
    location: {
      type: String,
      trim: true,
      default: "",
      maxlength: [200, "Location cannot exceed 200 characters"],
    },
    interviewerName: {
      type: String,
      trim: true,
      default: "",
      maxlength: [120, "Interviewer name cannot exceed 120 characters"],
    },
    preparationNotes: {
      type: String,
      trim: true,
      default: "",
      maxlength: [4000, "Preparation notes cannot exceed 4000 characters"],
    },
    notes: {
      type: String,
      trim: true,
      default: "",
      maxlength: [4000, "Notes cannot exceed 4000 characters"],
    },
    status: {
      type: String,
      enum: {
        values: INTERVIEW_STATUSES,
        message: "{VALUE} is not a valid interview status",
      },
      default: "Scheduled",
    },
    outcome: {
      type: String,
      enum: {
        values: INTERVIEW_OUTCOMES,
        message: "{VALUE} is not a valid interview outcome",
      },
      default: "Pending",
    },
    version: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: "interviews",
  }
);

interviewSchema.index({ owner: 1, startAt: 1 });
interviewSchema.index({ owner: 1, status: 1, startAt: 1 });
interviewSchema.index({ owner: 1, application: 1, startAt: 1 });

const Interview =
  mongoose.models.Interview || mongoose.model("Interview", interviewSchema);

module.exports = {
  Interview,
  INTERVIEW_TYPES,
  INTERVIEW_STATUSES,
  INTERVIEW_OUTCOMES,
  MEETING_MODES,
};

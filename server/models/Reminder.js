const mongoose = require("mongoose");
const { isValidTimeZone } = require("../utils/timezone");

const REMINDER_TYPES = Object.freeze([
  "Application Follow-up",
  "Interview Preparation",
  "Interview Reminder",
  "Assessment Deadline",
  "Application Deadline",
  "Recruiter Follow-up",
  "Custom",
]);

const REMINDER_PRIORITIES = Object.freeze(["Low", "Medium", "High"]);

// Persisted lifecycle states ONLY — Overdue, Due Today, Upcoming & Snoozed are derived at read time
const REMINDER_LIFECYCLE_STATUSES = Object.freeze([
  "Pending",
  "Completed",
  "Dismissed",
]);

const REMINDER_SOURCES = Object.freeze([
  "manual",
  "application_followup",
  "interview_prep",
  "interview_reminder",
  "suggestion",
]);

const reminderSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Reminder owner is required"],
      index: true,
    },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobApplication",
      default: null,
    },
    interview: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Interview",
      default: null,
    },
    title: {
      type: String,
      required: [true, "Reminder title is required"],
      trim: true,
      maxlength: [140, "Reminder title cannot exceed 140 characters"],
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: [2000, "Description cannot exceed 2000 characters"],
    },
    type: {
      type: String,
      enum: {
        values: REMINDER_TYPES,
        message: "{VALUE} is not a valid reminder type",
      },
      default: "Custom",
    },
    priority: {
      type: String,
      enum: {
        values: REMINDER_PRIORITIES,
        message: "{VALUE} is not a valid priority level",
      },
      default: "Medium",
    },
    dueAt: {
      type: Date,
      required: [true, "Due date and time are required"],
    },
    timezone: {
      type: String,
      trim: true,
      default: "UTC",
      maxlength: [64, "Timezone identifier cannot exceed 64 characters"],
      validate: {
        validator: isValidTimeZone,
        message: "{VALUE} is not a valid IANA timezone identifier",
      },
    },
    status: {
      type: String,
      enum: {
        values: REMINDER_LIFECYCLE_STATUSES,
        message: "{VALUE} is not a valid reminder lifecycle status",
      },
      default: "Pending",
    },
    completedAt: {
      type: Date,
      default: null,
    },
    dismissedAt: {
      type: Date,
      default: null,
    },
    autoDismissed: {
      type: Boolean,
      default: false,
    },
    snoozedUntil: {
      type: Date,
      default: null,
    },
    source: {
      type: String,
      enum: {
        values: REMINDER_SOURCES,
        message: "{VALUE} is not a valid reminder source",
      },
      default: "manual",
    },
    sourceDateKey: {
      type: String,
      trim: true,
      default: null,
      maxlength: [64, "Source date key cannot exceed 64 characters"],
    },
    deduplicationKey: {
      type: String,
      trim: true,
      default: null,
      maxlength: [160, "Deduplication key cannot exceed 160 characters"],
    },
    version: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    collection: "reminders",
  }
);

// Owner-scoped indexes for fast listing, grouping, and cascade cleanup
reminderSchema.index({ owner: 1, status: 1, dueAt: 1 });
reminderSchema.index({ owner: 1, application: 1, status: 1 });
reminderSchema.index({ owner: 1, interview: 1, status: 1 });
reminderSchema.index({ owner: 1, priority: 1, dueAt: 1 });

// Unique partial index enforces idempotent automatic reminders per owner even under concurrency
reminderSchema.index(
  { owner: 1, deduplicationKey: 1 },
  {
    unique: true,
    partialFilterExpression: { deduplicationKey: { $type: "string" } },
    name: "unique_owner_reminder_dedup_key",
  }
);

const Reminder = mongoose.models.Reminder || mongoose.model("Reminder", reminderSchema);

module.exports = {
  Reminder,
  REMINDER_TYPES,
  REMINDER_PRIORITIES,
  REMINDER_LIFECYCLE_STATUSES,
  REMINDER_SOURCES,
};

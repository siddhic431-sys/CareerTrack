const mongoose = require("mongoose");

const NOTIFICATION_KINDS = Object.freeze(["reminder_due", "reminder_overdue"]);

const notificationSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Notification owner is required"],
      index: true,
    },
    reminder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Reminder",
      default: null,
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
      required: [true, "Notification title is required"],
      trim: true,
      maxlength: [160, "Notification title cannot exceed 160 characters"],
    },
    message: {
      type: String,
      trim: true,
      default: "",
      maxlength: [500, "Notification message cannot exceed 500 characters"],
    },
    kind: {
      type: String,
      enum: {
        values: NOTIFICATION_KINDS,
        message: "{VALUE} is not a valid notification kind",
      },
      default: "reminder_due",
    },
    deduplicationKey: {
      type: String,
      required: [true, "Deduplication key is required"],
      trim: true,
      maxlength: [200, "Deduplication key cannot exceed 200 characters"],
    },
    read: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    occurredAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: "notifications",
  }
);

notificationSchema.index({ owner: 1, read: 1, occurredAt: -1 });
notificationSchema.index({ owner: 1, reminder: 1 });
notificationSchema.index({ owner: 1, application: 1 });
notificationSchema.index({ owner: 1, interview: 1 });
notificationSchema.index(
  { owner: 1, deduplicationKey: 1 },
  { unique: true, name: "unique_owner_notification_dedup_key" }
);

const Notification =
  mongoose.models.Notification || mongoose.model("Notification", notificationSchema);

module.exports = {
  Notification,
  NOTIFICATION_KINDS,
};

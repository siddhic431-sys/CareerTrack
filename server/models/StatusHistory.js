const mongoose = require("mongoose");
const { APPLICATION_STATUSES } = require("./JobApplication");

const HISTORY_SOURCES = Object.freeze([
  "created",
  "edit",
  "kanban",
  "status_api",
  "baseline",
]);

const statusHistorySchema = new mongoose.Schema(
  {
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobApplication",
      required: [true, "Application reference is required"],
      index: true,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Owner reference is required"],
      index: true,
    },
    fromStatus: {
      type: String,
      enum: {
        values: [...APPLICATION_STATUSES, null],
        message: "{VALUE} is not a valid previous status",
      },
      default: null,
    },
    toStatus: {
      type: String,
      enum: {
        values: APPLICATION_STATUSES,
        message: "{VALUE} is not a valid target status",
      },
      required: [true, "Target status is required"],
    },
    source: {
      type: String,
      enum: {
        values: HISTORY_SOURCES,
        message: "{VALUE} is not a valid history source",
      },
      required: true,
    },
    isBaseline: {
      type: Boolean,
      default: false,
    },
    transitionedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    collection: "status_history",
    versionKey: false,
  }
);

statusHistorySchema.index({ owner: 1, application: 1, transitionedAt: -1, _id: -1 });
statusHistorySchema.index({ owner: 1, transitionedAt: -1 });

const StatusHistory =
  mongoose.models.StatusHistory ||
  mongoose.model("StatusHistory", statusHistorySchema);

module.exports = {
  StatusHistory,
  HISTORY_SOURCES,
};

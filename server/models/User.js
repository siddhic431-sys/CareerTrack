const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { isValidTimeZone } = require("../utils/timezone");

const BCRYPT_SALT_ROUNDS = 12;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const EXPERIENCE_LEVELS = Object.freeze(["", "Intern", "Entry", "Mid", "Senior", "Lead", "Executive"]);
const AVATAR_COLORS = Object.freeze(["indigo", "violet", "blue", "emerald", "teal", "amber", "rose", "slate"]);
const WORK_MODE_OPTIONS = Object.freeze(["Remote", "Hybrid", "Onsite"]);
const EMPLOYMENT_TYPE_OPTIONS = Object.freeze(["Full-time", "Part-time", "Contract", "Internship", "Freelance"]);
const TIME_FORMATS = Object.freeze(["12h", "24h"]);
const DATE_FORMATS = Object.freeze(["MMM d, yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"]);
const APPEARANCE_MODES = Object.freeze(["light", "dark", "system"]);
const PREP_LEAD_OPTIONS = Object.freeze([360, 720, 1440, 2880, 4320]); // 6h, 12h, 24h, 48h, 72h
const REMINDER_LEAD_OPTIONS = Object.freeze([15, 30, 60, 120, 180]); // 15m, 30m, 1h, 2h, 3h

const isValidHttpUrl = (value) => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const stripSensitiveFields = (_doc, ret) => {
  delete ret.password;
  delete ret.__v;
  return ret;
};

const DEFAULT_NOTIFICATION_PREFS = Object.freeze({
  applicationFollowUps: true,
  interviewPrep: true,
  interviewReminders: true,
  customReminders: true,
  interviewPrepLeadMinutes: 1440,
  interviewReminderLeadMinutes: 60,
});

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
      maxlength: [80, "Name cannot exceed 80 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: [254, "Email cannot exceed 254 characters"],
      validate: {
        validator: (value) => EMAIL_REGEX.test(value),
        message: "Please provide a valid email address",
      },
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      validate: {
        validator: (value) =>
          typeof value === "string" && Buffer.byteLength(value, "utf8") <= 72,
        message: "Password cannot exceed 72 bytes",
      },
      select: false,
    },
    // Server-side token invalidation version; bumped on password change / revoke-all
    authVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Profile fields (all optional with safe defaults for existing accounts)
    headline: { type: String, trim: true, default: "", maxlength: 120 },
    bio: { type: String, trim: true, default: "", maxlength: 1000 },
    location: { type: String, trim: true, default: "", maxlength: 120 },
    targetJobTitle: { type: String, trim: true, default: "", maxlength: 120 },
    experienceLevel: { type: String, enum: EXPERIENCE_LEVELS, default: "" },
    linkedinUrl: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2048,
      validate: { validator: isValidHttpUrl, message: "LinkedIn URL must start with http:// or https://" },
    },
    githubUrl: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2048,
      validate: { validator: isValidHttpUrl, message: "GitHub URL must start with http:// or https://" },
    },
    portfolioUrl: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2048,
      validate: { validator: isValidHttpUrl, message: "Portfolio URL must start with http:// or https://" },
    },
    avatarColor: { type: String, enum: AVATAR_COLORS, default: "indigo" },

    // Single source of truth for weekly application target (reused by Dashboard & Analytics)
    weeklyGoal: {
      type: Number,
      default: 10,
      min: [1, "Weekly goal must be at least 1"],
      max: [100, "Weekly goal cannot exceed 100"],
      validate: {
        validator: Number.isInteger,
        message: "Weekly goal must be a whole number",
      },
    },
    // Career preferences
    targetRoles: { type: [String], default: [] },
    preferredIndustries: { type: [String], default: [] },
    preferredLocations: { type: [String], default: [] },
    preferredWorkModes: { type: [String], default: [] },
    preferredEmploymentTypes: { type: [String], default: [] },

    // Regional & display preferences
    timezone: {
      type: String,
      trim: true,
      default: "UTC",
      maxlength: 64,
      validate: { validator: isValidTimeZone, message: "Invalid IANA timezone identifier" },
    },
    timeFormat: { type: String, enum: TIME_FORMATS, default: "12h" },
    dateFormat: { type: String, enum: DATE_FORMATS, default: "MMM d, yyyy" },
    appearance: { type: String, enum: APPEARANCE_MODES, default: "system" },

    // In-app notification delivery preferences (never delete reminder records)
    notificationPreferences: {
      applicationFollowUps: { type: Boolean, default: true },
      interviewPrep: { type: Boolean, default: true },
      interviewReminders: { type: Boolean, default: true },
      customReminders: { type: Boolean, default: true },
      interviewPrepLeadMinutes: { type: Number, enum: PREP_LEAD_OPTIONS, default: 1440 },
      interviewReminderLeadMinutes: { type: Number, enum: REMINDER_LEAD_OPTIONS, default: 60 },
    },
  },
  {
    timestamps: true,
    collection: "users",
    toJSON: { transform: stripSensitiveFields },
    toObject: { transform: stripSensitiveFields },
  }
);

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, BCRYPT_SALT_ROUNDS);
});

userSchema.methods.comparePassword = function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.toSafeObject = function () {
  const np = this.notificationPreferences || {};
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    headline: this.headline || "",
    bio: this.bio || "",
    location: this.location || "",
    targetJobTitle: this.targetJobTitle || "",
    experienceLevel: this.experienceLevel || "",
    linkedinUrl: this.linkedinUrl || "",
    githubUrl: this.githubUrl || "",
    portfolioUrl: this.portfolioUrl || "",
    avatarColor: AVATAR_COLORS.includes(this.avatarColor) ? this.avatarColor : "indigo",
    weeklyGoal: typeof this.weeklyGoal === "number" ? this.weeklyGoal : 10,
    targetRoles: Array.isArray(this.targetRoles) ? this.targetRoles : [],
    preferredIndustries: Array.isArray(this.preferredIndustries) ? this.preferredIndustries : [],
    preferredLocations: Array.isArray(this.preferredLocations) ? this.preferredLocations : [],
    preferredWorkModes: Array.isArray(this.preferredWorkModes) ? this.preferredWorkModes : [],
    preferredEmploymentTypes: Array.isArray(this.preferredEmploymentTypes)
      ? this.preferredEmploymentTypes
      : [],
    timezone: this.timezone && isValidTimeZone(this.timezone) ? this.timezone : "UTC",
    timeFormat: TIME_FORMATS.includes(this.timeFormat) ? this.timeFormat : "12h",
    dateFormat: DATE_FORMATS.includes(this.dateFormat) ? this.dateFormat : "MMM d, yyyy",
    appearance: APPEARANCE_MODES.includes(this.appearance) ? this.appearance : "system",
    notificationPreferences: {
      applicationFollowUps:
        typeof np.applicationFollowUps === "boolean" ? np.applicationFollowUps : true,
      interviewPrep: typeof np.interviewPrep === "boolean" ? np.interviewPrep : true,
      interviewReminders: typeof np.interviewReminders === "boolean" ? np.interviewReminders : true,
      customReminders: typeof np.customReminders === "boolean" ? np.customReminders : true,
      interviewPrepLeadMinutes: PREP_LEAD_OPTIONS.includes(np.interviewPrepLeadMinutes)
        ? np.interviewPrepLeadMinutes
        : 1440,
      interviewReminderLeadMinutes: REMINDER_LEAD_OPTIONS.includes(np.interviewReminderLeadMinutes)
        ? np.interviewReminderLeadMinutes
        : 60,
    },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const User = mongoose.models.User || mongoose.model("User", userSchema);

module.exports = {
  User,
  EXPERIENCE_LEVELS,
  AVATAR_COLORS,
  WORK_MODE_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  TIME_FORMATS,
  DATE_FORMATS,
  APPEARANCE_MODES,
  PREP_LEAD_OPTIONS,
  REMINDER_LEAD_OPTIONS,
  DEFAULT_NOTIFICATION_PREFS,
};

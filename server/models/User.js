const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const BCRYPT_SALT_ROUNDS = 12;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const stripSensitiveFields = (_doc, ret) => {
  delete ret.password;
  delete ret.__v;
  return ret;
};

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
  },
  {
    timestamps: true,
    collection: "users",
    toJSON: { transform: stripSensitiveFields },
    toObject: { transform: stripSensitiveFields },
  }
);

// Hash password whenever created or modified (Mongoose 9 async hook style)
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, BCRYPT_SALT_ROUNDS);
});

/**
 * Compares a plaintext candidate password against the stored bcrypt hash.
 */
userSchema.methods.comparePassword = function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

/**
 * Returns a consistent, safe user representation without password or internals.
 */
userSchema.methods.toSafeObject = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    weeklyGoal: typeof this.weeklyGoal === "number" ? this.weeklyGoal : 10,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

// Prevent OverwriteModelError during dev/watch/test reloads
const User = mongoose.models.User || mongoose.model("User", userSchema);

module.exports = {
  User,
};

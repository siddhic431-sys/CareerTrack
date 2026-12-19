const mongoose = require("mongoose");

const READY_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

let listenersRegistered = false;

/**
 * Validates MONGO_URI without ever logging or returning the raw URI or credentials.
 */
const validateMongoUri = (uri) => {
  if (!uri || typeof uri !== "string" || !uri.trim()) {
    throw new Error("MONGO_URI is missing. Set it in server/.env (see server/.env.example).");
  }

  const trimmed = uri.trim();
  const schemeMatch = trimmed.match(/^(mongodb(?:\+srv)?):\/\/(.+)$/);
  if (!schemeMatch) {
    throw new Error("MONGO_URI must start with mongodb:// or mongodb+srv://.");
  }

  const rest = schemeMatch[2];
  const queryIndex = rest.indexOf("?");
  const beforeQuery = queryIndex >= 0 ? rest.slice(0, queryIndex) : rest;
  const atIndex = beforeQuery.lastIndexOf("@");

  if (atIndex !== -1) {
    const credentials = beforeQuery.slice(0, atIndex);
    if (credentials.includes("<") || credentials.includes(">")) {
      throw new Error(
        "MONGO_URI contains literal '<' or '>' characters in the credentials section. Remove the placeholder angle brackets around your username/password in server/.env."
      );
    }

    const colonIndex = credentials.indexOf(":");
    if (colonIndex === -1 || colonIndex === credentials.length - 1) {
      throw new Error("MONGO_URI credentials appear incomplete (expected username:password).");
    }
  }

  const hostAndPath = atIndex !== -1 ? beforeQuery.slice(atIndex + 1) : beforeQuery;
  const slashIndex = hostAndPath.indexOf("/");
  const dbName = slashIndex !== -1 ? hostAndPath.slice(slashIndex + 1).trim() : "";

  if (!dbName) {
    console.warn(
      "Warning: MONGO_URI does not specify a database name. Mongoose will default to 'test' (recommended: add '/careertrack' before '?')."
    );
  } else {
    let decodedDbName = dbName;
    try {
      decodedDbName = decodeURIComponent(dbName);
    } catch (_e) {
      throw new Error("MONGO_URI database name contains malformed URL encoding.");
    }

    const forbiddenDbChars = /[/\\."$*<>:|?\s\0]/;
    if (forbiddenDbChars.test(decodedDbName)) {
      throw new Error(
        `Invalid MongoDB database name "${decodedDbName}" in MONGO_URI. Database names cannot contain '/', '\\', '.', '"', '$', '*', '<', '>', ':', '|', '?', spaces, or null characters.`
      );
    }

    if (Buffer.byteLength(decodedDbName, "utf8") > 63) {
      throw new Error(
        "Invalid MongoDB database name in MONGO_URI. Database names must be 63 bytes or fewer."
      );
    }
  }

  return trimmed;
};

/**
 * Registers Mongoose connection lifecycle listeners once.
 */
const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on("error", (err) => {
    console.error("MongoDB runtime error:", err.message);
  });

  mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected.");
  });

  mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected.");
  });
};

/**
 * Connects to MongoDB Atlas using validated MONGO_URI.
 */
const connectDB = async () => {
  try {
    const uri = validateMongoUri(process.env.MONGO_URI);
    registerConnectionListeners();

    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
    });

    console.log(
      `MongoDB connected successfully (database: ${conn.connection.name}, host: ${conn.connection.host})`
    );
    return conn;
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    throw error;
  }
};

/**
 * Closes the active MongoDB connection cleanly.
 */
const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.log("MongoDB connection closed.");
  }
};

/**
 * Returns safe MongoDB connection status for health checks.
 */
const getDbStatus = () => {
  const readyState = mongoose.connection.readyState;
  return {
    status: READY_STATES[readyState] || "unknown",
    readyState,
    name: readyState === 1 ? mongoose.connection.name : null,
  };
};

module.exports = {
  connectDB,
  disconnectDB,
  getDbStatus,
  validateMongoUri,
};

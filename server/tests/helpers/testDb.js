const crypto = require("node:crypto");
const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const TEST_JWT_SECRET = "local-isolated-test-only-jwt-secret-min-32-chars-2026";

/**
 * Validates that a MongoDB URI points strictly to a loopback host (fail-closed safety guard).
 * Never logs credentials.
 */
const assertLoopbackUri = (uri) => {
  if (typeof uri !== "string" || !uri.trim()) {
    throw new Error("Test database URI is empty. Refusing to connect.");
  }
  const normalized = uri.trim();
  const match = normalized.match(/^mongodb:\/\/(?:[^@/]+@)?([^/?]+)/i);
  if (!match) {
    throw new Error("TEST_MONGO_URI must use mongodb:// pointing strictly to a loopback host.");
  }
  const hostEntries = match[1].split(",");
  for (const entry of hostEntries) {
    const cleanHost = entry.startsWith("[")
      ? entry.slice(1, entry.indexOf("]"))
      : entry.split(":")[0];
    if (!LOOPBACK_HOSTS.has(cleanHost.toLowerCase())) {
      throw new Error(
        `Refusing non-loopback test database host "${cleanHost}". Automated tests must never connect to remote or Atlas databases.`
      );
    }
  }
};

const initAllModels = async () => {
  const { User } = require("../../models/User");
  const { RefreshSession } = require("../../models/RefreshSession");
  const { JobApplication } = require("../../models/JobApplication");
  const { StatusHistory } = require("../../models/StatusHistory");
  const { Interview } = require("../../models/Interview");
  const { Reminder } = require("../../models/Reminder");
  const { Notification } = require("../../models/Notification");
  const { Resume } = require("../../models/Resume");
  const { ResumeFile } = require("../../models/ResumeFile");
  const { ResumeQuota } = require("../../models/ResumeQuota");
  const { ResumeAnalysis } = require("../../models/ResumeAnalysis");
  const { AnalysisQuota } = require("../../models/AnalysisQuota");

  await Promise.all([
    User.init(),
    RefreshSession.init(),
    JobApplication.init(),
    StatusHistory.init(),
    Interview.init(),
    Reminder.init(),
    Notification.init(),
    Resume.init(),
    ResumeFile.init(),
    ResumeQuota.init(),
    ResumeAnalysis.init(),
    AnalysisQuota.init(),
  ]);
};

/**
 * Connects Mongoose to an isolated, loopback-only single-node replica set database.
 * NEVER reads MONGO_URI from server/.env and NEVER falls back to Atlas.
 *
 * Returns an async teardown function that drops the isolated test DB, closes Mongoose,
 * and stops MongoMemoryReplSet (if started by this helper).
 */
const connectIsolatedTestDb = async (suiteName = "suite") => {
  const safeSuite = String(suiteName).replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 16) || "suite";
  const dbName = `careertrack_test_${safeSuite}_${crypto.randomBytes(4).toString("hex")}`;

  // Ensure deterministic test-only JWT_SECRET without ever reading or mutating server/.env
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
    process.env.JWT_SECRET = TEST_JWT_SECRET;
  }

  let replSet = null;
  let targetUri;

  if (process.env.TEST_MONGO_URI && process.env.TEST_MONGO_URI.trim()) {
    const baseUri = process.env.TEST_MONGO_URI.trim();
    assertLoopbackUri(baseUri);
    const [prefix, query] = baseUri.split("?");
    const rootPrefix = prefix.replace(/\/[^/]*$/, "");
    targetUri = `${rootPrefix}/${dbName}${query ? `?${query}` : ""}`;
  } else {
    replSet = await MongoMemoryReplSet.create({
      instanceOpts: [{ ip: "127.0.0.1" }],
      replSet: {
        count: 1,
        dbName,
        storageEngine: "wiredTiger",
      },
    });
    targetUri = replSet.getUri(dbName);
    assertLoopbackUri(targetUri);
  }

  await mongoose.connect(targetUri, {
    dbName,
    serverSelectionTimeoutMS: 15000,
  });

  // Fail-closed runtime verification after connection
  const connectedHost = String(mongoose.connection.host || "").toLowerCase();
  const connectedDb = String(mongoose.connection.name || "");
  if (!LOOPBACK_HOSTS.has(connectedHost) || !connectedDb.startsWith("careertrack_test_")) {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
    throw new Error(
      `Test DB isolation guard failed (host=${connectedHost}, db=${connectedDb}). Aborting.`
    );
  }

  await initAllModels();

  return async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name.startsWith("careertrack_test_")) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
      if (replSet) {
        await replSet.stop();
      }
    }
  };
};

module.exports = {
  assertLoopbackUri,
  connectIsolatedTestDb,
  initAllModels,
};

/**
 * Dedicated isolated local MongoDB replica-set database for Step 3.11.2 Manual QA.
 *
 * - Uses the existing devDependency `mongodb-memory-server` (WiredTiger single-node replica set).
 * - Supports multi-document ACID transactions (required for Kanban, Interviews, Reminders, Resumes & Analyzer).
 * - Bound strictly to loopback 127.0.0.1:27018 — NEVER exposes a network listener and NEVER touches Atlas.
 * - Automatically reuses the repo-root cached mongod binary so startup is fast & works offline.
 * - Keeps all manual QA records in memory until stopped with Ctrl+C.
 */
const fs = require("node:fs");
const path = require("node:path");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

const QA_HOST = "127.0.0.1";
const QA_PORT = 27018;
const QA_DB_NAME = "careertrack_manual_qa";
const QA_REPL_SET_NAME = "ctqa";

const resolveCachedDownloadDir = () => {
  if (process.env.MONGOMS_DOWNLOAD_DIR) return process.env.MONGOMS_DOWNLOAD_DIR;
  const repoRootCache = path.resolve(
    __dirname,
    "..",
    "..",
    "node_modules",
    ".cache",
    "mongodb-memory-server"
  );
  if (fs.existsSync(repoRootCache)) return repoRootCache;
  return undefined;
};

const startQaDb = async () => {
  const downloadDir = resolveCachedDownloadDir();
  console.log("Starting isolated local Manual QA MongoDB replica set...");
  const replSet = await MongoMemoryReplSet.create({
    binary: downloadDir ? { downloadDir } : undefined,
    instanceOpts: [{ ip: QA_HOST, port: QA_PORT }],
    replSet: {
      name: QA_REPL_SET_NAME,
      count: 1,
      dbName: QA_DB_NAME,
      storageEngine: "wiredTiger",
    },
  });

  const uri = replSet.getUri(QA_DB_NAME);
  if (!uri.startsWith(`mongodb://${QA_HOST}:${QA_PORT}/`)) {
    await replSet.stop();
    throw new Error("Safety abort: QA database URI did not bind strictly to loopback 127.0.0.1:27018.");
  }

  console.log("=========================================================");
  console.log(" CareerTrack Manual QA Database READY (Isolated Local)");
  console.log(` Host:        ${QA_HOST}:${QA_PORT}`);
  console.log(` Database:    ${QA_DB_NAME}`);
  console.log(` ReplicaSet:  ${QA_REPL_SET_NAME} (WiredTiger, transactions enabled)`);
  console.log(" Atlas:       DISABLED / NEVER CONTACTED");
  console.log(" Persistence: Kept in memory until Ctrl+C");
  console.log("=========================================================");
  console.log("Keep this terminal open while running Manual QA. Press Ctrl+C to stop and discard QA data.");

  const shutdown = async (signal) => {
    console.log(`\nReceived ${signal}. Stopping isolated Manual QA database...`);
    try {
      await replSet.stop();
      console.log("Isolated Manual QA database stopped and cleaned up.");
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
};

startQaDb().catch((err) => {
  console.error("Failed to start Manual QA database:", err.message);
  process.exit(1);
});

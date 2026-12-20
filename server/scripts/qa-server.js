/**
 * Isolated Manual QA Backend Launcher for Step 3.11.2.
 *
 * Safeguards:
 * - Explicitly sets process-level MONGO_URI to loopback 127.0.0.1:27018/careertrack_manual_qa
 *   BEFORE loading dotenv / server.js, so server/.env MONGO_URI is NEVER used.
 * - Fails closed if MONGO_URI is non-loopback or connected database is not careertrack_manual_qa.
 * - Uses an ephemeral random JWT_SECRET generated only in memory (never printed, never saved).
 * - Initializes all CareerTrack Mongoose model indexes for transactions & uniqueness constraints.
 */
const crypto = require("node:crypto");
const net = require("node:net");
const mongoose = require("mongoose");
const { assertLoopbackUri, initAllModels } = require("../tests/helpers/testDb");

const QA_HOST = "127.0.0.1";
const QA_DB_PORT = 27018;
const QA_DB_NAME = "careertrack_manual_qa";
const QA_REPL_SET_NAME = "ctqa";
const QA_MONGO_URI = `mongodb://${QA_HOST}:${QA_DB_PORT}/${QA_DB_NAME}?replicaSet=${QA_REPL_SET_NAME}`;

// Override process environment BEFORE dotenv runs inside server.js (never modifies server/.env)
process.env.MONGO_URI = QA_MONGO_URI;
process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
process.env.NODE_ENV = "development";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.PORT = "5000";
process.env.HOST = "127.0.0.1";
process.env.TRUST_PROXY = "0";
process.env.ACCESS_TOKEN_EXPIRES_IN = "15m";
process.env.REFRESH_TOKEN_DAYS = "7";

const verifyPortOpen = (host, port, timeoutMs = 1500) =>
  new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });

const main = async () => {
  assertLoopbackUri(process.env.MONGO_URI);

  const dbReachable = await verifyPortOpen(QA_HOST, QA_DB_PORT);
  if (!dbReachable) {
    console.error(
      `Manual QA database is NOT running on ${QA_HOST}:${QA_DB_PORT}.\n` +
        "Start it first in Terminal 1:\n" +
        "  node server/scripts/qa-db.js\n" +
        "(Refusing to fall back to Atlas or server/.env.)"
    );
    process.exit(1);
  }

  const { startServer } = require("../server");
  const httpServer = await startServer();

  // Fail-closed runtime assertion immediately after Mongoose connects
  const connectedHost = String(mongoose.connection.host || "").toLowerCase();
  const connectedDb = String(mongoose.connection.name || "");
  if (!["127.0.0.1", "localhost", "::1"].includes(connectedHost) || connectedDb !== QA_DB_NAME) {
    console.error(
      `SAFETY ABORT: Unexpected DB connection (host=${connectedHost}, db=${connectedDb}). Shutting down.`
    );
    httpServer.close();
    await mongoose.disconnect();
    process.exit(1);
  }

  await initAllModels();

  console.log("=========================================================");
  console.log(" CareerTrack Manual QA Backend READY (Isolated Mode)");
  console.log(" API URL:     http://127.0.0.1:5000");
  console.log(` DB Host:     ${connectedHost}:${QA_DB_PORT}`);
  console.log(` Database:    ${connectedDb}`);
  console.log(" Atlas:       BLOCKED (server/.env MONGO_URI overridden)");
  console.log(" Models:      All indexes initialized");
  console.log("=========================================================");
};

main().catch((err) => {
  console.error("Failed to start Manual QA backend:", err.message);
  process.exit(1);
});

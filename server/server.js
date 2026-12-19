const express = require("express");
const cors = require("cors");
require("dotenv").config();

const { connectDB, disconnectDB, getDbStatus } = require("./config/db");
const { getJwtConfig } = require("./config/auth");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const applicationRoutes = require("./routes/applicationRoutes");
const authRoutes = require("./routes/authRoutes");

const app = express();
app.disable("x-powered-by");

// Configure allowed CORS origins from CLIENT_URL (comma-separated for multiple origins)
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (e.g., curl, Postman, server-to-server) with no Origin header
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    const corsError = new Error(`Origin ${origin} is not allowed by CORS`);
    corsError.statusCode = 403;
    return callback(corsError);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

// Existing root route
app.get("/", (req, res) => {
  res.status(200).json({
    message: "Welcome to CareerTrack API!",
    status: "Server is running successfully",
  });
});

// Database & server health-check endpoint
app.get("/api/health", (req, res) => {
  const database = getDbStatus();
  const isHealthy = database.readyState === 1;

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "ok" : "degraded",
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    database: {
      status: database.status,
      name: database.name,
    },
  });
});

// Authentication API routes
app.use("/api/auth", authRoutes);

// Application CRUD API routes
app.use("/api/applications", applicationRoutes);

// 404 & centralized error handling (must be registered after all routes)
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 5000;
let server;
let isShuttingDown = false;

const shutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\nReceived ${signal}. Shutting down gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out. Forcing exit.");
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.log("HTTP server closed.");
    }
    await disconnectDB();
    process.exit(exitCode);
  } catch (error) {
    console.error("Error during shutdown:", error.message);
    process.exit(1);
  }
};

process.on("SIGINT", () => shutdown("SIGINT", 0));
process.on("SIGTERM", () => shutdown("SIGTERM", 0));
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason instanceof Error ? reason.message : reason);
  shutdown("unhandledRejection", 1);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error.message);
  shutdown("uncaughtException", 1);
});

const startServer = async () => {
  try {
    // Validate required JWT configuration before accepting requests
    getJwtConfig();
    await connectDB();

    server = app.listen(PORT, () => {
      console.log(
        `Server running on port ${PORT} (env: ${process.env.NODE_ENV || "development"})`
      );
    });
  } catch (error) {
    console.error("Server startup aborted:", error.message);
    process.exit(1);
  }
};

startServer();

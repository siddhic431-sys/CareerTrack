const cookieParser = require("cookie-parser");
const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
require("dotenv").config();

const { getJwtConfig } = require("./config/auth");
const { connectDB, disconnectDB, getDbStatus } = require("./config/db");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const {
  apiRateLimiter,
  createCsrfProtection,
  noStoreCache,
  preventNoSqlInjection,
} = require("./middleware/securityMiddleware");
const applicationRoutes = require("./routes/applicationRoutes");
const authRoutes = require("./routes/authRoutes");

const getAllowedOrigins = () =>
  (process.env.CLIENT_URL || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

/**
 * Builds the Express app instance (exported separately for automated testing).
 */
const createApp = () => {
  const app = express();
  app.disable("x-powered-by");

  // Only trust a single reverse proxy when explicitly opted in via TRUST_PROXY=1
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);

  const allowedOrigins = getAllowedOrigins();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" },
    })
  );

  const corsOptions = {
    origin: (origin, callback) => {
      // Allow non-browser requests (e.g., curl, health checks) with no Origin header
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const corsError = new Error(`Origin ${origin} is not allowed by CORS`);
      corsError.statusCode = 403;
      return callback(corsError);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
  };

  app.use(cors(corsOptions));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(preventNoSqlInjection);

  // Public root route
  app.get("/", (_req, res) => {
    res.status(200).json({
      message: "Welcome to CareerTrack API!",
      status: "Server is running successfully",
    });
  });

  // Database & server health-check endpoint
  app.get("/api/health", (_req, res) => {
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

  // Protect all state-changing API requests against CSRF and apply general rate limiting
  const csrfProtection = createCsrfProtection(allowedOrigins);
  app.use("/api", apiRateLimiter);
  app.use("/api/auth", noStoreCache, csrfProtection, authRoutes);
  app.use("/api/applications", noStoreCache, csrfProtection, applicationRoutes);

  // 404 & centralized error handling (must be registered after all routes)
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

const app = createApp();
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

const startServer = async () => {
  try {
    getJwtConfig();
    await connectDB();

    process.on("SIGINT", () => shutdown("SIGINT", 0));
    process.on("SIGTERM", () => shutdown("SIGTERM", 0));
    process.on("unhandledRejection", (reason) => {
      console.error(
        "Unhandled Promise Rejection:",
        reason instanceof Error ? reason.message : reason
      );
      shutdown("unhandledRejection", 1);
    });
    process.on("uncaughtException", (error) => {
      console.error("Uncaught Exception:", error.message);
      shutdown("uncaughtException", 1);
    });

    server = app.listen(PORT, () => {
      console.log(
        `Server running on port ${PORT} (env: ${process.env.NODE_ENV || "development"})`
      );
    });
    return server;
  } catch (error) {
    console.error("Server startup aborted:", error.message);
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

module.exports = {
  createApp,
  startServer,
};

const fs = require("fs");
const path = require("path");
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
const analysisRoutes = require("./routes/analysisRoutes");
const applicationRoutes = require("./routes/applicationRoutes");
const authRoutes = require("./routes/authRoutes");
const interviewRoutes = require("./routes/interviewRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const reminderRoutes = require("./routes/reminderRoutes");
const resumeRoutes = require("./routes/resumeRoutes");
const { reportRouter, exportRouter } = require("./routes/reportExportRoutes");
const { recoverStalePendingExtractions } = require("./controllers/resumeController");

const CLIENT_DIST_DIR = path.resolve(__dirname, "..", "client", "dist");

const getAllowedOrigins = () => {
  const configured = process.env.CLIENT_URL;
  if (configured && configured.trim()) {
    return configured
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter(Boolean);
  }

  // On Render, RENDER_EXTERNAL_URL is injected automatically for the single-service origin
  if (process.env.RENDER_EXTERNAL_URL && process.env.RENDER_EXTERNAL_URL.trim()) {
    return [process.env.RENDER_EXTERNAL_URL.trim().replace(/\/+$/, "")];
  }

  // Allow localhost only outside production to avoid accidental production assumptions
  if (process.env.NODE_ENV !== "production") {
    return ["http://localhost:5173"];
  }

  return [];
};

/**
 * Builds the Express app instance (exported separately for automated testing).
 */
const createApp = ({ serveClient = process.env.NODE_ENV === "production" } = {}) => {
  const app = express();
  app.disable("x-powered-by");

  const isProduction = process.env.NODE_ENV === "production";

  // Only trust a single reverse proxy when explicitly opted in via TRUST_PROXY=1
  app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);

  const allowedOrigins = getAllowedOrigins();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-site" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          fontSrc: ["'self'", "data:"],
          connectSrc: ["'self'", ...allowedOrigins],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
    })
  );

  const corsOptions = {
    origin: (origin, callback) => {
      // Allow same-origin / non-browser requests with no Origin header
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

  const shouldServeClient = serveClient && fs.existsSync(path.join(CLIENT_DIST_DIR, "index.html"));

  // Preserve JSON welcome route when running API-only (e.g., local Vite dev mode)
  if (!shouldServeClient) {
    app.get("/", (_req, res) => {
      res.status(200).json({
        message: "Welcome to CareerTrack API!",
        status: "Server is running successfully",
      });
    });
  }

  // Hosting health-check endpoint (omit internal DB name in production)
  app.get("/api/health", (_req, res) => {
    const database = getDbStatus();
    const isHealthy = database.readyState === 1;

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? "ok" : "degraded",
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: isProduction
        ? { status: database.status }
        : { status: database.status, name: database.name },
    });
  });

  // Protect all state-changing API requests against CSRF and apply general rate limiting
  const csrfProtection = createCsrfProtection(allowedOrigins);
  app.use("/api", apiRateLimiter);
  app.use("/api/auth", noStoreCache, csrfProtection, authRoutes);
  app.use("/api/applications", noStoreCache, csrfProtection, applicationRoutes);
  app.use("/api/interviews", noStoreCache, csrfProtection, interviewRoutes);
  app.use("/api/reminders", noStoreCache, csrfProtection, reminderRoutes);
  app.use("/api/notifications", noStoreCache, csrfProtection, notificationRoutes);
  app.use("/api/resumes", noStoreCache, csrfProtection, resumeRoutes);
  app.use("/api/analyses", noStoreCache, csrfProtection, analysisRoutes);
  app.use("/api/reports", noStoreCache, csrfProtection, reportRouter);
  app.use("/api/exports", noStoreCache, csrfProtection, exportRouter);

  // Serve compiled React frontend & Express 5-safe SPA fallback (never intercepts /api routes)
  if (shouldServeClient) {
    app.use(
      express.static(CLIENT_DIST_DIR, {
        index: false,
        maxAge: "1y",
        immutable: true,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      })
    );

    app.use((req, res, next) => {
      const isRead = req.method === "GET" || req.method === "HEAD";
      const isApiPath = req.path === "/api" || req.path.startsWith("/api/");
      if (isRead && !isApiPath) {
        res.setHeader("Cache-Control", "no-cache");
        return res.sendFile(path.join(CLIENT_DIST_DIR, "index.html"), (err) => {
          if (err) next(err);
        });
      }
      return next();
    });
  }

  // 404 & centralized error handling (must be registered after all routes and SPA fallback)
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

const app = createApp();
const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || "0.0.0.0";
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
    if (process.env.NODE_ENV === "production" && getAllowedOrigins().length === 0) {
      console.warn(
        "Warning: CLIENT_URL is not set in production. Set CLIENT_URL to your deployed HTTPS origin."
      );
    }
    await connectDB();
    try {
      const recovered = await recoverStalePendingExtractions();
      if (recovered > 0) {
        console.log(`Recovered ${recovered} stale pending resume extraction(s).`);
      }
    } catch (recErr) {
      console.warn("Pending extraction recovery skipped:", recErr.message);
    }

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

    server = app.listen(PORT, HOST, () => {
      console.log(
        `Server running on ${HOST}:${PORT} (env: ${process.env.NODE_ENV || "development"})`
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

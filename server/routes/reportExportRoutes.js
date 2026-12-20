const express = require("express");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  getReportsSummary,
  previewExport,
  exportApplications,
  exportInterviews,
  exportReminders,
  exportResumes,
  exportAnalyses,
  exportAnalytics,
  exportPersonalData,
} = require("../controllers/reportExportController");

const exportRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? String(req.user.id) : ipKeyGenerator(req.ip)),
  message: {
    success: false,
    message: "Too many export requests (limit 10 per 15 minutes). Please try again later.",
  },
});

const personalDataRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? String(req.user.id) : ipKeyGenerator(req.ip)),
  message: {
    success: false,
    message: "Too many personal data export requests (limit 3 per 15 minutes). Please try again later.",
  },
});

const reportRouter = express.Router();
reportRouter.use(requireAuth);
reportRouter.get("/summary", getReportsSummary);

const exportRouter = express.Router();
exportRouter.use(requireAuth);
exportRouter.post("/preview", previewExport);
exportRouter.post("/applications", exportRateLimiter, exportApplications);
exportRouter.post("/interviews", exportRateLimiter, exportInterviews);
exportRouter.post("/reminders", exportRateLimiter, exportReminders);
exportRouter.post("/resumes", exportRateLimiter, exportResumes);
exportRouter.post("/analyses", exportRateLimiter, exportAnalyses);
exportRouter.post("/analytics", exportRateLimiter, exportAnalytics);
exportRouter.post("/personal-data", personalDataRateLimiter, exportPersonalData);

module.exports = {
  reportRouter,
  exportRouter,
};

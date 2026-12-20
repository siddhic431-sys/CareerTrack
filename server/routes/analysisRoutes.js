const express = require("express");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  createAnalysis,
  compareResumes,
  listAnalyses,
  getAnalysisSummary,
  getAnalysisById,
  deleteAnalysis,
} = require("../controllers/analysisController");

const router = express.Router();

const analysisRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? String(req.user.id) : ipKeyGenerator(req.ip)),
  message: {
    success: false,
    message: "Too many analysis requests (limit 10 per 15 minutes). Please try again later.",
  },
});

router.use(requireAuth);

router.get("/summary", getAnalysisSummary);
router.post("/compare", analysisRateLimiter, compareResumes);

router
  .route("/")
  .get(listAnalyses)
  .post(analysisRateLimiter, createAnalysis);

router
  .route("/:id")
  .get(getAnalysisById)
  .delete(deleteAnalysis);

module.exports = router;

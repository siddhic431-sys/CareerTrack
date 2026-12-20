const express = require("express");
const multer = require("multer");
const { rateLimit } = require("express-rate-limit");
const { requireAuth } = require("../middleware/authMiddleware");
const { MAX_RESUME_FILE_BYTES } = require("../models/Resume");
const {
  uploadResume,
  listResumes,
  getResumeSummary,
  getResumeById,
  getResumeText,
  downloadResume,
  updateResume,
  setDefaultResume,
  retryExtraction,
  getResumeApplications,
  deleteResume,
} = require("../controllers/resumeController");

const router = express.Router();

const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many resume upload attempts. Please try again later.",
  },
});

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RESUME_FILE_BYTES,
    files: 1,
    fields: 10,
    fieldSize: 2048,
  },
});

const handleMulterUpload = (req, res, next) => {
  uploadMiddleware.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        success: false,
        message: "File exceeds the 2 MB maximum limit.",
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message || "Invalid multipart upload.",
    });
  });
};

router.use(requireAuth);

router.get("/summary", getResumeSummary);

router
  .route("/")
  .get(listResumes)
  .post(uploadRateLimiter, handleMulterUpload, uploadResume);

router
  .route("/:id")
  .get(getResumeById)
  .patch(updateResume)
  .delete(deleteResume);

router.get("/:id/text", getResumeText);
router.get("/:id/download", downloadResume);
router.get("/:id/applications", getResumeApplications);
router.patch("/:id/default", setDefaultResume);
router.post("/:id/retry-extraction", uploadRateLimiter, retryExtraction);

module.exports = router;

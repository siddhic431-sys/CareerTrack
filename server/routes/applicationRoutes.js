const express = require("express");
const {
  createApplication,
  getApplications,
  getApplicationStats,
  getApplicationAnalytics,
  getBoard,
  getApplicationById,
  getApplicationHistoryById,
  updateApplication,
  updateApplicationStatus,
  deleteApplication,
} = require("../controllers/applicationController");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  validateObjectId,
  validateCreateApplication,
  validateUpdateApplication,
  validateStatusUpdate,
} = require("../middleware/validateApplication");

const router = express.Router();

// Protect all /api/applications routes behind JWT authentication
router.use(requireAuth);

// Register static routes BEFORE "/:id" so they are never treated as an ID param
router.get("/stats", getApplicationStats);
router.get("/analytics", getApplicationAnalytics);
router.get("/board", getBoard);

router
  .route("/")
  .get(getApplications)
  .post(validateCreateApplication, createApplication);

router.patch("/:id/status", validateObjectId, validateStatusUpdate, updateApplicationStatus);
router.get("/:id/history", validateObjectId, getApplicationHistoryById);

router
  .route("/:id")
  .get(validateObjectId, getApplicationById)
  .patch(validateObjectId, validateUpdateApplication, updateApplication)
  .delete(validateObjectId, deleteApplication);

module.exports = router;

const express = require("express");
const {
  createApplication,
  getApplications,
  getApplicationStats,
  getApplicationById,
  updateApplication,
  deleteApplication,
} = require("../controllers/applicationController");
const {
  validateObjectId,
  validateCreateApplication,
  validateUpdateApplication,
} = require("../middleware/validateApplication");

const router = express.Router();

// Register static route BEFORE "/:id" so "stats" is never treated as an ID param
router.get("/stats", getApplicationStats);

router
  .route("/")
  .get(getApplications)
  .post(validateCreateApplication, createApplication);

router
  .route("/:id")
  .get(validateObjectId, getApplicationById)
  .patch(validateObjectId, validateUpdateApplication, updateApplication)
  .delete(validateObjectId, deleteApplication);

module.exports = router;

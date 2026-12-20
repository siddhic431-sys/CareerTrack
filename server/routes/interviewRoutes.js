const express = require("express");
const {
  getInterviews,
  createInterview,
  getInterviewById,
  updateInterview,
  deleteInterview,
} = require("../controllers/interviewController");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  validateInterviewId,
  validateCreateInterview,
  validateUpdateInterview,
} = require("../middleware/validateInterview");

const router = express.Router();

router.use(requireAuth);

router
  .route("/")
  .get(getInterviews)
  .post(validateCreateInterview, createInterview);

router
  .route("/:id")
  .get(validateInterviewId, getInterviewById)
  .patch(validateInterviewId, validateUpdateInterview, updateInterview)
  .delete(validateInterviewId, deleteInterview);

module.exports = router;

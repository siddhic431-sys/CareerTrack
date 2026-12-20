const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  validateCreateReminder,
  validateReminderIdParam,
  validateUpdateReminder,
  validateCompleteReminder,
  validateSnoozeReminder,
} = require("../middleware/validateReminder");
const {
  getReminders,
  getRemindersSummary,
  createReminder,
  getReminderById,
  updateReminder,
  transitionReminderLifecycle,
  snoozeReminder,
  deleteReminder,
  reconcileUserReminders,
} = require("../controllers/reminderController");

const router = express.Router();

router.use(requireAuth);

router.get("/summary", getRemindersSummary);
router.post("/reconcile", reconcileUserReminders);

router
  .route("/")
  .get(getReminders)
  .post(validateCreateReminder, createReminder);

router
  .route("/:id")
  .all(validateReminderIdParam)
  .get(getReminderById)
  .patch(validateUpdateReminder, updateReminder)
  .delete(deleteReminder);

router.patch("/:id/complete", validateReminderIdParam, validateCompleteReminder, transitionReminderLifecycle);
router.patch("/:id/snooze", validateReminderIdParam, validateSnoozeReminder, snoozeReminder);

module.exports = router;

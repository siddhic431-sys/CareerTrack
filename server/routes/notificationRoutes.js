const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const { validateNotificationIdParam } = require("../middleware/validateReminder");
const {
  getNotifications,
  reconcileNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} = require("../controllers/notificationController");

const router = express.Router();

router.use(requireAuth);

router.get("/", getNotifications);
router.post("/reconcile", reconcileNotifications);
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", validateNotificationIdParam, markNotificationRead);

module.exports = router;

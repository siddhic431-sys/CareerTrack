const { Notification } = require("../models/Notification");
const { reconcileDueNotificationsForUser } = require("../utils/reminders");

const MAX_NOTIFICATIONS = 50;

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * GET /api/notifications
 * Returns bounded list of recent owner-scoped notifications + global unread count (no hidden writes).
 */
const getNotifications = async (req, res) => {
  const limitRaw = req.query.limit;
  let limit = 25;
  if (limitRaw !== undefined && limitRaw !== "") {
    if (typeof limitRaw !== "string" || !/^\d+$/.test(limitRaw.trim())) {
      throw createHttpError(400, "Invalid limit parameter");
    }
    const parsed = Number.parseInt(limitRaw.trim(), 10);
    if (parsed < 1 || parsed > MAX_NOTIFICATIONS) {
      throw createHttpError(400, `limit must be between 1 and ${MAX_NOTIFICATIONS}`);
    }
    limit = parsed;
  }

  const [items, unreadCount] = await Promise.all([
    Notification.find({ owner: req.user.id })
      .sort({ occurredAt: -1, _id: -1 })
      .limit(limit)
      .lean(),
    Notification.countDocuments({ owner: req.user.id, read: false }),
  ]);

  return res.status(200).json({
    success: true,
    data: {
      items,
      unreadCount,
    },
  });
};

/**
 * POST /api/notifications/reconcile
 * Explicit, idempotent endpoint to generate due in-app notifications & apply 90-day retention.
 */
const reconcileNotifications = async (req, res) => {
  const stats = await reconcileDueNotificationsForUser(req.user.id, new Date());
  const unreadCount = await Notification.countDocuments({ owner: req.user.id, read: false });

  return res.status(200).json({
    success: true,
    data: {
      ...stats,
      unreadCount,
    },
  });
};

/**
 * PATCH /api/notifications/:id/read
 */
const markNotificationRead = async (req, res) => {
  const updated = await Notification.findOneAndUpdate(
    { _id: req.params.id, owner: req.user.id },
    { $set: { read: true, readAt: new Date() } },
    { returnDocument: "after" }
  ).lean();

  if (!updated) throw createHttpError(404, "Notification not found");

  const unreadCount = await Notification.countDocuments({ owner: req.user.id, read: false });
  return res.status(200).json({
    success: true,
    data: { notification: updated, unreadCount },
  });
};

/**
 * PATCH /api/notifications/read-all
 */
const markAllNotificationsRead = async (req, res) => {
  const result = await Notification.updateMany(
    { owner: req.user.id, read: false },
    { $set: { read: true, readAt: new Date() } }
  );

  return res.status(200).json({
    success: true,
    message: "All notifications marked as read",
    data: { modifiedCount: result.modifiedCount || 0, unreadCount: 0 },
  });
};

module.exports = {
  getNotifications,
  reconcileNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};

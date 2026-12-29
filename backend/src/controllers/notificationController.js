const Notification = require('../models/Notification');
const { successResponse, errorResponse } = require('../utils/response');

const getNotifications = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 25, 100);
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ userId: req.user._id })
        .sort({ createdAt: -1 })
        .limit(limit),
      Notification.countDocuments({ userId: req.user._id, isRead: false })
    ]);

    return successResponse(
      res,
      { notifications, unreadCount },
      'Notifications retrieved successfully'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to fetch notifications', 500);
  }
};

const markNotificationRead = async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { isRead: true },
      { new: true }
    );

    if (!notification) {
      return errorResponse(res, 'Notification not found', 404);
    }

    const unreadCount = await Notification.countDocuments({ userId: req.user._id, isRead: false });
    return successResponse(res, { notification, unreadCount }, 'Notification marked as read');
  } catch (err) {
    return errorResponse(res, 'Failed to update notification', 500);
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { userId: req.user._id, isRead: false },
      { isRead: true }
    );

    return successResponse(res, null, 'All notifications marked as read');
  } catch (err) {
    return errorResponse(res, 'Failed to mark notifications as read', 500);
  }
};

module.exports = {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead
};

const Notification = require('../models/Notification');
const { runAlertScans } = require('../jobs/alertJob');
const { successResponse, errorResponse } = require('../utils/response');

const getAlerts = async (req, res) => {
  try {
    const { type, isDismissed } = req.query;
    const allowedTypes = ['expiring', 'low_stock'];
    const filter = {
      userId: req.user._id,
      category: 'alert',
      type: type && allowedTypes.includes(type) ? type : { $in: allowedTypes }
    };

    if (type && !allowedTypes.includes(type)) {
      return successResponse(res, [], 'Alerts retrieved');
    }
    if (isDismissed !== undefined) {
      filter.isRead = isDismissed === 'true';
    } else {
      filter.isRead = false;
    }

    const alerts = await Notification.find(filter)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm unit')
      .sort({ createdAt: -1 });

    // Expose isDismissed alias alongside isRead for UI compatibility
    const mapped = alerts.map(a => {
      const obj = a.toObject();
      obj.isDismissed = obj.isRead;
      return obj;
    });

    return successResponse(res, mapped, 'Alerts retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch alerts', 500);
  }
};

const dismissAlert = async (req, res) => {
  try {
    const existing = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { isRead: true },
      { new: true }
    );
    if (!existing) {
      return errorResponse(res, 'Alert not found', 404);
    }

    const obj = existing.toObject();
    obj.isDismissed = obj.isRead;
    return successResponse(res, obj, 'Alert dismissed');
  } catch (err) {
    return errorResponse(res, 'Failed to dismiss alert', 500);
  }
};

const triggerAlertScan = async (req, res) => {
  try {
    const count = await runAlertScans();
    return successResponse(res, { newAlertsGenerated: count }, 'Daily alert scan completed');
  } catch (err) {
    return errorResponse(res, 'Failed to run alert scan', 500);
  }
};

module.exports = {
  getAlerts,
  dismissAlert,
  triggerAlertScan
};

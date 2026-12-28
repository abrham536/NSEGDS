const User = require('../models/User');
const Notification = require('../models/Notification');

const ROLE_QUERY_MAP = {
  admin: ['admin', 'SYSTEM_ADMIN'],
  zone_officer: ['zone_officer', 'ZONE_EXPERT'],
  woreda_officer: ['woreda_officer', 'WOREDA_OFFICER'],
  kebele_officer: ['kebele_officer', 'KEBELE_OFFICER'],
  distributer: ['distributer', 'DISTRIBUTER', 'STOREKEEPER', 'store_manager']
};

const expandRoles = (roles = []) => {
  const expanded = new Set();
  roles.forEach(r => {
    const key = String(r).trim().toLowerCase();
    const mapped = ROLE_QUERY_MAP[key];
    if (mapped) {
      mapped.forEach(m => expanded.add(m));
    } else {
      expanded.add(r);
    }
  });
  return Array.from(expanded);
};

/**
 * Sends in-app notifications to explicit userIds and/or active staff matching roles at locationId.
 * Supports same-day deduplication via alertDateKey (for Daily Alert Job W6).
 */
const notifyUsers = async ({
  userIds = [],
  locationId = null,
  roles = [],
  category = 'workflow',
  type,
  goodsId = null,
  message,
  refType = '',
  refId = null,
  alertDateKey = ''
}) => {
  try {
    const targetIds = new Set(userIds.filter(Boolean).map(id => id.toString()));

    if (locationId) {
      const userQuery = { locationId, status: 'active' };
      if (roles.length > 0) {
        userQuery.role = { $in: expandRoles(roles) };
      }
      const officeUsers = await User.find(userQuery, '_id').lean();
      officeUsers.forEach(u => targetIds.add(u._id.toString()));
    }

    if (targetIds.size === 0) return 0;

    let createdCount = 0;
    for (const uid of targetIds) {
      if (alertDateKey) {
        const exists = await Notification.exists({
          userId: uid,
          type,
          refId: refId || null,
          locationId: locationId || null,
          goodsId: goodsId || null,
          alertDateKey
        });
        if (exists) continue;
      }

      await Notification.create({
        userId: uid,
        category,
        type,
        locationId: locationId || null,
        goodsId: goodsId || null,
        message,
        refType,
        refId,
        alertDateKey
      });
      createdCount++;
    }

    return createdCount;
  } catch (err) {
    console.warn('[Notification] Failed to create notification:', err.message);
    return 0;
  }
};

/**
 * Marks existing unread notifications for a workflow item as read once an action is taken on it.
 */
const resolveNotificationsForRef = async ({ refType, refId, userId = null, locationId = null }) => {
  if (!refType || !refId) return 0;
  try {
    const query = { refType, refId, isRead: false };
    if (userId) query.userId = userId;
    if (locationId) query.locationId = locationId;
    const res = await Notification.updateMany(query, { isRead: true });
    return res.modifiedCount || 0;
  } catch (err) {
    console.warn('[Notification] Failed to mark notifications read:', err.message);
    return 0;
  }
};

module.exports = {
  notifyUsers,
  resolveNotificationsForRef,
  expandRoles
};

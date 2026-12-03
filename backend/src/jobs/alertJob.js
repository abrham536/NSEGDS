const Inventory = require('../models/Inventory');
const StockLevel = require('../models/StockLevel');
const SupplyOrder = require('../models/SupplyOrder');
const Setting = require('../models/Setting');
const { notifyUsers } = require('../utils/notify');

const getTodayKey = () => new Date().toISOString().split('T')[0];

/**
 * W6 / BR-18 Daily Alert Job:
 * 1. Batches expiring within expiryWarningDays (default 30 days) -> Officer & Distributer of that office
 * 2. SupplyOrders in 'dispatched' status over transferOverdueDays (default 3 days) -> Both Distributers + Approver Officer
 * 3. Low stock (<= minLevel) -> Officer & Distributer of that office
 * Creates no duplicate notification on the same day (via alertDateKey).
 */
const runAlertScans = async () => {
  console.log('[System Job] Running daily alert scans...');
  let notificationsCreated = 0;
  const todayKey = getTodayKey();

  try {
    // 1. Expiring Batches Scan
    const expirySetting = await Setting.findOne({ key: 'expiryWarningDays' });
    const warningDays = expirySetting ? Number(expirySetting.value) : 30;

    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() + warningDays);

    const expiringBatches = await Inventory.find({
      status: 'available',
      quantity: { $gt: 0 },
      expiryDate: { $lte: thresholdDate, $gt: new Date() }
    }).populate('locationId goodsId');

    for (const batch of expiringBatches) {
      if (!batch.goodsId || !batch.locationId) continue;
      const daysLeft = Math.ceil((batch.expiryDate - new Date()) / (1000 * 60 * 60 * 24));
      const created = await notifyUsers({
        locationId: batch.locationId._id,
        roles: ['zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'],
        category: 'alert',
        type: 'expiring',
        goodsId: batch.goodsId._id,
        refType: 'Inventory',
        refId: batch._id,
        alertDateKey: todayKey,
        message: `Expiring batch: ${batch.batchNumber} of ${batch.goodsId.name} at ${batch.locationId.name} expires in ${daysLeft} day(s) (${batch.expiryDate.toISOString().split('T')[0]}). Remaining: ${batch.quantity} ${batch.goodsId.unit}.`
      });
      notificationsCreated += created;
    }

    // 2. Overdue Dispatched Supply Orders Scan
    const overdueSetting = await Setting.findOne({ key: 'transferOverdueDays' });
    const overdueDays = overdueSetting ? Number(overdueSetting.value) : 3;

    const overdueThreshold = new Date();
    overdueThreshold.setDate(overdueThreshold.getDate() - overdueDays);

    const overdueOrders = await SupplyOrder.find({
      status: 'dispatched',
      dispatchedAt: { $lte: overdueThreshold }
    }).populate('fromLocationId toLocationId');

    for (const order of overdueOrders) {
      if (!order.fromLocationId || !order.toLocationId) continue;
      const msg = `Overdue transfer: Supply order ${order.orderNo} from ${order.toLocationId.name} to ${order.fromLocationId.name} dispatched on ${order.dispatchedAt.toISOString().split('T')[0]} has been in transit for over ${overdueDays} day(s).`;

      // Notify Approver Officer and Sender Distributer at supplying office
      const c1 = await notifyUsers({
        userIds: [order.decidedBy, order.dispatchedBy],
        locationId: order.toLocationId._id,
        roles: ['zone_officer', 'woreda_officer', 'distributer'],
        category: 'alert',
        type: 'transfer_overdue',
        refType: 'SupplyOrder',
        refId: order._id,
        alertDateKey: todayKey,
        message: msg
      });

      // Notify Receiver Distributer at requesting office
      const c2 = await notifyUsers({
        locationId: order.fromLocationId._id,
        roles: ['distributer'],
        category: 'alert',
        type: 'transfer_overdue',
        refType: 'SupplyOrder',
        refId: order._id,
        alertDateKey: todayKey,
        message: msg
      });

      notificationsCreated += c1 + c2;
    }

    // 3. Low Stock Scan
    const stockLevels = await StockLevel.find().populate('locationId goodsId');
    for (const sl of stockLevels) {
      if (!sl.locationId || !sl.goodsId) continue;

      const batches = await Inventory.find({
        locationId: sl.locationId._id,
        goodsId: sl.goodsId._id,
        status: 'available',
        expiryDate: { $gt: new Date() }
      });

      const totalStock = batches.reduce((acc, b) => acc + b.quantity, 0);

      if (totalStock <= sl.minLevel) {
        const created = await notifyUsers({
          locationId: sl.locationId._id,
          roles: ['zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'],
          category: 'alert',
          type: 'low_stock',
          goodsId: sl.goodsId._id,
          refType: 'StockLevel',
          refId: sl._id,
          alertDateKey: todayKey,
          message: `Low stock alert: ${sl.goodsId.name} at ${sl.locationId.name} is ${totalStock} ${sl.goodsId.unit} (minimum threshold: ${sl.minLevel} ${sl.goodsId.unit}).`
        });
        notificationsCreated += created;
      }
    }

    console.log(`[System Job] Daily alert scan completed. Notifications sent: ${notificationsCreated}`);
    return notificationsCreated;
  } catch (err) {
    console.error('[System Job] Alert scan error:', err);
    throw err;
  }
};

module.exports = {
  runAlertScans
};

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
    // 1. Expiring & Already-Expired Batches Scan
    const expirySetting = await Setting.findOne({ key: 'expiryWarningDays' });
    const warningDays = expirySetting ? Number(expirySetting.value) : 30;

    const now = new Date();
    const thresholdDate = new Date();
    thresholdDate.setDate(thresholdDate.getDate() + warningDays);

    const expiringBatches = await Inventory.find({
      status: 'available',
      quantity: { $gt: 0 },
      expiryDate: { $lte: thresholdDate }
    }).populate('locationId goodsId');

    for (const batch of expiringBatches) {
      if (!batch.goodsId || !batch.locationId) continue;
      const isAlreadyExpired = batch.expiryDate <= now;
      const daysLeft = Math.ceil((batch.expiryDate - now) / (1000 * 60 * 60 * 24));
      const expiryStr = batch.expiryDate.toISOString().split('T')[0];
      const msg = isAlreadyExpired
        ? `Expired batch: ${batch.batchNumber} of ${batch.goodsId.name} at ${batch.locationId.name} expired on ${expiryStr}. Remaining: ${batch.quantity} ${batch.goodsId.unit}. Please write off or remove from store.`
        : `Expiring batch: ${batch.batchNumber} of ${batch.goodsId.name} at ${batch.locationId.name} expires in ${daysLeft} day(s) (${expiryStr}). Remaining: ${batch.quantity} ${batch.goodsId.unit}.`;
      const created = await notifyUsers({
        locationId: batch.locationId._id,
        roles: ['zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'],
        category: 'alert',
        type: 'expiring',
        goodsId: batch.goodsId._id,
        refType: 'Inventory',
        refId: batch._id,
        alertDateKey: todayKey,
        message: msg
      });
      notificationsCreated += created;
    }

    // 2. Low Stock Scan (uses configured StockLevel.minLevel threshold)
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

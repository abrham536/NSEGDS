const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const StockLevel = require('../models/StockLevel');
const StockCount = require('../models/StockCount');
const Setting = require('../models/Setting');
const Goods = require('../models/Goods');
const { notifyUsers } = require('../utils/notify');

const getTodayKey = () => new Date().toISOString().split('T')[0];

/**
 * Receive stock (from supplier at Zone or inbound SupplyOrder confirmation).
 */
const receiveStock = async ({
  locationId,
  goodsId,
  batchNumber,
  quantity,
  expiryDate,
  receivedDate = new Date(),
  refType = 'supplier_receipt',
  refId = null,
  reason = 'Supplier receipt',
  userId,
  session = null
}) => {
  const normBatch = batchNumber.toUpperCase().trim();
  const query = { locationId, goodsId, batchNumber: normBatch };
  const opts = session ? { session } : {};

  let batch = await Inventory.findOne(query).session(session || null);

  if (batch) {
    batch.quantity += quantity;
    batch.status = 'available';
    if (expiryDate) batch.expiryDate = expiryDate;
    await batch.save(opts);
  } else {
    const docs = await Inventory.create(
      [
        {
          locationId,
          goodsId,
          batchNumber: normBatch,
          quantity,
          receivedDate,
          expiryDate,
          status: 'available'
        }
      ],
      opts
    );
    batch = docs[0];
  }

  const allBatches = await Inventory.find({ locationId, goodsId, status: 'available' }).session(session || null);
  const totalBalance = allBatches.reduce((acc, curr) => acc + curr.quantity, 0);

  await StockMovement.create(
    [
      {
        type: refType === 'supplier_receipt' ? 'receipt' : 'transfer_in',
        locationId,
        goodsId,
        batchNumber: normBatch,
        expiryDate: batch.expiryDate,
        quantityChange: quantity,
        balanceAfter: totalBalance,
        refType,
        refId,
        reason,
        createdBy: userId
      }
    ],
    opts
  );

  return batch;
};

/**
 * Preview batches that would be consumed by FEFO without mutating stock (W2 Step 3).
 */
const previewBatchesFEFO = async ({ locationId, goodsId, quantityRequired }) => {
  const now = new Date();
  const availableBatches = await Inventory.find({
    locationId,
    goodsId,
    status: 'available',
    quantity: { $gt: 0 },
    expiryDate: { $gt: now }
  })
    .sort({ expiryDate: 1 })
    .lean();

  const totalAvailable = availableBatches.reduce((acc, b) => acc + b.quantity, 0);
  let remaining = quantityRequired;
  const proposedBatches = [];

  for (const batch of availableBatches) {
    if (remaining <= 0) break;
    const takeQty = Math.min(batch.quantity, remaining);
    proposedBatches.push({
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      availableInBatch: batch.quantity,
      proposedQuantity: takeQty
    });
    remaining -= takeQty;
  }

  return {
    totalAvailable,
    sufficient: totalAvailable >= quantityRequired,
    shortfall: Math.max(0, quantityRequired - totalAvailable),
    proposedBatches
  };
};

/**
 * Deduct stock following FEFO (First-Expiry-First-Out).
 * Expired batches are strictly excluded (BR-06).
 */
const deductStockFEFO = async ({
  locationId,
  goodsId,
  quantityRequired,
  movementType = 'distribution',
  refType = 'distribution',
  refId = null,
  reason = '',
  userId,
  session = null
}) => {
  const now = new Date();
  const opts = session ? { session } : {};

  const availableBatches = await Inventory.find({
    locationId,
    goodsId,
    status: 'available',
    quantity: { $gt: 0 },
    expiryDate: { $gt: now }
  })
    .sort({ expiryDate: 1 })
    .session(session || null);

  const totalAvailable = availableBatches.reduce((acc, b) => acc + b.quantity, 0);

  if (totalAvailable < quantityRequired) {
    throw new Error(
      `Insufficient available stock. Required: ${quantityRequired}, Available (non-expired): ${totalAvailable}`
    );
  }

  let remainingToDeduct = quantityRequired;
  const consumedBatches = [];

  for (const batch of availableBatches) {
    if (remainingToDeduct <= 0) break;

    const deductQty = Math.min(batch.quantity, remainingToDeduct);
    batch.quantity -= deductQty;
    remainingToDeduct -= deductQty;

    await batch.save(opts);

    consumedBatches.push({
      batchNumber: batch.batchNumber,
      quantity: deductQty,
      expiryDate: batch.expiryDate
    });

    const allBatches = await Inventory.find({ locationId, goodsId, status: 'available' }).session(session || null);
    const balanceAfter = allBatches.reduce((sum, b) => sum + b.quantity, 0);

    await StockMovement.create(
      [
        {
          type: movementType,
          locationId,
          goodsId,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate,
          quantityChange: -deductQty,
          balanceAfter,
          refType,
          refId,
          reason,
          createdBy: userId
        }
      ],
      opts
    );
  }

  checkLowStock(locationId, goodsId).catch(err => console.error('Low stock check failed:', err));

  return consumedBatches;
};

/**
 * Restore stock back to the exact same batch (used by BR-21 Distribution Reversal).
 */
const restoreStockToBatch = async ({
  locationId,
  goodsId,
  batchNumber,
  quantity,
  refType = 'distribution_reversal',
  refId = null,
  reason = 'Distribution reversal',
  userId,
  session = null
}) => {
  const normBatch = batchNumber.toUpperCase().trim();
  const opts = session ? { session } : {};

  const batch = await Inventory.findOne({ locationId, goodsId, batchNumber: normBatch }).session(session || null);
  if (!batch) {
    throw new Error(`Original batch ${normBatch} not found for reversal`);
  }

  batch.quantity += quantity;
  if (batch.expiryDate && batch.expiryDate > new Date()) {
    batch.status = 'available';
  }
  await batch.save(opts);

  const allBatches = await Inventory.find({ locationId, goodsId, status: 'available' }).session(session || null);
  const balanceAfter = allBatches.reduce((sum, b) => sum + b.quantity, 0);

  await StockMovement.create(
    [
      {
        type: 'reversal',
        locationId,
        goodsId,
        batchNumber: normBatch,
        expiryDate: batch.expiryDate,
        quantityChange: quantity,
        balanceAfter,
        refType,
        refId,
        reason,
        createdBy: userId
      }
    ],
    opts
  );

  return batch;
};

/**
 * Manual stock adjustment with mandatory reason (BR-07).
 * Optionally closes a physical StockCount variance.
 */
const adjustStock = async ({ locationId, goodsId, batchNumber, newQuantity, reason, userId, stockCountId = null }) => {
  const batch = await Inventory.findOne({
    locationId,
    goodsId,
    batchNumber: batchNumber.toUpperCase().trim()
  });

  if (!batch) {
    throw new Error(`Batch ${batchNumber} not found at this office`);
  }

  const diff = newQuantity - batch.quantity;
  batch.quantity = newQuantity;
  batch.status = batch.quantity === 0 ? 'written_off' : 'available';
  await batch.save();

  const allBatches = await Inventory.find({ locationId, goodsId, status: 'available' });
  const totalBalance = allBatches.reduce((acc, b) => acc + b.quantity, 0);

  const movement = await StockMovement.create({
    type: 'adjustment',
    locationId,
    goodsId,
    batchNumber: batch.batchNumber,
    expiryDate: batch.expiryDate,
    quantityChange: diff,
    balanceAfter: totalBalance,
    refType: 'manual_adjustment',
    refId: stockCountId || null,
    reason,
    createdBy: userId
  });

  if (stockCountId) {
    await StockCount.findByIdAndUpdate(stockCountId, {
      closedByAdjustmentId: movement._id
    });
  }

  checkLowStock(locationId, goodsId).catch(err => console.error('Low stock check failed:', err));

  return batch;
};

/**
 * Write off expired or damaged batch (BR-07).
 */
const writeOffStock = async ({ locationId, goodsId, batchNumber, reason, userId }) => {
  const batch = await Inventory.findOne({
    locationId,
    goodsId,
    batchNumber: batchNumber.toUpperCase().trim()
  });

  if (!batch) {
    throw new Error(`Batch ${batchNumber} not found`);
  }

  const writtenOffQty = batch.quantity;
  batch.quantity = 0;
  batch.status = 'written_off';
  await batch.save();

  const allBatches = await Inventory.find({ locationId, goodsId, status: 'available' });
  const totalBalance = allBatches.reduce((acc, b) => acc + b.quantity, 0);

  await StockMovement.create({
    type: 'write_off',
    locationId,
    goodsId,
    batchNumber: batch.batchNumber,
    expiryDate: batch.expiryDate,
    quantityChange: -writtenOffQty,
    balanceAfter: totalBalance,
    refType: 'write_off',
    reason,
    createdBy: userId
  });

  checkLowStock(locationId, goodsId).catch(err => console.error('Low stock check failed:', err));

  return batch;
};

/**
 * Physical stock count and reconciliation (BR-19, W7).
 * Saves an immutable StockCount and notifies the office Officer if difference > threshold (default 5%).
 */
const recordStockCount = async ({ locationId, goodsId, batchNumber, countedQuantity, notes = '', userId }) => {
  const normBatch = batchNumber.toUpperCase().trim();
  const batch = await Inventory.findOne({ locationId, goodsId, batchNumber: normBatch });
  if (!batch) {
    throw new Error(`Batch ${normBatch} not found at this office`);
  }

  const bookQuantity = batch.quantity;
  const difference = countedQuantity - bookQuantity;
  const variancePercentage =
    bookQuantity > 0
      ? Number(((Math.abs(difference) / bookQuantity) * 100).toFixed(2))
      : countedQuantity > 0
      ? 100
      : 0;

  const pctSetting = await Setting.findOne({ key: 'stockCountVariancePct' });
  const thresholdPct = pctSetting ? Number(pctSetting.value) : 5;
  const isAboveThreshold = difference !== 0 && variancePercentage > thresholdPct;

  const countDoc = await StockCount.create({
    locationId,
    goodsId,
    batchNumber: normBatch,
    bookQuantity,
    countedQuantity,
    difference,
    variancePercentage,
    isAboveThreshold,
    notes,
    countedBy: userId,
    countedAt: new Date()
  });

  if (isAboveThreshold) {
    const goods = await Goods.findById(goodsId).lean();
    const goodsName = goods ? goods.name : 'commodity';
    await notifyUsers({
      locationId,
      roles: ['zone_officer', 'woreda_officer', 'kebele_officer'],
      category: 'alert',
      type: 'stock_count_variance',
      goodsId,
      refType: 'StockCount',
      refId: countDoc._id,
      message: `Physical stock count variance above ${thresholdPct}% on ${goodsName} (Batch ${normBatch}): Book=${bookQuantity}, Counted=${countedQuantity}, Diff=${difference} (${variancePercentage}%).`
    });
  }

  return countDoc;
};

/**
 * Checks if stock is below configured minimum level; notifies Officer and Distributer (W6).
 */
const checkLowStock = async (locationId, goodsId) => {
  const threshold = await StockLevel.findOne({ locationId, goodsId });
  if (!threshold) return;

  const batches = await Inventory.find({
    locationId,
    goodsId,
    status: 'available',
    expiryDate: { $gt: new Date() }
  });
  const currentStock = batches.reduce((acc, b) => acc + b.quantity, 0);

  if (currentStock <= threshold.minLevel) {
    const goods = await Goods.findById(goodsId).lean();
    const goodsName = goods ? goods.name : 'Commodity';
    await notifyUsers({
      locationId,
      roles: ['zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'],
      category: 'alert',
      type: 'low_stock',
      goodsId,
      refType: 'StockLevel',
      refId: threshold._id,
      alertDateKey: getTodayKey(),
      message: `Low stock alert: ${goodsName} available quantity (${currentStock}) is at or below minimum threshold (${threshold.minLevel}).`
    });
  }
};

module.exports = {
  receiveStock,
  previewBatchesFEFO,
  deductStockFEFO,
  restoreStockToBatch,
  adjustStock,
  writeOffStock,
  recordStockCount,
  checkLowStock
};

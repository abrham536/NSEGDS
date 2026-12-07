const mongoose = require('mongoose');
const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const StockLevel = require('../models/StockLevel');
const StockCount = require('../models/StockCount');
const StockAdjustmentRequest = require('../models/StockAdjustmentRequest');
const Setting = require('../models/Setting');
const Goods = require('../models/Goods');
const { notifyUsers } = require('../utils/notify');
const { getEthiopianMonthStart } = require('../utils/ethiopianDate');

const OFFICER_ROLES = ['zone_officer', 'woreda_officer', 'kebele_officer'];

const getAdjustmentApprovalPct = async () => {
  const setting = await Setting.findOne({ key: 'adjustmentApprovalPct' });
  return setting ? Number(setting.value) : 5;
};

const resolveFirstReceivedQuantity = async (batch, session = null) => {
  const entryMovement = await StockMovement.findOne(
    {
      locationId: batch.locationId,
      goodsId: batch.goodsId,
      batchNumber: batch.batchNumber,
      type: { $in: ['receipt', 'transfer_in'] }
    },
    'quantityChange'
  )
    .sort({ createdAt: 1, _id: 1 })
    .session(session || null)
    .lean();

  if (entryMovement && Number(entryMovement.quantityChange) > 0) {
    return Number(entryMovement.quantityChange);
  }

  const anyFirstMovement = await StockMovement.findOne(
    {
      locationId: batch.locationId,
      goodsId: batch.goodsId,
      batchNumber: batch.batchNumber
    },
    'quantityChange balanceAfter'
  )
    .sort({ createdAt: 1, _id: 1 })
    .session(session || null)
    .lean();

  if (anyFirstMovement && Number(anyFirstMovement.quantityChange) > 0) {
    return Number(anyFirstMovement.quantityChange);
  }

  return Number(batch.quantity || 0);
};

const backfillMissingOriginalQuantities = async () => {
  const missingBatches = await Inventory.find({
    $or: [{ originalQuantity: null }, { originalQuantity: { $exists: false } }]
  });

  let updated = 0;
  for (const batch of missingBatches) {
    const resolved = await resolveFirstReceivedQuantity(batch);
    await Inventory.updateOne(
      { _id: batch._id, $or: [{ originalQuantity: null }, { originalQuantity: { $exists: false } }] },
      { $set: { originalQuantity: resolved } }
    );
    updated++;
  }
  return updated;
};

const getBatchBaseQuantity = async (batch) => {
  if (batch.originalQuantity !== null && batch.originalQuantity !== undefined) {
    return Number(batch.originalQuantity);
  }

  // Fill originalQuantity for existing batches from their first StockMovement
  const resolved = await resolveFirstReceivedQuantity(batch);
  await Inventory.updateOne(
    { _id: batch._id, $or: [{ originalQuantity: null }, { originalQuantity: { $exists: false } }] },
    { $set: { originalQuantity: resolved } }
  );
  batch.originalQuantity = resolved;
  return resolved;
};

const getAlreadyReducedThisMonth = async (batch) => {
  const ethMonthStart = getEthiopianMonthStart(new Date());

  const [movements, pendingRequests] = await Promise.all([
    StockMovement.find(
      {
        locationId: batch.locationId,
        goodsId: batch.goodsId,
        batchNumber: batch.batchNumber,
        type: { $in: ['adjustment', 'write_off'] },
        quantityChange: { $lt: 0 },
        createdAt: { $gte: ethMonthStart }
      },
      'quantityChange'
    ).lean(),
    StockAdjustmentRequest.find(
      {
        inventoryBatchId: batch._id,
        status: 'pending',
        quantityChange: { $lt: 0 }
      },
      'quantityChange'
    ).lean()
  ]);

  const movementReduced = movements.reduce((sum, m) => sum + Math.abs(Number(m.quantityChange || 0)), 0);
  const pendingReduced = pendingRequests.reduce((sum, r) => sum + Math.abs(Number(r.quantityChange || 0)), 0);

  return Number((movementReduced + pendingReduced).toFixed(6));
};

const exceedsApprovalThreshold = async (batch, quantityChange, thresholdPct) => {
  if (quantityChange >= 0) return false;
  const [baseQuantity, alreadyReducedThisMonth] = await Promise.all([
    getBatchBaseQuantity(batch),
    getAlreadyReducedThisMonth(batch)
  ]);
  const totalReduction = Number((alreadyReducedThisMonth + Math.abs(quantityChange)).toFixed(6));
  const allowedMax = Number(((baseQuantity * thresholdPct) / 100).toFixed(6));
  return totalReduction > allowedMax;
};

const notifyOfficeOfficersOfStockMutation = async ({
  locationId,
  goodsId,
  batchNumber,
  type,
  quantityChange,
  reason,
  movementId
}) => {
  const goods = await Goods.findById(goodsId).lean();
  const goodsName = goods ? goods.name : 'Commodity';
  const unit = goods ? goods.unit : 'units';
  const label = type === 'write_off' ? 'Stock write-off' : 'Stock adjustment';
  const signedQty = quantityChange >= 0 ? `+${quantityChange}` : `${quantityChange}`;

  await notifyUsers({
    locationId,
    roles: OFFICER_ROLES,
    category: 'workflow',
    type: type === 'write_off' ? 'stock_written_off' : 'stock_adjusted',
    goodsId,
    refType: 'StockMovement',
    refId: movementId,
    message: `${label} completed for ${goodsName} (Batch ${batchNumber}): ${signedQty} ${unit}. Reason: ${reason}.`
  });
};

const applyBatchMutation = async ({
  batch,
  newQuantity,
  movementType,
  refType,
  refId = null,
  reason,
  userId,
  stockCountId = null,
  session = null
}) => {
  const opts = session ? { session } : {};
  const diff = Number((newQuantity - batch.quantity).toFixed(6));
  batch.quantity = newQuantity;
  batch.status = batch.quantity === 0 ? 'written_off' : 'available';
  await batch.save(opts);

  const allBatches = await Inventory.find({
    locationId: batch.locationId,
    goodsId: batch.goodsId,
    status: 'available'
  }).session(session || null);
  const totalBalance = allBatches.reduce((acc, b) => acc + b.quantity, 0);

  const [movement] = await StockMovement.create(
    [
      {
        type: movementType,
        locationId: batch.locationId,
        goodsId: batch.goodsId,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantityChange: diff,
        balanceAfter: totalBalance,
        refType,
        refId: refId || stockCountId || null,
        reason,
        createdBy: userId
      }
    ],
    opts
  );

  if (stockCountId) {
    await StockCount.findByIdAndUpdate(
      stockCountId,
      { closedByAdjustmentId: movement._id },
      opts
    );
  }

  return { batch, movement, quantityChange: diff };
};

const createPendingAdjustmentRequest = async ({
  officeId,
  goodsId,
  batch,
  quantityChange,
  type,
  reason,
  userId,
  stockCountId = null
}) => {
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 10) {
    const err = new Error('Reason must be at least 10 characters when Officer approval is required');
    err.statusCode = 400;
    throw err;
  }

  const requestDoc = await StockAdjustmentRequest.create({
    officeId,
    goodsId,
    inventoryBatchId: batch._id,
    quantityChange,
    type,
    reason: cleanReason,
    requestedBy: userId,
    status: 'pending',
    stockCountId: stockCountId || null
  });

  const goods = await Goods.findById(goodsId).lean();
  const goodsName = goods ? goods.name : 'Commodity';
  const unit = goods ? goods.unit : 'units';
  const label = type === 'write_off' ? 'write-off' : 'adjustment';

  await notifyUsers({
    locationId: officeId,
    roles: OFFICER_ROLES,
    category: 'workflow',
    type: 'stock_adjustment_requested',
    goodsId,
    refType: 'StockAdjustmentRequest',
    refId: requestDoc._id,
    message: `Approval needed: ${label} request for ${goodsName} (Batch ${batch.batchNumber}), quantity change ${quantityChange} ${unit}. Reason: ${cleanReason}.`
  });

  return requestDoc;
};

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
          originalQuantity: quantity,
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
 * Reductions exceeding adjustmentApprovalPct of batch quantity create a pending StockAdjustmentRequest.
 * Otherwise applies immediately and notifies the office Officer.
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

  const quantityChange = Number((newQuantity - batch.quantity).toFixed(6));
  const thresholdPct = await getAdjustmentApprovalPct();

  if (await exceedsApprovalThreshold(batch, quantityChange, thresholdPct)) {
    const requestDoc = await createPendingAdjustmentRequest({
      officeId: locationId,
      goodsId,
      batch,
      quantityChange,
      type: 'adjustment',
      reason,
      userId,
      stockCountId
    });
    return { pendingApproval: true, batch: null, movement: null, request: requestDoc };
  }

  const { batch: updatedBatch, movement } = await applyBatchMutation({
    batch,
    newQuantity,
    movementType: 'adjustment',
    refType: 'manual_adjustment',
    refId: stockCountId || null,
    reason,
    userId,
    stockCountId
  });

  await notifyOfficeOfficersOfStockMutation({
    locationId,
    goodsId,
    batchNumber: updatedBatch.batchNumber,
    type: 'adjustment',
    quantityChange,
    reason,
    movementId: movement._id
  });

  checkLowStock(locationId, goodsId).catch(err => console.error('Low stock check failed:', err));

  return { pendingApproval: false, batch: updatedBatch, movement, request: null };
};

/**
 * Write off expired or damaged batch (BR-07). Supports full or partial write-off quantity.
 * Cumulative monthly reductions exceeding adjustmentApprovalPct of the batch's base quantity create a pending StockAdjustmentRequest.
 */
const writeOffStock = async ({ locationId, goodsId, batchNumber, quantity = null, reason, userId }) => {
  const batch = await Inventory.findOne({
    locationId,
    goodsId,
    batchNumber: batchNumber.toUpperCase().trim()
  });

  if (!batch) {
    throw new Error(`Batch ${batchNumber} not found`);
  }

  let newQuantity = 0;
  let quantityChange = -batch.quantity;
  if (quantity !== null && quantity !== undefined) {
    const writeOffQty = Number(quantity);
    if (!Number.isFinite(writeOffQty) || writeOffQty <= 0) {
      const err = new Error('Write-off quantity must be greater than zero');
      err.statusCode = 400;
      throw err;
    }
    if (writeOffQty > batch.quantity) {
      const err = new Error(
        `Write-off quantity (${writeOffQty}) cannot exceed current batch quantity (${batch.quantity})`
      );
      err.statusCode = 400;
      throw err;
    }
    newQuantity = Number((batch.quantity - writeOffQty).toFixed(6));
    quantityChange = -writeOffQty;
  }

  const thresholdPct = await getAdjustmentApprovalPct();

  if (await exceedsApprovalThreshold(batch, quantityChange, thresholdPct)) {
    const requestDoc = await createPendingAdjustmentRequest({
      officeId: locationId,
      goodsId,
      batch,
      quantityChange,
      type: 'write_off',
      reason,
      userId
    });
    return { pendingApproval: true, batch: null, movement: null, request: requestDoc };
  }

  const { batch: updatedBatch, movement } = await applyBatchMutation({
    batch,
    newQuantity,
    movementType: 'write_off',
    refType: 'write_off',
    reason,
    userId
  });

  await notifyOfficeOfficersOfStockMutation({
    locationId,
    goodsId,
    batchNumber: updatedBatch.batchNumber,
    type: 'write_off',
    quantityChange,
    reason,
    movementId: movement._id
  });

  checkLowStock(locationId, goodsId).catch(err => console.error('Low stock check failed:', err));

  return { pendingApproval: false, batch: updatedBatch, movement, request: null };
};

/**
 * Officer of the same office approves or rejects a pending StockAdjustmentRequest.
 * Approval executes stock update, StockMovement creation, and StockCount closure in one MongoDB transaction.
 */
const decideStockAdjustmentRequest = async ({
  requestId,
  decision,
  decisionReason = '',
  officerUserId,
  officerLocationId
}) => {
  if (!['approve', 'reject'].includes(decision)) {
    const err = new Error(`Invalid decision: ${decision}`);
    err.statusCode = 400;
    throw err;
  }

  if (decision === 'reject') {
    const cleanReason = String(decisionReason || '').trim();
    if (cleanReason.length < 10) {
      const err = new Error('Rejection reason must be at least 10 characters');
      err.statusCode = 400;
      throw err;
    }

    const requestDoc = await StockAdjustmentRequest.findById(requestId);
    if (!requestDoc) {
      const err = new Error('Stock adjustment request not found');
      err.statusCode = 404;
      throw err;
    }
    if (!officerLocationId || requestDoc.officeId.toString() !== officerLocationId.toString()) {
      const err = new Error('Only an Officer of the same office can decide this request');
      err.statusCode = 403;
      throw err;
    }
    if (requestDoc.requestedBy.toString() === officerUserId.toString()) {
      const err = new Error('Requester cannot approve or reject their own adjustment request');
      err.statusCode = 403;
      throw err;
    }
    if (requestDoc.status !== 'pending') {
      const err = new Error(`Cannot decide request with status '${requestDoc.status}'`);
      err.statusCode = 400;
      throw err;
    }

    requestDoc.status = 'rejected';
    requestDoc.decidedBy = officerUserId;
    requestDoc.decisionReason = cleanReason;
    requestDoc.decidedAt = new Date();
    await requestDoc.save();

    const batch = await Inventory.findById(requestDoc.inventoryBatchId).lean();
    const goods = await Goods.findById(requestDoc.goodsId).lean();
    await notifyUsers({
      userIds: [requestDoc.requestedBy],
      locationId: requestDoc.officeId,
      category: 'workflow',
      type: 'stock_adjustment_rejected',
      goodsId: requestDoc.goodsId,
      refType: 'StockAdjustmentRequest',
      refId: requestDoc._id,
      message: `Your ${requestDoc.type === 'write_off' ? 'write-off' : 'adjustment'} request for ${goods?.name || 'commodity'} (Batch ${batch?.batchNumber || 'N/A'}) was rejected: ${cleanReason}.`
    });

    return { request: requestDoc, movement: null, batch: null };
  }

  // Approve inside a single MongoDB transaction
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const requestDoc = await StockAdjustmentRequest.findById(requestId).session(session);
    if (!requestDoc) {
      const err = new Error('Stock adjustment request not found');
      err.statusCode = 404;
      throw err;
    }
    if (!officerLocationId || requestDoc.officeId.toString() !== officerLocationId.toString()) {
      const err = new Error('Only an Officer of the same office can approve this request');
      err.statusCode = 403;
      throw err;
    }
    if (requestDoc.requestedBy.toString() === officerUserId.toString()) {
      const err = new Error('Requester cannot approve their own adjustment request');
      err.statusCode = 403;
      throw err;
    }
    if (requestDoc.status !== 'pending') {
      const err = new Error(`Cannot approve request with status '${requestDoc.status}'`);
      err.statusCode = 400;
      throw err;
    }

    const batch = await Inventory.findById(requestDoc.inventoryBatchId).session(session);
    if (!batch || batch.locationId.toString() !== requestDoc.officeId.toString()) {
      const err = new Error('Referenced inventory batch not found at this office');
      err.statusCode = 404;
      throw err;
    }

    if (requestDoc.type === 'write_off' && batch.quantity <= 0) {
      const err = new Error(
        `Cannot approve write-off: batch ${batch.batchNumber} has zero quantity remaining. Request remains pending.`
      );
      err.statusCode = 400;
      throw err;
    }

    if (requestDoc.quantityChange < 0) {
      const requestedReduction = Math.abs(requestDoc.quantityChange);
      if (batch.quantity < requestedReduction) {
        const err = new Error(
          `Cannot approve request: batch ${batch.batchNumber} currently holds ${batch.quantity}, which is less than the requested reduction of ${requestedReduction}. Request remains pending.`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const newQuantity = Number((batch.quantity + requestDoc.quantityChange).toFixed(6));
    if (newQuantity < 0) {
      const err = new Error(
        `Cannot approve request: batch ${batch.batchNumber} currently holds ${batch.quantity}, which is less than the requested reduction. Request remains pending.`
      );
      err.statusCode = 400;
      throw err;
    }

    const isWriteOff = requestDoc.type === 'write_off';
    const { batch: updatedBatch, movement, quantityChange } = await applyBatchMutation({
      batch,
      newQuantity,
      movementType: isWriteOff ? 'write_off' : 'adjustment',
      refType: isWriteOff ? 'write_off' : 'manual_adjustment',
      refId: requestDoc.stockCountId || requestDoc._id,
      reason: requestDoc.reason,
      userId: officerUserId,
      stockCountId: requestDoc.stockCountId,
      session
    });

    requestDoc.status = 'approved';
    requestDoc.decidedBy = officerUserId;
    requestDoc.decisionReason = String(decisionReason || 'Approved').trim();
    requestDoc.decidedAt = new Date();
    requestDoc.stockMovementId = movement._id;
    await requestDoc.save({ session });

    await session.commitTransaction();

    // Post-commit notifications & low-stock check
    const goods = await Goods.findById(requestDoc.goodsId).lean();
    await Promise.all([
      notifyUsers({
        userIds: [requestDoc.requestedBy],
        locationId: requestDoc.officeId,
        category: 'workflow',
        type: 'stock_adjustment_approved',
        goodsId: requestDoc.goodsId,
        refType: 'StockAdjustmentRequest',
        refId: requestDoc._id,
        message: `Your ${isWriteOff ? 'write-off' : 'adjustment'} request for ${goods?.name || 'commodity'} (Batch ${updatedBatch.batchNumber}, change ${quantityChange}) was approved.`
      }),
      notifyOfficeOfficersOfStockMutation({
        locationId: requestDoc.officeId,
        goodsId: requestDoc.goodsId,
        batchNumber: updatedBatch.batchNumber,
        type: requestDoc.type,
        quantityChange,
        reason: requestDoc.reason,
        movementId: movement._id
      })
    ]);

    checkLowStock(requestDoc.officeId, requestDoc.goodsId).catch(err =>
      console.error('Low stock check failed:', err)
    );

    return { request: requestDoc, movement, batch: updatedBatch };
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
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
  decideStockAdjustmentRequest,
  backfillMissingOriginalQuantities,
  recordStockCount,
  checkLowStock
};

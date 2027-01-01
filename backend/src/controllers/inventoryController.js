const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const StockLevel = require('../models/StockLevel');
const StockCount = require('../models/StockCount');
const StockAdjustmentRequest = require('../models/StockAdjustmentRequest');
const Goods = require('../models/Goods');
const inventoryService = require('../services/inventoryService');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, resolveScopedLocationFilter } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');
const { notifyUsers } = require('../utils/notify');
const { normalizeRole } = require('../middleware/auth');

const populateAdjustmentRequest = (query) =>
  query
    .populate('officeId', 'name nameAm code type')
    .populate('goodsId', 'name nameAm unit category')
    .populate('inventoryBatchId', 'batchNumber quantity expiryDate status')
    .populate('requestedBy', 'fullName username role')
    .populate('decidedBy', 'fullName username role')
    .populate('stockMovementId', 'type quantityChange balanceAfter createdAt')
    .populate('stockCountId', 'bookQuantity countedQuantity difference variancePercentage');

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

const getInventory = async (req, res) => {
  try {
    const { locationId, goodsId, status } = req.query;
    const filter = {};

    const accessible = await getAccessibleLocationIds(req.user);
    if (locationId) {
      if (accessible && !accessible.some(id => id.toString() === locationId.toString())) {
        return errorResponse(res, 'Access denied for this office inventory', 403);
      }
      filter.locationId = locationId;
    } else if (accessible) {
      filter.locationId = { $in: accessible };
    }

    if (goodsId) filter.goodsId = goodsId;
    if (status) filter.status = status;

    const inventory = await Inventory.find(filter)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm category unit priceCeiling')
      .sort({ expiryDate: 1 });

    return successResponse(res, inventory, 'Inventory retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch inventory', 500);
  }
};

/**
 * W1 / BR-05: Stock enters the system ONLY through a supplier receipt at the Zone by a Zone Distributer.
 */
const receiveSupplierStock = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    const userLocType = req.user.locationId?.type;

    if (!userLocId || userLocType !== 'zone') {
      return errorResponse(
        res,
        'BR-05 Violation: Stock can enter the system from a supplier ONLY at the Zone store by a Zone Distributer. Woreda and Kebele stores must receive via Supply Order transfer confirmation.',
        403
      );
    }

    const locationId = req.body.locationId || userLocId;
    if (locationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only receive supplier stock into your own Zone store', 403);
    }

    const { goodsId, batchNumber, quantity, expiryDate, receivedDate } = req.body;
    const parsedQty = Number(quantity);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      return errorResponse(res, 'Quantity must be greater than zero', 400);
    }

    const expiry = new Date(expiryDate);
    if (Number.isNaN(expiry.getTime()) || expiry <= new Date()) {
      return errorResponse(res, 'Expiry date must be a valid future date', 400);
    }

    let parsedReceivedDate = new Date();
    if (receivedDate) {
      parsedReceivedDate = new Date(receivedDate);
      if (Number.isNaN(parsedReceivedDate.getTime())) {
        return errorResponse(res, 'Received date must be a valid date', 400);
      }
      if (parsedReceivedDate > expiry) {
        return errorResponse(res, 'Received date cannot be later than expiry date', 400);
      }
    }

    const batch = await inventoryService.receiveStock({
      locationId,
      goodsId,
      batchNumber,
      quantity: parsedQty,
      expiryDate: expiry,
      receivedDate: parsedReceivedDate,
      refType: 'supplier_receipt',
      reason: 'Direct supplier delivery to Zone',
      userId: req.user._id
    });

    const goods = await Goods.findById(goodsId).lean();
    await notifyUsers({
      locationId,
      roles: ['zone_officer'],
      category: 'workflow',
      type: 'supplier_stock_received',
      goodsId,
      refType: 'Inventory',
      refId: batch._id,
      message: `Zone Distributer received ${parsedQty} ${goods?.unit || 'units'} of ${goods?.name || 'commodity'} (Batch ${batch.batchNumber}).`
    });

    await logAudit(req, 'STOCK_RECEIVE', 'Inventory', batch._id, {
      locationId,
      goodsId,
      batchNumber: batch.batchNumber,
      quantity: parsedQty
    });

    return successResponse(res, batch, 'Supplier stock received into Zone inventory successfully', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to receive stock', 500);
  }
};

const adjustStock = async (req, res) => {
  try {
    if (normalizeRole(req.user?.role) !== 'distributer') {
      return errorResponse(res, 'Only a Distributer can request or perform stock adjustments', 403);
    }

    const userLocId = getUserLocationId(req.user);
    const locationId = req.body.locationId || userLocId;
    if (!userLocId || locationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only adjust stock at your own office', 403);
    }

    const { goodsId, batchNumber, newQuantity, reason, stockCountId } = req.body;
    const parsedNewQty = Number(newQuantity);
    if (!Number.isFinite(parsedNewQty) || parsedNewQty < 0) {
      return errorResponse(res, 'Quantity cannot be negative', 400);
    }

    const result = await inventoryService.adjustStock({
      locationId,
      goodsId,
      batchNumber,
      newQuantity: parsedNewQty,
      reason,
      userId: req.user._id,
      stockCountId: stockCountId || null
    });

    if (result.pendingApproval) {
      await logAudit(req, 'STOCK_ADJUSTMENT_REQUEST', 'StockAdjustmentRequest', result.request._id, {
        officeId: locationId,
        goodsId,
        batchNumber,
        quantityChange: result.request.quantityChange,
        type: result.request.type,
        reason: result.request.reason,
        stockCountId: stockCountId || null
      });

      const populatedReq = await populateAdjustmentRequest(
        StockAdjustmentRequest.findById(result.request._id)
      );
      return successResponse(
        res,
        { pendingApproval: true, request: populatedReq },
        'Reduction exceeds approval threshold and was submitted to your office Officer for approval',
        202
      );
    }

    await logAudit(req, 'STOCK_ADJUSTMENT', 'Inventory', result.batch._id, {
      locationId,
      goodsId,
      batchNumber,
      newQuantity: parsedNewQty,
      quantityChange: result.movement?.quantityChange,
      reason,
      stockCountId: stockCountId || null
    });

    return successResponse(res, result.batch, 'Stock adjusted successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to adjust stock', err.statusCode || 400);
  }
};

const writeOffStock = async (req, res) => {
  try {
    if (normalizeRole(req.user?.role) !== 'distributer') {
      return errorResponse(res, 'Only a Distributer can request or perform stock write-offs', 403);
    }

    const userLocId = getUserLocationId(req.user);
    const locationId = req.body.locationId || userLocId;
    if (!userLocId || locationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only write off stock at your own office', 403);
    }

    const { goodsId, batchNumber, quantity, reason } = req.body;
    const result = await inventoryService.writeOffStock({
      locationId,
      goodsId,
      batchNumber,
      quantity,
      reason,
      userId: req.user._id
    });

    if (result.pendingApproval) {
      await logAudit(req, 'STOCK_ADJUSTMENT_REQUEST', 'StockAdjustmentRequest', result.request._id, {
        officeId: locationId,
        goodsId,
        batchNumber,
        quantityChange: result.request.quantityChange,
        type: result.request.type,
        reason: result.request.reason
      });

      const populatedReq = await populateAdjustmentRequest(
        StockAdjustmentRequest.findById(result.request._id)
      );
      return successResponse(
        res,
        { pendingApproval: true, request: populatedReq },
        'Write-off exceeds approval threshold and was submitted to your office Officer for approval',
        202
      );
    }

    await logAudit(req, 'STOCK_WRITE_OFF', 'Inventory', result.batch._id, {
      locationId,
      goodsId,
      batchNumber,
      quantityChange: result.movement?.quantityChange,
      reason
    });

    return successResponse(res, result.batch, 'Stock written off successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to write off stock', err.statusCode || 400);
  }
};

const getAdjustmentRequests = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId) {
      return errorResponse(res, 'Office location is required to view adjustment requests', 403);
    }

    const status = req.query.status || 'pending';
    const filter = { officeId: userLocId };
    if (status !== 'all') {
      filter.status = status;
    }

    const requests = await populateAdjustmentRequest(
      StockAdjustmentRequest.find(filter).sort({ createdAt: -1 }).limit(100)
    );

    return successResponse(res, requests, 'Stock adjustment requests retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch stock adjustment requests', 500);
  }
};

const decideAdjustmentRequest = async (req, res) => {
  try {
    const callerRole = normalizeRole(req.user?.role);
    if (!['zone_officer', 'woreda_officer', 'kebele_officer'].includes(callerRole)) {
      return errorResponse(
        res,
        'Only an Officer of the same office can approve or reject stock adjustment requests',
        403
      );
    }

    const userLocId = getUserLocationId(req.user);
    if (!userLocId) {
      return errorResponse(res, 'Office assignment is required to decide adjustment requests', 403);
    }

    const { decision, decisionReason } = req.body;
    const result = await inventoryService.decideStockAdjustmentRequest({
      requestId: req.params.id,
      decision,
      decisionReason,
      officerUserId: req.user._id,
      officerLocationId: userLocId
    });

    const auditAction = decision === 'approve' ? 'STOCK_ADJUSTMENT_APPROVE' : 'STOCK_ADJUSTMENT_REJECT';
    await logAudit(req, auditAction, 'StockAdjustmentRequest', result.request._id, {
      officeId: result.request.officeId,
      goodsId: result.request.goodsId,
      type: result.request.type,
      quantityChange: result.request.quantityChange,
      decision,
      decisionReason: result.request.decisionReason,
      stockMovementId: result.request.stockMovementId,
      stockCountId: result.request.stockCountId
    });

    const populated = await populateAdjustmentRequest(
      StockAdjustmentRequest.findById(result.request._id)
    );
    return successResponse(
      res,
      {
        request: populated,
        movement: result.movement,
        batch: result.batch
      },
      decision === 'approve'
        ? 'Stock adjustment request approved and applied to ledger'
        : 'Stock adjustment request rejected'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to decide adjustment request', err.statusCode || 400);
  }
};

/**
 * BR-19 / W7: Record immutable physical stock count and reconcile with book balance.
 */
const recordStockCount = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    const locationId = req.body.locationId || userLocId;
    if (!userLocId || locationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only record physical stock counts for your own office', 403);
    }

    const { goodsId, batchNumber, countedQuantity, notes } = req.body;
    const countDoc = await inventoryService.recordStockCount({
      locationId,
      goodsId,
      batchNumber,
      countedQuantity: Number(countedQuantity),
      notes: notes || '',
      userId: req.user._id
    });

    await logAudit(req, 'STOCK_COUNT_RECORDED', 'StockCount', countDoc._id, {
      locationId,
      goodsId,
      batchNumber: countDoc.batchNumber,
      bookQuantity: countDoc.bookQuantity,
      countedQuantity: countDoc.countedQuantity,
      difference: countDoc.difference,
      isAboveThreshold: countDoc.isAboveThreshold
    });

    const populated = await StockCount.findById(countDoc._id)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm unit')
      .populate('countedBy', 'fullName username');

    return successResponse(res, populated, 'Physical stock count recorded successfully', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to record physical stock count', 400);
  }
};

const getStockCounts = async (req, res) => {
  try {
    const { locationId, goodsId } = req.query;
    const filter = {};
    const accessible = await getAccessibleLocationIds(req.user);

    if (locationId) {
      if (accessible && !accessible.some(id => id.toString() === locationId.toString())) {
        return errorResponse(res, 'Access denied for this office stock counts', 403);
      }
      filter.locationId = locationId;
    } else if (accessible) {
      filter.locationId = { $in: accessible };
    }

    if (goodsId) filter.goodsId = goodsId;

    const counts = await StockCount.find(filter)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm unit')
      .populate('countedBy', 'fullName username')
      .sort({ countedAt: -1 })
      .limit(100);

    return successResponse(res, counts, 'Physical stock counts retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch stock counts', 500);
  }
};

const getExpiringBatches = async (req, res) => {
  try {
    const days = Number(req.query.days) || 30;
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + days);

    const filter = {
      status: 'available',
      quantity: { $gt: 0 },
      expiryDate: { $lte: targetDate, $gt: new Date() }
    };

    const scope = await resolveScopedLocationFilter(req.user, req.query.locationId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office expiring batches', 403);
    }
    if (scope.filterValue) filter.locationId = scope.filterValue;

    const expiring = await Inventory.find(filter)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm category unit')
      .sort({ expiryDate: 1 });

    return successResponse(res, expiring, `Batches expiring within ${days} days retrieved`);
  } catch (err) {
    return errorResponse(res, 'Failed to fetch expiring batches', 500);
  }
};

const getStockMovements = async (req, res) => {
  try {
    const { locationId, goodsId, type, startDate, endDate } = req.query;
    const filter = {};

    const scope = await resolveScopedLocationFilter(req.user, locationId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office stock movements', 403);
    }
    if (scope.filterValue) filter.locationId = scope.filterValue;

    if (goodsId) filter.goodsId = goodsId;
    if (type) filter.type = type;

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = new Date(startDate);
      if (endDate) filter.createdAt.$lte = new Date(endDate);
    }

    const movements = await StockMovement.find(filter)
      .populate('locationId', 'name code type')
      .populate('goodsId', 'name unit')
      .populate('createdBy', 'fullName username role')
      .sort({ createdAt: -1 })
      .limit(150);

    return successResponse(res, movements, 'Stock movements retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch stock movements', 500);
  }
};

const getStockLevels = async (req, res) => {
  try {
    const { locationId } = req.query;
    const filter = {};
    const scope = await resolveScopedLocationFilter(req.user, locationId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office stock thresholds', 403);
    }
    if (scope.filterValue) filter.locationId = scope.filterValue;

    const levels = await StockLevel.find(filter)
      .populate('locationId', 'name code type')
      .populate('goodsId', 'name unit');

    return successResponse(res, levels, 'Stock thresholds retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch stock thresholds', 500);
  }
};

/**
 * Officers set minimum stock level for their own office (Permission Matrix Section 5).
 */
const setStockLevel = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    const locationId = req.body.locationId || userLocId;
    if (!userLocId || locationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only set minimum stock levels for your own office', 403);
    }

    const { goodsId, minLevel } = req.body;
    const level = await StockLevel.findOneAndUpdate(
      { locationId, goodsId },
      { minLevel: Number(minLevel) },
      { new: true, upsert: true }
    );

    await logAudit(req, 'STOCK_LEVEL_SET', 'StockLevel', level._id, {
      locationId,
      goodsId,
      minLevel: Number(minLevel)
    });

    await inventoryService.checkLowStock(locationId, goodsId);

    return successResponse(res, level, 'Minimum stock level updated');
  } catch (err) {
    return errorResponse(res, 'Failed to set stock threshold', 500);
  }
};

/**
 * Read-only store summary scoped to the user's own office (or authorized child office if requested).
 * Returns overall totals (received, givenOut, availableNow), per-commodity summary + batches,
 * and the last 5 stock movements.
 */
const getStoreSummary = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId) {
      return errorResponse(res, 'Office location is required to view store summary', 403);
    }

    const requestedLocId = req.query.locationId || userLocId;
    const scope = await resolveScopedLocationFilter(req.user, requestedLocId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office store summary', 403);
    }

    const targetLocId = scope.filterValue || userLocId;
    const now = new Date();

    const [batches, movementTotals, recentMovements] = await Promise.all([
      Inventory.find({ locationId: targetLocId, quantity: { $gt: 0 } })
        .populate('goodsId', 'name nameAm unit category')
        .populate('locationId', 'name nameAm code type')
        .sort({ expiryDate: 1 })
        .lean(),
      StockMovement.aggregate([
        { $match: { locationId: new (require('mongoose').Types.ObjectId)(targetLocId) } },
        {
          $group: {
            _id: { goodsId: '$goodsId', type: '$type' },
            total: { $sum: '$quantityChange' }
          }
        }
      ]),
      StockMovement.find({ locationId: targetLocId })
        .populate('goodsId', 'name nameAm unit')
        .populate('createdBy', 'fullName username')
        .sort({ createdAt: -1 })
        .limit(5)
        .lean()
    ]);

    const itemMap = new Map();

    const ensureItem = (goodsDoc) => {
      if (!goodsDoc) return null;
      const gId = (goodsDoc._id || goodsDoc).toString();
      if (!itemMap.has(gId)) {
        itemMap.set(gId, {
          goodsId: gId,
          name: goodsDoc.name || 'Unknown Item',
          nameAm: goodsDoc.nameAm || goodsDoc.name || 'Unknown Item',
          unit: goodsDoc.unit || '',
          received: 0,
          givenOut: 0,
          available: 0,
          nearestExpiry: null,
          batches: []
        });
      }
      return itemMap.get(gId);
    };

    // Populate from batches (usable available stock = non-expired, status === 'available')
    for (const b of batches) {
      const entry = ensureItem(b.goodsId);
      if (!entry) continue;
      const exp = b.expiryDate ? new Date(b.expiryDate) : null;
      const isExpired = exp ? exp <= now || b.status === 'expired' : b.status === 'expired';
      if (!isExpired && b.status === 'available') {
        entry.available += Number(b.quantity || 0);
      }
      if (exp && (!entry.nearestExpiry || exp < new Date(entry.nearestExpiry))) {
        entry.nearestExpiry = exp;
      }
      entry.batches.push({
        _id: b._id,
        batchNumber: b.batchNumber,
        quantity: b.quantity,
        expiryDate: b.expiryDate,
        receivedDate: b.receivedDate,
        status: isExpired ? 'expired' : b.status
      });
    }

    // Fetch missing Goods metadata for items that had movements but 0 current batches
    const missingGoodsIds = [];
    for (const m of movementTotals) {
      const gId = m._id?.goodsId?.toString();
      if (gId && !itemMap.has(gId)) {
        missingGoodsIds.push(gId);
      }
    }
    if (missingGoodsIds.length > 0) {
      const extraGoods = await Goods.find({ _id: { $in: missingGoodsIds } })
        .select('name nameAm unit category')
        .lean();
      for (const g of extraGoods) {
        ensureItem(g);
      }
    }

    // Apply movement totals
    for (const m of movementTotals) {
      const gId = m._id?.goodsId?.toString();
      const type = m._id?.type;
      const total = Number(m.total || 0);
      const entry = itemMap.get(gId);
      if (!entry) continue;
      if (type === 'receipt' || type === 'transfer_in') {
        entry.received += Math.abs(total);
      } else if (type === 'transfer_out' || type === 'distribution') {
        entry.givenOut += Math.abs(total);
      } else if (type === 'reversal') {
        entry.givenOut = Math.max(0, entry.givenOut - Math.abs(total));
      }
    }

    const items = Array.from(itemMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    const totals = items.reduce(
      (acc, item) => {
        acc.received += item.received;
        acc.givenOut += item.givenOut;
        acc.availableNow += item.available;
        return acc;
      },
      { received: 0, givenOut: 0, availableNow: 0 }
    );

    return successResponse(
      res,
      {
        locationId: targetLocId,
        totals,
        items,
        recentMovements
      },
      'Store summary retrieved successfully'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to fetch store summary', 500);
  }
};

module.exports = {
  getInventory,
  getStoreSummary,
  receiveSupplierStock,
  adjustStock,
  writeOffStock,
  getAdjustmentRequests,
  decideAdjustmentRequest,
  recordStockCount,
  getStockCounts,
  getExpiringBatches,
  getStockMovements,
  getStockLevels,
  setStockLevel
};

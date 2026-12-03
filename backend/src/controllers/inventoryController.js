const Inventory = require('../models/Inventory');
const StockMovement = require('../models/StockMovement');
const StockLevel = require('../models/StockLevel');
const StockCount = require('../models/StockCount');
const Goods = require('../models/Goods');
const inventoryService = require('../services/inventoryService');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');
const { notifyUsers } = require('../utils/notify');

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

    const updated = await inventoryService.adjustStock({
      locationId,
      goodsId,
      batchNumber,
      newQuantity: parsedNewQty,
      reason,
      userId: req.user._id,
      stockCountId: stockCountId || null
    });

    await logAudit(req, 'STOCK_ADJUSTMENT', 'Inventory', updated._id, {
      locationId,
      goodsId,
      batchNumber,
      newQuantity: parsedNewQty,
      reason,
      stockCountId: stockCountId || null
    });

    return successResponse(res, updated, 'Stock adjusted successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to adjust stock', 400);
  }
};

const writeOffStock = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    const locationId = req.body.locationId || userLocId;
    if (!userLocId || locationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only write off stock at your own office', 403);
    }

    const { goodsId, batchNumber, reason } = req.body;
    const updated = await inventoryService.writeOffStock({
      locationId,
      goodsId,
      batchNumber,
      reason,
      userId: req.user._id
    });

    await logAudit(req, 'STOCK_WRITE_OFF', 'Inventory', updated._id, {
      locationId,
      goodsId,
      batchNumber,
      reason
    });

    return successResponse(res, updated, 'Stock written off successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to write off stock', 400);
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

    const accessible = await getAccessibleLocationIds(req.user);
    if (req.query.locationId) {
      filter.locationId = req.query.locationId;
    } else if (accessible) {
      filter.locationId = { $in: accessible };
    }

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

    const accessible = await getAccessibleLocationIds(req.user);
    if (locationId) {
      filter.locationId = locationId;
    } else if (accessible) {
      filter.locationId = { $in: accessible };
    }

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
    const accessible = await getAccessibleLocationIds(req.user);

    if (locationId) {
      filter.locationId = locationId;
    } else if (accessible) {
      filter.locationId = { $in: accessible };
    }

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

    return successResponse(res, level, 'Minimum stock level updated');
  } catch (err) {
    return errorResponse(res, 'Failed to set stock threshold', 500);
  }
};

module.exports = {
  getInventory,
  receiveSupplierStock,
  adjustStock,
  writeOffStock,
  recordStockCount,
  getStockCounts,
  getExpiringBatches,
  getStockMovements,
  getStockLevels,
  setStockLevel
};

const SupplyOrder = require('../models/SupplyOrder');
const supplyOrderService = require('../services/supplyOrderService');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, canAccessLocation } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

const populateOrder = (query) =>
  query
    .populate('fromLocationId', 'name nameAm code type')
    .populate('toLocationId', 'name nameAm code type')
    .populate('items.goodsId', 'name nameAm unit category')
    .populate('requestedBy', 'fullName username role')
    .populate('decidedBy', 'fullName username role')
    .populate('dispatchedBy', 'fullName username role')
    .populate('receivedBy', 'fullName username role');

const getSupplyOrders = async (req, res) => {
  try {
    const { status, fromLocationId, toLocationId } = req.query;
    const filter = {};

    const accessible = await getAccessibleLocationIds(req.user);
    if (accessible) {
      filter.$or = [
        { fromLocationId: { $in: accessible } },
        { toLocationId: { $in: accessible } }
      ];
    }

    if (status) filter.status = status;
    if (fromLocationId) filter.fromLocationId = fromLocationId;
    if (toLocationId) filter.toLocationId = toLocationId;

    const orders = await populateOrder(SupplyOrder.find(filter).sort({ createdAt: -1 }).limit(100));
    return successResponse(res, orders, 'Supply orders retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch supply orders', 500);
  }
};

const getSupplyOrderById = async (req, res) => {
  try {
    const order = await populateOrder(SupplyOrder.findById(req.params.id));
    if (!order) {
      return errorResponse(res, 'Supply order not found', 404);
    }

    const fromId = order.fromLocationId?._id || order.fromLocationId;
    const toId = order.toLocationId?._id || order.toLocationId;
    const allowed = await canAccessLocation(req.user, [fromId, toId]);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this supply order', 403);
    }

    const parentAvailableStock = await supplyOrderService.getAvailableStockMap(toId);
    return successResponse(res, { order, parentAvailableStock }, 'Supply order details retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch supply order', 500);
  }
};

const createSupplyOrder = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    const fromLocationId = req.body.fromLocationId || userLocId;
    if (!fromLocationId) {
      return errorResponse(res, 'Requesting office location is required', 400);
    }
    if (!userLocId || fromLocationId.toString() !== userLocId) {
      return errorResponse(res, 'You can only submit supply orders on behalf of your own office', 403);
    }

    const order = await supplyOrderService.createSupplyOrder({
      fromLocationId,
      items: req.body.items,
      userId: req.user._id
    });

    await logAudit(req, 'SUPPLY_ORDER_CREATE', 'SupplyOrder', order._id, {
      orderNo: order.orderNo,
      fromLocationId: order.fromLocationId,
      toLocationId: order.toLocationId
    });

    const populated = await populateOrder(SupplyOrder.findById(order._id));
    return successResponse(res, populated, 'Supply order submitted successfully', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to submit supply order', 400);
  }
};

const decideSupplyOrder = async (req, res) => {
  try {
    const existing = await SupplyOrder.findById(req.params.id);
    if (!existing) {
      return errorResponse(res, 'Supply order not found', 404);
    }

    const userLocId = getUserLocationId(req.user);
    if (!userLocId || existing.toLocationId.toString() !== userLocId) {
      return errorResponse(res, 'Only the parent supplying office Officer can approve or reject this order', 403);
    }

    const { decision, itemsApproved, decisionNote } = req.body;
    const order = await supplyOrderService.decideSupplyOrder({
      orderId: req.params.id,
      decision,
      itemsApproved,
      decisionNote,
      userId: req.user._id
    });

    await logAudit(req, `SUPPLY_ORDER_${decision.toUpperCase()}`, 'SupplyOrder', order._id, {
      orderNo: order.orderNo,
      decision,
      decisionNote: order.decisionNote
    });

    const populated = await populateOrder(SupplyOrder.findById(order._id));
    return successResponse(res, populated, `Supply order ${order.status} successfully`);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to decide supply order', 400);
  }
};

const cancelSupplyOrder = async (req, res) => {
  try {
    const existing = await SupplyOrder.findById(req.params.id);
    if (!existing) {
      return errorResponse(res, 'Supply order not found', 404);
    }

    const userLocId = getUserLocationId(req.user);
    if (!userLocId || existing.fromLocationId.toString() !== userLocId) {
      return errorResponse(res, 'Only the requesting office Officer can cancel this order', 403);
    }

    const order = await supplyOrderService.cancelSupplyOrder({
      orderId: req.params.id,
      userId: req.user._id
    });

    await logAudit(req, 'SUPPLY_ORDER_CANCEL', 'SupplyOrder', order._id, {
      orderNo: order.orderNo
    });

    const populated = await populateOrder(SupplyOrder.findById(order._id));
    return successResponse(res, populated, 'Supply order cancelled');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to cancel supply order', 400);
  }
};

const previewDispatch = async (req, res) => {
  try {
    const existing = await SupplyOrder.findById(req.params.id);
    if (!existing) {
      return errorResponse(res, 'Supply order not found', 404);
    }

    const userLocId = getUserLocationId(req.user);
    if (!userLocId || existing.toLocationId.toString() !== userLocId) {
      return errorResponse(res, 'Only the supplying office Distributer can preview dispatch batches', 403);
    }

    const previews = await supplyOrderService.previewDispatch(req.params.id);
    return successResponse(res, previews, 'FEFO dispatch batch preview generated');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to preview dispatch batches', 400);
  }
};

const dispatchSupplyOrder = async (req, res) => {
  try {
    const existing = await SupplyOrder.findById(req.params.id);
    if (!existing) {
      return errorResponse(res, 'Supply order not found', 404);
    }

    const userLocId = getUserLocationId(req.user);
    if (!userLocId || existing.toLocationId.toString() !== userLocId) {
      return errorResponse(res, 'Only the supplying office Distributer can dispatch this order', 403);
    }

    const order = await supplyOrderService.dispatchSupplyOrder({
      orderId: req.params.id,
      items: req.body.items || null,
      userId: req.user._id
    });

    await logAudit(req, 'SUPPLY_ORDER_DISPATCH', 'SupplyOrder', order._id, {
      orderNo: order.orderNo,
      fromLocationId: order.toLocationId,
      toLocationId: order.fromLocationId
    });

    const populated = await populateOrder(SupplyOrder.findById(order._id));
    return successResponse(res, populated, 'Supply order dispatched via FEFO successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to dispatch supply order', 400);
  }
};

const confirmSupplyOrderReceipt = async (req, res) => {
  try {
    const existing = await SupplyOrder.findById(req.params.id);
    if (!existing) {
      return errorResponse(res, 'Supply order not found', 404);
    }

    const userLocId = getUserLocationId(req.user);
    if (!userLocId || existing.fromLocationId.toString() !== userLocId) {
      return errorResponse(res, 'Only the receiving office Distributer can confirm receipt', 403);
    }

    const order = await supplyOrderService.confirmReceipt({
      orderId: req.params.id,
      receivedItems: req.body.receivedItems,
      shortageNote: req.body.shortageNote || '',
      userId: req.user._id
    });

    await logAudit(req, 'SUPPLY_ORDER_RECEIVE', 'SupplyOrder', order._id, {
      orderNo: order.orderNo,
      status: order.status,
      shortageNote: order.shortageNote
    });

    const populated = await populateOrder(SupplyOrder.findById(order._id));
    return successResponse(
      res,
      populated,
      order.status === 'received_with_shortage'
        ? 'Receipt confirmed with shortage flagged permanently'
        : 'Supply order receipt confirmed in full'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to confirm receipt', 400);
  }
};

module.exports = {
  getSupplyOrders,
  getSupplyOrderById,
  createSupplyOrder,
  decideSupplyOrder,
  cancelSupplyOrder,
  previewDispatch,
  dispatchSupplyOrder,
  confirmSupplyOrderReceipt
};

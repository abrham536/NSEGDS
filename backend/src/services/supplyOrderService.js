const mongoose = require('mongoose');
const SupplyOrder = require('../models/SupplyOrder');
const MonthlyAllocation = require('../models/MonthlyAllocation');
const Location = require('../models/Location');
const Inventory = require('../models/Inventory');
const Counter = require('../models/Counter');
const User = require('../models/User');
const Beneficiary = require('../models/Beneficiary');
const QuotaRule = require('../models/QuotaRule');
const QuotaBalance = require('../models/QuotaBalance');
const Goods = require('../models/Goods');
const inventoryService = require('./inventoryService');
const { normalizeRole } = require('../middleware/auth');
const { notifyUsers, resolveNotificationsForRef } = require('../utils/notify');
const { getEthiopianPeriodKey } = require('../utils/ethiopianDate');
const { computeAllowedQuota } = require('../utils/quotaHelper');

const generateOrderNo = async (session = null) => {
  const year = new Date().getFullYear();
  const seq = await Counter.getNextSequence(`ORD-${year}`, session);
  return `ORD-${year}-${String(seq).padStart(4, '0')}`;
};

/**
 * Returns available unexpired inventory quantity per goodsId for an office.
 */
const getAvailableStockMap = async (locationId, session = null) => {
  const now = new Date();
  const batches = await Inventory.find({
    locationId,
    status: 'available',
    quantity: { $gt: 0 },
    expiryDate: { $gt: now }
  })
    .session(session || null)
    .lean();

  const map = {};
  for (const b of batches) {
    const gid = b.goodsId.toString();
    map[gid] = (map[gid] || 0) + b.quantity;
  }
  return map;
};

/**
 * W2 Step 1 (BR-01): Child office Officer submits order to direct parent office.
 */
const createSupplyOrder = async ({ fromLocationId, items, userId }) => {
  const fromLocation = await Location.findById(fromLocationId);
  if (!fromLocation) {
    throw new Error('Requesting office not found');
  }
  if (!fromLocation.parentId) {
    throw new Error('Zone level cannot submit a supply order (top level)');
  }

  const toLocationId = fromLocation.parentId;
  const orderNo = await generateOrderNo();

  const formattedItems = items.map(item => ({
    goodsId: item.goodsId,
    quantityRequested: Number(item.quantityRequested),
    quantityApproved: 0,
    quantitySent: 0,
    quantityReceived: 0,
    shortageQuantity: 0,
    dispatchedBatches: []
  }));

  const order = await SupplyOrder.create({
    orderNo,
    fromLocationId,
    toLocationId,
    items: formattedItems,
    status: 'pending',
    requestedBy: userId
  });

  await notifyUsers({
    locationId: toLocationId,
    roles: ['zone_officer', 'woreda_officer'],
    category: 'workflow',
    type: 'order_submitted',
    refType: 'SupplyOrder',
    refId: order._id,
    message: `New supply order ${orderNo} submitted by ${fromLocation.name} for review.`
  });

  return order;
};

/**
 * W2 Step 2 (BR-02): Parent Officer approves (full or partial, capped at available unexpired stock) or rejects with reason.
 * Approval does NOT reserve or deduct stock.
 */
const decideSupplyOrder = async ({ orderId, decision, itemsApproved, decisionNote, userId }) => {
  const order = await SupplyOrder.findById(orderId);
  if (!order) {
    throw new Error('Supply order not found');
  }
  if (order.status !== 'pending') {
    throw new Error(`Cannot decide order with status '${order.status}'`);
  }

  if (decision === 'reject') {
    if (!decisionNote || !decisionNote.trim()) {
      throw new Error('A written reason is required to reject an order');
    }
    order.status = 'rejected';
    order.decidedBy = userId;
    order.decisionNote = decisionNote.trim();
    order.decidedAt = new Date();
    await order.save();

    await resolveNotificationsForRef({ refType: 'SupplyOrder', refId: order._id });

    await notifyUsers({
      userIds: [order.requestedBy],
      locationId: order.fromLocationId,
      roles: ['woreda_officer', 'kebele_officer'],
      category: 'workflow',
      type: 'order_rejected',
      refType: 'SupplyOrder',
      refId: order._id,
      message: `Supply order ${order.orderNo} was rejected: ${order.decisionNote}.`
    });

    return order;
  }

  if (decision === 'approve') {
    const stockMap = await getAvailableStockMap(order.toLocationId);

    if (itemsApproved && Array.isArray(itemsApproved) && itemsApproved.length > 0) {
      for (const appItem of itemsApproved) {
        const item = order.items.find(i => i.goodsId.toString() === appItem.goodsId.toString());
        if (item) {
          const qty = Number(appItem.quantityApproved);
          if (!Number.isFinite(qty) || qty < 0) {
            throw new Error('Approved quantity must be a valid non-negative number');
          }
          if (qty > item.quantityRequested) {
            throw new Error(
              `Approved quantity (${qty}) cannot exceed requested quantity (${item.quantityRequested})`
            );
          }
          item.quantityApproved = qty;
        }
      }
    } else {
      order.items.forEach(item => {
        item.quantityApproved = item.quantityRequested;
      });
    }

    let totalApproved = 0;
    for (const item of order.items) {
      if (item.quantityApproved > 0) {
        const available = stockMap[item.goodsId.toString()] || 0;
        if (item.quantityApproved > available) {
          throw new Error(
            `BR-02 Violation: Approved quantity (${item.quantityApproved}) exceeds parent office available unexpired stock (${available}).`
          );
        }
        totalApproved += item.quantityApproved;
      }
    }

    if (totalApproved <= 0) {
      throw new Error('At least one item must have an approved quantity greater than zero');
    }

    order.status = 'approved';
    order.decidedBy = userId;
    order.decisionNote = (decisionNote || 'Approved').trim();
    order.decidedAt = new Date();
    await order.save();

    await resolveNotificationsForRef({ refType: 'SupplyOrder', refId: order._id });

    // Notify Requester Officer and Sender Distributer
    await notifyUsers({
      userIds: [order.requestedBy],
      locationId: order.fromLocationId,
      roles: ['woreda_officer', 'kebele_officer'],
      category: 'workflow',
      type: 'order_approved',
      refType: 'SupplyOrder',
      refId: order._id,
      message: `Supply order ${order.orderNo} was approved and is queued for dispatch.`
    });
    await notifyUsers({
      locationId: order.toLocationId,
      roles: ['distributer'],
      category: 'workflow',
      type: 'order_approved',
      refType: 'SupplyOrder',
      refId: order._id,
      message: `Supply order ${order.orderNo} is approved and ready for FEFO dispatch.`
    });

    return order;
  }

  throw new Error(`Invalid decision: ${decision}`);
};

/**
 * Requester Officer cancels a pending order.
 */
const cancelSupplyOrder = async ({ orderId, userId }) => {
  const order = await SupplyOrder.findById(orderId);
  if (!order) {
    throw new Error('Supply order not found');
  }
  if (order.status !== 'pending') {
    throw new Error('Only pending orders can be cancelled');
  }

  order.status = 'cancelled';
  order.decidedBy = userId;
  order.decisionNote = 'Cancelled by requesting office';
  order.decidedAt = new Date();
  await order.save();

  await resolveNotificationsForRef({ refType: 'SupplyOrder', refId: order._id });

  await notifyUsers({
    locationId: order.toLocationId,
    roles: ['zone_officer', 'woreda_officer'],
    category: 'workflow',
    type: 'order_cancelled',
    refType: 'SupplyOrder',
    refId: order._id,
    message: `Supply order ${order.orderNo} was cancelled by the requesting office.`
  });

  return order;
};

/**
 * Preview FEFO batches before Sender Distributer confirms dispatch (W2 Step 3).
 */
const previewDispatch = async (orderId) => {
  const order = await SupplyOrder.findById(orderId).populate('items.goodsId', 'name nameAm unit');
  if (!order) {
    throw new Error('Supply order not found');
  }
  if (order.status !== 'approved') {
    throw new Error(`Dispatch preview is only available for approved orders (current: ${order.status})`);
  }

  const previews = [];
  for (const item of order.items) {
    if (item.quantityApproved <= 0) continue;
    const goodsId = item.goodsId._id || item.goodsId;
    const preview = await inventoryService.previewBatchesFEFO({
      locationId: order.toLocationId,
      goodsId,
      quantityRequired: item.quantityApproved
    });
    previews.push({
      goods: item.goodsId,
      quantityApproved: item.quantityApproved,
      ...preview
    });
  }

  return previews;
};

/**
 * W2 Step 3 (BR-03, BR-06): Sender Distributer dispatches approved order via FEFO.
 */
const dispatchSupplyOrder = async ({ orderId, items = null, userId }) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const order = await SupplyOrder.findById(orderId).session(session);
    if (!order) {
      throw new Error('Supply order not found');
    }
    if (order.status !== 'approved') {
      throw new Error(`Order must be 'approved' before dispatch. Current status: '${order.status}'`);
    }

    if (order.assignedDistributerId || order.collectionLetterNo) {
      const assignedUser = order.assignedDistributerId
        ? await User.findById(order.assignedDistributerId).session(session).lean()
        : null;
      if (
        !assignedUser ||
        assignedUser.status !== 'active' ||
        normalizeRole(assignedUser.role) !== 'distributer' ||
        !assignedUser.locationId ||
        assignedUser.locationId.toString() !== order.fromLocationId.toString()
      ) {
        const err = new Error(
          'Cannot dispatch: assigned collector must be an active registered Distributer of the receiving office'
        );
        err.statusCode = 400;
        throw err;
      }
    }

    for (const orderItem of order.items) {
      if (orderItem.quantityApproved <= 0) continue;

      let qtyToSend = orderItem.quantityApproved;
      if (items && Array.isArray(items)) {
        const override = items.find(i => i.goodsId.toString() === orderItem.goodsId.toString());
        if (override) {
          qtyToSend = Number(override.quantitySent);
        }
      }

      if (qtyToSend <= 0 || qtyToSend > orderItem.quantityApproved) {
        throw new Error(
          `Dispatch quantity (${qtyToSend}) must be > 0 and cannot exceed approved quantity (${orderItem.quantityApproved})`
        );
      }

      const consumed = await inventoryService.deductStockFEFO({
        locationId: order.toLocationId,
        goodsId: orderItem.goodsId,
        quantityRequired: qtyToSend,
        movementType: 'transfer_out',
        refType: 'supply_order',
        refId: order._id,
        reason: `Supply order dispatch ${order.orderNo}`,
        userId,
        session
      });

      orderItem.quantitySent = qtyToSend;
      orderItem.dispatchedBatches = consumed.map(c => ({
        batchNumber: c.batchNumber,
        expiryDate: c.expiryDate,
        quantitySent: c.quantity
      }));
    }

    const senderLocation = await Location.findById(order.toLocationId).session(session);
    const receiverLocation = await Location.findById(order.fromLocationId).session(session);
    const officeCode = (senderLocation?.code || senderLocation?.name || 'OFFICE')
      .toString()
      .toUpperCase()
      .trim()
      .replace(/\s+/g, '-');
    const dispatchDate = new Date();
    const yyyy = String(dispatchDate.getFullYear());
    const mm = String(dispatchDate.getMonth() + 1).padStart(2, '0');
    const tnSeq = await Counter.getNextSequence(`TN-${officeCode}-${yyyy}-${mm}`, session);
    const transferNoteNumber = `TN-${officeCode}-${yyyy}-${mm}-${String(tnSeq).padStart(4, '0')}`;

    order.transfer_note_number = transferNoteNumber;
    order.status = 'dispatched';
    order.dispatchedBy = userId;
    order.dispatchedAt = dispatchDate;
    await order.save({ session });

    if (order.allocationId) {
      await MonthlyAllocation.findByIdAndUpdate(
        order.allocationId,
        { status: 'dispatched' },
        { session }
      );
    }

    await session.commitTransaction();

    await resolveNotificationsForRef({ refType: 'SupplyOrder', refId: order._id });

    const letterPart = order.collectionLetterNo ? ` (Letter: ${order.collectionLetterNo})` : '';
    const senderName = senderLocation?.name || 'Parent office';
    const receiverName = receiverLocation?.name || 'Receiving office';

    await Promise.all([
      notifyUsers({
        userIds: [order.requestedBy, order.letterIssuedBy, order.assignedDistributerId].filter(Boolean),
        locationId: order.fromLocationId,
        roles: ['distributer', 'woreda_officer', 'kebele_officer'],
        category: 'workflow',
        type: 'order_dispatched',
        refType: 'SupplyOrder',
        refId: order._id,
        message: `Supply order ${order.orderNo}${letterPart} (Transfer Note: ${transferNoteNumber}) was dispatched by ${senderName} and is in transit to ${receiverName}.`
      }),
      notifyUsers({
        userIds: [order.decidedBy].filter(Boolean),
        locationId: order.toLocationId,
        roles: ['zone_officer', 'woreda_officer'],
        category: 'workflow',
        type: 'order_dispatched',
        refType: 'SupplyOrder',
        refId: order._id,
        message: `${senderName} Distributer dispatched supply order ${order.orderNo}${letterPart} (Transfer Note: ${transferNoteNumber}) to ${receiverName}.`
      })
    ]);

    return order;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

/**
 * Parent Distributer rejects collection when the person arriving is not the named Distributer
 * or fails verification. Resets MonthlyAllocation back to 'allocated' with the reason so the
 * receiving Officer can issue a new Collection Letter. No stock changes occur.
 */
const rejectCollection = async ({ orderId, reason, userId }) => {
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    const err = new Error('Rejection reason must be at least 5 characters');
    err.statusCode = 400;
    throw err;
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const order = await SupplyOrder.findById(orderId).session(session);
    if (!order) {
      const err = new Error('Supply order not found');
      err.statusCode = 404;
      throw err;
    }
    if (order.status !== 'approved') {
      const err = new Error(`Only approved orders awaiting pickup can be rejected (current: ${order.status})`);
      err.statusCode = 400;
      throw err;
    }
    if (!order.allocationId && !order.collectionLetterNo) {
      const err = new Error('Only collection-letter orders can be rejected for collector mismatch');
      err.statusCode = 400;
      throw err;
    }

    const now = new Date();
    order.status = 'rejected';
    order.collectionRejectionReason = cleanReason;
    order.collectionRejectedBy = userId;
    order.collectionRejectedAt = now;
    await order.save({ session });

    if (order.allocationId) {
      await MonthlyAllocation.findByIdAndUpdate(
        order.allocationId,
        {
          $set: {
            status: 'allocated',
            letterVerificationCode: '',
            letterIssuedBy: null,
            letterIssuedAt: null,
            assignedDistributerId: null,
            supplyOrderId: null,
            collectionRejectionReason: cleanReason,
            collectionRejectedBy: userId,
            collectionRejectedAt: now
          },
          $unset: { letterNo: 1 }
        },
        { session }
      );
    }

    await session.commitTransaction();

    await resolveNotificationsForRef({ refType: 'SupplyOrder', refId: order._id });

    const [senderLocation, receiverLocation] = await Promise.all([
      Location.findById(order.toLocationId).lean(),
      Location.findById(order.fromLocationId).lean()
    ]);
    const targetOfficerRole = receiverLocation?.type === 'kebele' ? 'kebele_officer' : 'woreda_officer';
    const letterPart = order.collectionLetterNo ? ` (${order.collectionLetterNo})` : '';

    await notifyUsers({
      userIds: [order.requestedBy, order.letterIssuedBy].filter(Boolean),
      locationId: order.fromLocationId,
      roles: [targetOfficerRole],
      category: 'workflow',
      type: 'collection_rejected',
      refType: 'MonthlyAllocation',
      refId: order.allocationId || order._id,
      message: `${senderLocation?.name || 'Parent'} Distributer rejected collection for order ${order.orderNo}${letterPart}: "${cleanReason}". Please issue a new Collection Letter.`
    });

    return order;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

/**
 * W2 Step 4 (BR-03, BR-04): Receiver Distributer confirms physical quantities received.
 * Requires matching transfer_note_number; requires receipt_remark (>=10 chars) on shortage.
 * Adds stock to receiver only now inside one transaction.
 */
const confirmReceipt = async ({
  orderId,
  transfer_note_number,
  receivedItems,
  receipt_remark = null,
  shortageNote = '',
  userId
}) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const order = await SupplyOrder.findById(orderId).session(session);
    if (!order) {
      throw new Error('Supply order not found');
    }
    if (order.status !== 'dispatched') {
      throw new Error(`Cannot confirm receipt for order with status '${order.status}'`);
    }

    const providedTN = String(transfer_note_number || '').trim().toUpperCase();
    const expectedTN = String(order.transfer_note_number || '').trim().toUpperCase();
    if (!providedTN) {
      throw new Error('Transfer note number is required to confirm receipt');
    }
    if (!expectedTN || providedTN !== expectedTN) {
      throw new Error('Transfer note number does not match this supply order');
    }

    let hasShortage = false;

    for (const orderItem of order.items) {
      if (orderItem.quantitySent <= 0) continue;

      const rec = (receivedItems || []).find(r => r.goodsId.toString() === orderItem.goodsId.toString());
      if (!rec) {
        throw new Error('Received quantity must be provided for every dispatched item');
      }
      const qtyReceived = Number(rec.quantityReceived);

      if (!Number.isFinite(qtyReceived) || qtyReceived < 0) {
        throw new Error('Received quantity must be zero or positive');
      }
      if (qtyReceived > orderItem.quantitySent) {
        throw new Error(
          `Received quantity (${qtyReceived}) cannot exceed dispatched quantity (${orderItem.quantitySent})`
        );
      }

      orderItem.quantityReceived = qtyReceived;
      orderItem.shortageQuantity = Number((orderItem.quantitySent - qtyReceived).toFixed(4));
      if (orderItem.shortageQuantity > 0) {
        hasShortage = true;
      }

      // Allocate received quantity across dispatched batches in FEFO order
      let remainingToCredit = qtyReceived;
      for (const batch of orderItem.dispatchedBatches) {
        if (remainingToCredit <= 0) break;
        const creditQty = Math.min(batch.quantitySent, remainingToCredit);
        remainingToCredit -= creditQty;

        if (creditQty > 0) {
          await inventoryService.receiveStock({
            locationId: order.fromLocationId,
            goodsId: orderItem.goodsId,
            batchNumber: batch.batchNumber,
            quantity: creditQty,
            expiryDate: batch.expiryDate,
            receivedDate: new Date(),
            refType: 'supply_order',
            refId: order._id,
            reason: `Supply order receipt ${order.orderNo} (${expectedTN})`,
            userId,
            session
          });
        }
      }
    }

    const remark = String(receipt_remark ?? shortageNote ?? '').trim();
    if (hasShortage && remark.length < 10) {
      throw new Error('A receipt remark of at least 10 characters is required when received quantity is less than sent quantity');
    }

    order.status = hasShortage ? 'received_with_shortage' : 'received';
    order.receivedBy = userId;
    order.receivedAt = new Date();
    order.receipt_remark = remark ? remark : null;
    order.shortageNote = remark;

    await order.save({ session });

    if (order.allocationId) {
      await MonthlyAllocation.findByIdAndUpdate(
        order.allocationId,
        { status: order.status },
        { session }
      );
    }

    await session.commitTransaction();

    const [senderLoc, receiverLoc] = await Promise.all([
      Location.findById(order.toLocationId).select('name').lean(),
      Location.findById(order.fromLocationId).select('name').lean()
    ]);
    const letterPart = order.collectionLetterNo ? ` (Letter: ${order.collectionLetterNo})` : '';

    // Notify Officers at BOTH levels (and supplying Distributer)
    await resolveNotificationsForRef({ refType: 'SupplyOrder', refId: order._id });
    const notifyType = hasShortage ? 'order_shortage' : 'order_received';
    const notifyMsg = hasShortage
      ? `Shortage reported on supply order ${order.orderNo}${letterPart} (${expectedTN}) from ${senderLoc?.name || 'supplier'} to ${receiverLoc?.name || 'receiver'}: ${remark}`
      : `Supply order ${order.orderNo}${letterPart} (${expectedTN}) from ${senderLoc?.name || 'supplier'} was accepted in full by ${receiverLoc?.name || 'receiver'}.`;

    await Promise.all([
      notifyUsers({
        userIds: [order.requestedBy, order.letterIssuedBy].filter(Boolean),
        locationId: order.fromLocationId,
        roles: ['woreda_officer', 'kebele_officer'],
        category: hasShortage ? 'alert' : 'workflow',
        type: notifyType,
        refType: 'SupplyOrder',
        refId: order._id,
        message: notifyMsg
      }),
      notifyUsers({
        userIds: [order.decidedBy, order.dispatchedBy].filter(Boolean),
        locationId: order.toLocationId,
        roles: ['zone_officer', 'woreda_officer', 'distributer'],
        category: hasShortage ? 'alert' : 'workflow',
        type: notifyType,
        refType: 'SupplyOrder',
        refId: order._id,
        message: notifyMsg
      })
    ]);

    return order;
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

/**
 * Approving Officer acknowledges a shortage (accepted | under_investigation) with required reason (>=10 chars).
 * If the original decidedBy officer is inactive, any other active officer of the same toLocationId may acknowledge.
 * Notifies receiver Distributer and requester Officer.
 */
const acknowledgeShortage = async ({ orderId, shortage_status, shortage_reason, userId }) => {
  const order = await SupplyOrder.findById(orderId);
  if (!order) {
    throw new Error('Supply order not found');
  }
  if (order.status !== 'received_with_shortage') {
    throw new Error(`Shortage acknowledgement is only allowed for orders with status 'received_with_shortage' (current: '${order.status}')`);
  }
  if (!order.decidedBy) {
    const err = new Error('Only the approving Officer of this supply order may acknowledge its shortage');
    err.statusCode = 403;
    throw err;
  }

  let originalOfficerInactive = false;
  const originalDecidedBy = order.decidedBy;

  if (order.decidedBy.toString() !== userId.toString()) {
    const [originalOfficer, actingOfficer] = await Promise.all([
      User.findById(order.decidedBy).select('status').lean(),
      User.findById(userId).select('role locationId status').lean()
    ]);

    if (originalOfficer && originalOfficer.status === 'active') {
      const err = new Error('Only the approving Officer of this supply order may acknowledge its shortage');
      err.statusCode = 403;
      throw err;
    }

    const actingRole = normalizeRole(actingOfficer?.role);
    const actingLocId = actingOfficer?.locationId ? actingOfficer.locationId.toString() : null;
    if (
      !actingOfficer ||
      actingOfficer.status !== 'active' ||
      !['zone_officer', 'woreda_officer'].includes(actingRole) ||
      !actingLocId ||
      actingLocId !== order.toLocationId.toString()
    ) {
      const err = new Error('Only an active Officer of the supplying office may acknowledge this shortage');
      err.statusCode = 403;
      throw err;
    }

    originalOfficerInactive = true;
  }

  if (!['accepted', 'under_investigation'].includes(shortage_status)) {
    throw new Error('Shortage status must be accepted or under_investigation');
  }
  const cleanReason = String(shortage_reason || '').trim();
  if (cleanReason.length < 10) {
    throw new Error('Shortage reason must be at least 10 characters');
  }

  const previousStatus = order.shortage_status;
  order.shortage_status = shortage_status;
  order.shortage_reason = cleanReason;
  order.shortageAcknowledgedBy = userId;
  order.shortageAcknowledgedAt = new Date();
  await order.save();

  const statusLabel = shortage_status === 'accepted' ? 'Accepted' : 'Under Investigation';
  const msg = `Shortage on supply order ${order.orderNo} (${order.transfer_note_number || 'N/A'}) marked as ${statusLabel}: ${cleanReason}`;

  await Promise.all([
    notifyUsers({
      userIds: [order.receivedBy].filter(Boolean),
      locationId: order.fromLocationId,
      roles: ['distributer'],
      category: shortage_status === 'under_investigation' ? 'alert' : 'workflow',
      type: 'order_shortage_acknowledged',
      refType: 'SupplyOrder',
      refId: order._id,
      message: msg
    }),
    notifyUsers({
      userIds: [order.requestedBy].filter(Boolean),
      locationId: order.fromLocationId,
      roles: ['woreda_officer', 'kebele_officer'],
      category: shortage_status === 'under_investigation' ? 'alert' : 'workflow',
      type: 'order_shortage_acknowledged',
      refType: 'SupplyOrder',
      refId: order._id,
      message: msg
    })
  ]);

  return { order, previousStatus, originalOfficerInactive, originalDecidedBy };
};

/**
 * Proportional fair-share allocator with largest-remainder rounding.
 * Guarantees sum(allocated) <= pool and never exceeds each bucket's demand.
 */
const allocateFairShare = (pool, buckets) => {
  const safePool = Math.max(0, Number(pool) || 0);
  const totalDemand = buckets.reduce((sum, b) => sum + Math.max(0, Number(b.demand) || 0), 0);
  const result = {};

  if (totalDemand <= 0 || safePool <= 0) {
    buckets.forEach(b => {
      result[b.key] = 0;
    });
    return result;
  }

  if (safePool >= totalDemand) {
    buckets.forEach(b => {
      result[b.key] = Math.round(Math.max(0, Number(b.demand) || 0) * 100) / 100;
    });
    return result;
  }

  const intPool = Math.floor(safePool);
  const rows = buckets.map(b => {
    const demand = Math.max(0, Number(b.demand) || 0);
    const exact = (intPool * demand) / totalDemand;
    const floored = Math.min(Math.floor(demand), Math.floor(exact));
    return {
      key: b.key,
      demand,
      allocated: floored,
      remainder: exact - floored
    };
  });

  let remaining = intPool - rows.reduce((s, r) => s + r.allocated, 0);
  rows.sort((a, b) => b.remainder - a.remainder);
  for (const row of rows) {
    if (remaining <= 0) break;
    if (row.allocated + 1 <= row.demand) {
      row.allocated += 1;
      remaining -= 1;
    }
  }

  rows.forEach(r => {
    result[r.key] = r.allocated;
  });
  return result;
};

/**
 * Computes monthly Ethiopian-calendar quota demand across verified households and
 * balances available stock fairly across Gots (at Kebele) or child offices (at Woreda/Zone).
 */
const getQuotaAllocationPlan = async (locationId) => {
  const office = await Location.findById(locationId).lean();
  if (!office) {
    throw new Error('Office location not found');
  }

  const periodKey = getEthiopianPeriodKey(new Date());
  const [activeGoods, activeRules, officeStock] = await Promise.all([
    Goods.find({ status: 'active' }).sort({ name: 1 }).lean(),
    QuotaRule.find({ active: true }).lean(),
    getAvailableStockMap(office._id)
  ]);

  const ruleByGoods = new Map();
  activeRules.forEach(r => {
    if (r.goodsId) ruleByGoods.set(r.goodsId.toString(), r);
  });

  const computeHouseholdsDemand = async (kebeleIds, groupKeyFn) => {
    const households = await Beneficiary.find({
      kebeleId: { $in: kebeleIds },
      status: 'verified'
    })
      .select('_id familySize got kebeleId')
      .lean();

    const benIds = households.map(h => h._id);
    const balances =
      benIds.length > 0
        ? await QuotaBalance.find({ beneficiaryId: { $in: benIds }, periodKey }).lean()
        : [];

    const usedMap = new Map();
    balances.forEach(b => {
      usedMap.set(`${b.beneficiaryId.toString()}:${b.goodsId.toString()}`, b.used || 0);
    });

    const groups = new Map();
    for (const h of households) {
      const gKey = groupKeyFn(h);
      if (!groups.has(gKey)) {
        groups.set(gKey, { householdsCount: 0, totalMembers: 0, byGoods: {} });
      }
      const g = groups.get(gKey);
      g.householdsCount += 1;
      g.totalMembers += h.familySize || 1;

      for (const good of activeGoods) {
        const gid = good._id.toString();
        const rule = ruleByGoods.get(gid);
        if (!rule) continue;
        const allowed = computeAllowedQuota(rule, h.familySize || 1);
        const used = usedMap.get(`${h._id.toString()}:${gid}`) || 0;
        const rem = Math.max(0, allowed - used);

        if (!g.byGoods[gid]) {
          g.byGoods[gid] = { allowed: 0, used: 0, remaining: 0 };
        }
        g.byGoods[gid].allowed += allowed;
        g.byGoods[gid].used += used;
        g.byGoods[gid].remaining += rem;
      }
    }

    return { householdsCount: households.length, groups };
  };

  if (office.type === 'kebele') {
    const { householdsCount, groups } = await computeHouseholdsDemand(
      [office._id],
      h => (h.got && h.got.trim()) || 'Got 01 (መሀል ሰፈር)'
    );

    const allGotNames = Array.from(
      new Set([...(office.gots || []), ...Array.from(groups.keys())])
    );

    const commodities = activeGoods.map(good => {
      const gid = good._id.toString();
      const rule = ruleByGoods.get(gid);
      const currentStock = officeStock[gid] || 0;

      let totalQuotaAllowed = 0;
      let alreadyDistributed = 0;
      let remainingQuotaDemand = 0;

      const gotBuckets = allGotNames.map(gotName => {
        const grp = groups.get(gotName);
        const metrics = grp?.byGoods[gid] || { allowed: 0, used: 0, remaining: 0 };
        totalQuotaAllowed += metrics.allowed;
        alreadyDistributed += metrics.used;
        remainingQuotaDemand += metrics.remaining;
        return { key: gotName, demand: metrics.remaining };
      });

      const fairMap = allocateFairShare(currentStock, gotBuckets);
      const byGot = allGotNames.map(gotName => {
        const grp = groups.get(gotName);
        const metrics = grp?.byGoods[gid] || { allowed: 0, used: 0, remaining: 0 };
        const fairAllocated = fairMap[gotName] || 0;
        const shortfall = Math.max(0, metrics.remaining - fairAllocated);
        return {
          got: gotName,
          householdsCount: grp?.householdsCount || 0,
          totalMembers: grp?.totalMembers || 0,
          quotaAllowed: metrics.allowed,
          alreadyUsed: metrics.used,
          remainingDemand: metrics.remaining,
          fairAllocated,
          shortfall,
          coveragePct:
            metrics.remaining > 0 ? Math.round((fairAllocated / metrics.remaining) * 100) : 100
        };
      });

      const netOrderRecommended = Math.max(0, remainingQuotaDemand - currentStock);

      return {
        goodsId: good._id,
        goodsName: good.name,
        goodsNameAm: good.nameAm,
        unit: good.unit,
        hasQuotaRule: Boolean(rule),
        currentStock,
        totalQuotaAllowed,
        alreadyDistributed,
        remainingQuotaDemand,
        netOrderRecommended,
        isBalancedWithoutShortage: currentStock >= remainingQuotaDemand,
        byGot
      };
    });

    return {
      office: { _id: office._id, name: office.name, type: office.type, code: office.code },
      periodKey,
      verifiedHouseholdsCount: householdsCount,
      commodities
    };
  }

  // Woreda or Zone: aggregate across direct child offices
  const children = await Location.find({ parentId: office._id, status: 'active' }).sort({ name: 1 }).lean();
  const childKebeleMap = new Map();
  const childScopeMap = new Map();
  const kebeleToChildMap = new Map();

  for (const child of children) {
    if (child.type === 'kebele') {
      childKebeleMap.set(child._id.toString(), [child._id]);
      childScopeMap.set(child._id.toString(), [child._id]);
      kebeleToChildMap.set(child._id.toString(), child._id.toString());
    } else if (child.type === 'woreda') {
      const kebeles = await Location.find({ parentId: child._id, status: 'active' }, '_id').lean();
      const kebeleIds = kebeles.map(k => k._id);
      childKebeleMap.set(child._id.toString(), kebeleIds);
      childScopeMap.set(child._id.toString(), [child._id, ...kebeleIds]);
      kebeleIds.forEach(kid => kebeleToChildMap.set(kid.toString(), child._id.toString()));
    }
  }

  const allDescendantKebeleIds = Array.from(childKebeleMap.values()).flat();
  const { householdsCount, groups } = await computeHouseholdsDemand(
    allDescendantKebeleIds,
    h => kebeleToChildMap.get(h.kebeleId.toString()) || h.kebeleId.toString()
  );

  // Stock held by each child office (and its Kebeles)
  const childStockMaps = {};
  await Promise.all(
    children.map(async child => {
      const scopeIds = childScopeMap.get(child._id.toString()) || [child._id];
      const now = new Date();
      const batches = await Inventory.find({
        locationId: { $in: scopeIds },
        status: 'available',
        quantity: { $gt: 0 },
        expiryDate: { $gt: now }
      }).lean();
      const map = {};
      batches.forEach(b => {
        const gid = b.goodsId.toString();
        map[gid] = (map[gid] || 0) + b.quantity;
      });
      childStockMaps[child._id.toString()] = map;
    })
  );

  const commodities = activeGoods.map(good => {
    const gid = good._id.toString();
    const rule = ruleByGoods.get(gid);
    const parentStock = officeStock[gid] || 0;

    let totalChildRemainingDemand = 0;
    let totalChildNetNeed = 0;

    const childBuckets = children.map(child => {
      const cid = child._id.toString();
      const grp = groups.get(cid);
      const metrics = grp?.byGoods[gid] || { allowed: 0, used: 0, remaining: 0 };
      const childStock = childStockMaps[cid]?.[gid] || 0;
      const netNeed = Math.max(0, metrics.remaining - childStock);
      totalChildRemainingDemand += metrics.remaining;
      totalChildNetNeed += netNeed;
      return { key: cid, demand: netNeed };
    });

    const fairMap = allocateFairShare(parentStock, childBuckets);
    const byChild = children.map(child => {
      const cid = child._id.toString();
      const grp = groups.get(cid);
      const metrics = grp?.byGoods[gid] || { allowed: 0, used: 0, remaining: 0 };
      const childStock = childStockMaps[cid]?.[gid] || 0;
      const netNeed = Math.max(0, metrics.remaining - childStock);
      const fairAllocated = fairMap[cid] || 0;
      return {
        locationId: child._id,
        name: child.name,
        code: child.code,
        type: child.type,
        householdsCount: grp?.householdsCount || 0,
        remainingQuotaDemand: metrics.remaining,
        childStock,
        netNeed,
        fairAllocated,
        coveragePct: netNeed > 0 ? Math.round((fairAllocated / netNeed) * 100) : 100
      };
    });

    const netOrderRecommended = office.parentId
      ? Math.max(0, totalChildNetNeed - parentStock)
      : 0;

    return {
      goodsId: good._id,
      goodsName: good.name,
      goodsNameAm: good.nameAm,
      unit: good.unit,
      hasQuotaRule: Boolean(rule),
      currentStock: parentStock,
      remainingQuotaDemand: totalChildRemainingDemand,
      totalChildNetNeed,
      netOrderRecommended,
      isBalancedWithoutShortage: parentStock >= totalChildNetNeed,
      byChild
    };
  });

  return {
    office: { _id: office._id, name: office.name, type: office.type, code: office.code },
    periodKey,
    verifiedHouseholdsCount: householdsCount,
    commodities
  };
};

module.exports = {
  getAvailableStockMap,
  allocateFairShare,
  getQuotaAllocationPlan,
  createSupplyOrder,
  decideSupplyOrder,
  cancelSupplyOrder,
  previewDispatch,
  dispatchSupplyOrder,
  rejectCollection,
  confirmReceipt,
  acknowledgeShortage
};

const Inventory = require('../models/Inventory');
const Distribution = require('../models/Distribution');
const Beneficiary = require('../models/Beneficiary');
const StockMovement = require('../models/StockMovement');
const MonthlyAllocation = require('../models/MonthlyAllocation');
const SupplyOrder = require('../models/SupplyOrder');
const Goods = require('../models/Goods');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, resolveScopedLocationFilter } = require('../utils/locationScope');
const { normalizeRole } = require('../middleware/auth');

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

/**
 * Resolves accessible location IDs specifically for Reports:
 * - distributer: STRICTLY own office only (never child Woredas/Kebeles).
 * - officers: existing hierarchy scope via getAccessibleLocationIds.
 */
const getReportAccessibleLocationIds = async (user) => {
  if (normalizeRole(user?.role) === 'distributer') {
    const locId = getUserLocationId(user);
    return locId ? [locId] : [];
  }
  return getAccessibleLocationIds(user);
};

const resolveReportLocationFilter = async (user, requestedLocationId = null) => {
  if (normalizeRole(user?.role) === 'distributer') {
    const ownLocId = getUserLocationId(user);
    if (!ownLocId) {
      return { authorized: false, filterValue: null };
    }
    if (requestedLocationId && requestedLocationId.toString() !== ownLocId) {
      return { authorized: false, filterValue: null };
    }
    return { authorized: true, filterValue: ownLocId };
  }
  return resolveScopedLocationFilter(user, requestedLocationId);
};

const getInventoryReport = async (req, res) => {
  try {
    const { locationId, goodsId } = req.query;
    const filter = { status: 'available' };

    const scope = await resolveReportLocationFilter(req.user, locationId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office inventory report', 403);
    }
    if (scope.filterValue) filter.locationId = scope.filterValue;

    if (goodsId) filter.goodsId = goodsId;

    const batches = await Inventory.find(filter)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm category unit priceCeiling')
      .sort({ 'locationId.name': 1, expiryDate: 1 });

    return successResponse(res, batches, 'Inventory report generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate inventory report', 500);
  }
};

const getDistributionReport = async (req, res) => {
  try {
    const { kebeleId, goodsId, periodKey, startDate, endDate } = req.query;
    const filter = {};

    const scope = await resolveReportLocationFilter(req.user, kebeleId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this Kebele distribution report', 403);
    }
    if (scope.filterValue) filter.kebeleId = scope.filterValue;

    if (periodKey) filter.periodKey = periodKey;
    if (goodsId) filter['items.goodsId'] = goodsId;

    if (startDate || endDate) {
      filter.distributedAt = {};
      if (startDate) filter.distributedAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filter.distributedAt.$lte = end;
      }
    }

    const distributions = await Distribution.find(filter)
      .populate('beneficiaryId', 'headName idNumber familySize phone')
      .populate('kebeleId', 'name nameAm code')
      .populate('items.goodsId', 'name nameAm unit category priceCeiling')
      .populate('distributedBy', 'fullName username')
      .sort({ distributedAt: -1 });

    // Calculate aggregated totals by good, official ETB value, and cash collected (excluding reversed and reversal records)
    const totalsByGoods = {};
    let totalEstimatedValueEtb = 0;
    let totalCashCollected = 0;
    let reversedCount = 0;

    distributions.forEach(d => {
      if (d.status === 'Reversed') {
        reversedCount += 1;
        return;
      }
      if (d.isReversalRecord) return;

      if (!d.paymentMethod || d.paymentMethod === 'CASH') {
        totalCashCollected = Number((totalCashCollected + Number(d.totalCash || 0)).toFixed(2));
      }

      d.items.forEach(item => {
        if (!item.goodsId) return;
        if (goodsId && item.goodsId._id.toString() !== goodsId.toString()) return;
        const name = item.goodsId.name;
        const unitPrice = Number(item.goodsId.priceCeiling || 0);
        const lineValue = Number(((item.quantity || 0) * unitPrice).toFixed(2));
        if (!totalsByGoods[name]) {
          totalsByGoods[name] = {
            goodsId: item.goodsId._id,
            goodsName: name,
            goodsNameAm: item.goodsId.nameAm,
            unit: item.goodsId.unit,
            unitPrice,
            totalQuantity: 0,
            estimatedValueEtb: 0
          };
        }
        totalsByGoods[name].totalQuantity = Number(
          (totalsByGoods[name].totalQuantity + item.quantity).toFixed(2)
        );
        totalsByGoods[name].estimatedValueEtb = Number(
          (totalsByGoods[name].estimatedValueEtb + lineValue).toFixed(2)
        );
        totalEstimatedValueEtb = Number((totalEstimatedValueEtb + lineValue).toFixed(2));
      });
    });

    return successResponse(res, {
      totalDistributions: distributions.filter(d => d.status !== 'Reversed' && !d.isReversalRecord).length,
      reversedCount,
      totalCashCollected,
      totalEstimatedValueEtb,
      totalsByGoods: Object.values(totalsByGoods),
      distributions
    }, 'Distribution report generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate distribution report', 500);
  }
};

const getBeneficiariesReport = async (req, res) => {
  try {
    const { woredaId, kebeleId, status } = req.query;
    const filter = {};

    const accessible = await getReportAccessibleLocationIds(req.user);
    if (kebeleId) {
      if (accessible && !accessible.some(id => id.toString() === kebeleId.toString())) {
        return errorResponse(res, 'Access denied for this Kebele beneficiaries report', 403);
      }
      filter.kebeleId = kebeleId;
    } else if (woredaId) {
      if (accessible && !accessible.some(id => id.toString() === woredaId.toString())) {
        return errorResponse(res, 'Access denied for this Woreda beneficiaries report', 403);
      }
      filter.woredaId = woredaId;
    } else if (accessible) {
      filter.$or = [{ kebeleId: { $in: accessible } }, { woredaId: { $in: accessible } }];
    }

    if (status) filter.status = status;

    const list = await Beneficiary.find(filter)
      .populate('kebeleId', 'name code')
      .populate('woredaId', 'name code')
      .sort({ createdAt: -1 });

    const totalBeneficiaries = list.length;
    const totalFamilyMembers = list.reduce((sum, b) => sum + (b.familySize || 1), 0);
    const byStatus = {
      registered: list.filter(b => b.status === 'registered').length,
      verified: list.filter(b => b.status === 'verified').length,
      returned: list.filter(b => b.status === 'returned').length,
      suspended: list.filter(b => b.status === 'suspended').length
    };

    return successResponse(res, {
      summary: {
        totalHouseholds: totalBeneficiaries,
        totalIndividualsServed: totalFamilyMembers,
        byStatus
      },
      beneficiaries: list
    }, 'Beneficiaries report generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate beneficiaries report', 500);
  }
};

const getStockMovementsReport = async (req, res) => {
  try {
    const { locationId, goodsId, type, startDate, endDate } = req.query;
    const filter = {};

    const scope = await resolveReportLocationFilter(req.user, locationId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office stock movements report', 403);
    }
    if (scope.filterValue) filter.locationId = scope.filterValue;

    if (goodsId) filter.goodsId = goodsId;
    if (type) filter.type = type;

    if (startDate || endDate) {
      filter.createdAt = {};
      if (startDate) filter.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        filter.createdAt.$lte = end;
      }
    }

    const movements = await StockMovement.find(filter)
      .populate('locationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm unit category')
      .populate('createdBy', 'fullName username role')
      .sort({ createdAt: -1 })
      .limit(500);

    const totalsMap = {};
    movements.forEach(m => {
      if (!m.goodsId) return;
      const key = m.goodsId._id.toString();
      if (!totalsMap[key]) {
        totalsMap[key] = {
          goodsId: m.goodsId._id,
          goodsName: m.goodsId.name,
          goodsNameAm: m.goodsId.nameAm,
          unit: m.goodsId.unit || '',
          totalIn: 0,
          totalOut: 0
        };
      }
      if (m.quantityChange >= 0) {
        totalsMap[key].totalIn = Number((totalsMap[key].totalIn + m.quantityChange).toFixed(2));
      } else {
        totalsMap[key].totalOut = Number((totalsMap[key].totalOut + Math.abs(m.quantityChange)).toFixed(2));
      }
    });

    return successResponse(res, {
      summary: {
        totalMovements: movements.length
      },
      totalsByGoods: Object.values(totalsMap),
      movements
    }, 'Stock movements report generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate stock movements report', 500);
  }
};

const getAllocationsReport = async (req, res) => {
  try {
    const { locationId, goodsId, periodKey, level, status } = req.query;
    const accessible = await getReportAccessibleLocationIds(req.user);

    const filter = {};
    if (locationId) {
      if (accessible && !accessible.some(id => id.toString() === locationId.toString())) {
        return errorResponse(res, 'Access denied for this office allocations report', 403);
      }
      filter.$or = [{ fromLocationId: locationId }, { toLocationId: locationId }];
    } else if (accessible) {
      filter.$or = [{ fromLocationId: { $in: accessible } }, { toLocationId: { $in: accessible } }];
    }

    if (goodsId) filter.goodsId = goodsId;
    if (periodKey) filter.periodKey = periodKey;
    if (level) filter.level = level;
    if (status) filter.status = status;

    const allocations = await MonthlyAllocation.find(filter)
      .populate('fromLocationId', 'name nameAm code type')
      .populate('toLocationId', 'name nameAm code type')
      .populate('goodsId', 'name nameAm unit category priceCeiling')
      .populate('allocatedBy', 'fullName username')
      .populate('letterIssuedBy', 'fullName username')
      .populate('assignedDistributerId', 'fullName username phone')
      .populate('supplyOrderId', 'orderNo transfer_note_number status')
      .sort({ periodKey: -1, createdAt: -1 });

    const totalsByGoods = {};
    let totalEstimatedValueEtb = 0;
    let lettersIssued = 0;
    let dispatched = 0;
    let received = 0;
    let shortages = 0;

    allocations.forEach(a => {
      const qty = Number(a.allocatedQuantity || 0);
      const price = Number(a.unitPrice ?? a.goodsId?.priceCeiling ?? 0);
      const val = Number((qty * price).toFixed(2));
      totalEstimatedValueEtb = Number((totalEstimatedValueEtb + val).toFixed(2));
      if (a.letterNo) lettersIssued += 1;
      if (a.status === 'dispatched') dispatched += 1;
      if (a.status === 'received') received += 1;
      if (a.status === 'received_with_shortage') shortages += 1;

      const gName = a.goodsId?.name || 'Commodity';
      if (!totalsByGoods[gName]) {
        totalsByGoods[gName] = {
          goodsId: a.goodsId?._id || null,
          goodsName: gName,
          goodsNameAm: a.goodsId?.nameAm || gName,
          unit: a.goodsId?.unit || '',
          totalQuantity: 0,
          estimatedValueEtb: 0
        };
      }
      totalsByGoods[gName].totalQuantity = Number((totalsByGoods[gName].totalQuantity + qty).toFixed(2));
      totalsByGoods[gName].estimatedValueEtb = Number((totalsByGoods[gName].estimatedValueEtb + val).toFixed(2));
    });

    return successResponse(
      res,
      {
        summary: {
          totalAllocations: allocations.length,
          lettersIssued,
          dispatched,
          received,
          shortages,
          totalEstimatedValueEtb
        },
        totalsByGoods: Object.values(totalsByGoods),
        allocations
      },
      'Monthly allocations report generated'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to generate allocations report', 500);
  }
};

const getReconciliationReport = async (req, res) => {
  try {
    const { locationId, goodsId, status, startDate, endDate } = req.query;
    const accessible = await getReportAccessibleLocationIds(req.user);

    const orderFilter = {
      status: status || { $in: ['dispatched', 'received', 'received_with_shortage'] }
    };
    const moveFilter = {
      type: { $in: ['write_off', 'adjustment'] }
    };

    if (locationId) {
      if (accessible && !accessible.some(id => id.toString() === locationId.toString())) {
        return errorResponse(res, 'Access denied for this office reconciliation report', 403);
      }
      orderFilter.$or = [{ fromLocationId: locationId }, { toLocationId: locationId }];
      moveFilter.locationId = locationId;
    } else if (accessible) {
      orderFilter.$or = [{ fromLocationId: { $in: accessible } }, { toLocationId: { $in: accessible } }];
      moveFilter.locationId = { $in: accessible };
    }

    if (goodsId) {
      orderFilter['items.goodsId'] = goodsId;
      moveFilter.goodsId = goodsId;
    }

    if (startDate || endDate) {
      const dateRange = {};
      if (startDate) dateRange.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        dateRange.$lte = end;
      }
      orderFilter.createdAt = dateRange;
      moveFilter.createdAt = dateRange;
    }

    const [orders, adjustments] = await Promise.all([
      SupplyOrder.find(orderFilter)
        .populate('fromLocationId', 'name code type')
        .populate('toLocationId', 'name code type')
        .populate('items.goodsId', 'name nameAm unit priceCeiling')
        .populate('assignedDistributerId', 'fullName username')
        .sort({ updatedAt: -1 })
        .limit(300),
      StockMovement.find(moveFilter)
        .populate('locationId', 'name code type')
        .populate('goodsId', 'name nameAm unit priceCeiling')
        .populate('createdBy', 'fullName username')
        .sort({ createdAt: -1 })
        .limit(200)
    ]);

    const totalsByGoods = {};
    const ensureGood = (g) => {
      if (!g) return null;
      const key = g._id.toString();
      if (!totalsByGoods[key]) {
        totalsByGoods[key] = {
          goodsId: g._id,
          goodsName: g.name,
          goodsNameAm: g.nameAm || g.name,
          unit: g.unit || '',
          dispatchedQty: 0,
          receivedQty: 0,
          shortageQty: 0,
          writeOffQty: 0
        };
      }
      return totalsByGoods[key];
    };

    let totalShortageValueEtb = 0;
    let receivedInFull = 0;
    let withShortage = 0;
    let inTransit = 0;

    orders.forEach(o => {
      if (o.status === 'received') receivedInFull += 1;
      else if (o.status === 'received_with_shortage') withShortage += 1;
      else if (o.status === 'dispatched') inTransit += 1;

      (o.items || []).forEach(it => {
        if (!it.goodsId) return;
        if (goodsId && (it.goodsId._id || it.goodsId).toString() !== goodsId.toString()) return;
        const sent = Number(it.quantitySent || 0);
        const recv = Number(it.quantityReceived || 0);
        const short = Number(it.shortageQuantity || 0);
        const price = Number(it.goodsId.priceCeiling || 0);
        const entry = ensureGood(it.goodsId);
        if (entry) {
          entry.dispatchedQty = Number((entry.dispatchedQty + sent).toFixed(2));
          entry.receivedQty = Number((entry.receivedQty + recv).toFixed(2));
          entry.shortageQty = Number((entry.shortageQty + short).toFixed(2));
        }
        totalShortageValueEtb = Number((totalShortageValueEtb + short * price).toFixed(2));
      });
    });

    adjustments.forEach(m => {
      if (m.type === 'write_off' && m.goodsId) {
        const entry = ensureGood(m.goodsId);
        if (entry) {
          entry.writeOffQty = Number((entry.writeOffQty + Math.abs(Number(m.quantityChange || 0))).toFixed(2));
        }
      }
    });

    return successResponse(
      res,
      {
        summary: {
          totalTransfers: orders.length,
          receivedInFull,
          withShortage,
          inTransit,
          totalShortageValueEtb
        },
        totalsByGoods: Object.values(totalsByGoods),
        orders,
        adjustments
      },
      'Transfer and shortage reconciliation report generated'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to generate reconciliation report', 500);
  }
};

/**
 * Simple item-by-item report: Received, Given Out, Left (never adds different units together).
 * "Given Out" = sent to the lower office (transfer_out), or given to households at Kebele (distribution - reversal).
 * Distributers strictly see only their own office store.
 */
const getStoreItemsReport = async (req, res) => {
  try {
    const { locationId, goodsId } = req.query;
    const scope = await resolveReportLocationFilter(req.user, locationId);
    if (!scope.authorized) {
      return errorResponse(res, 'Access denied for this office report', 403);
    }

    const invFilter = {};
    const moveFilter = {};
    if (scope.filterValue) {
      invFilter.locationId = scope.filterValue;
      moveFilter.locationId = scope.filterValue;
    }
    if (goodsId) {
      invFilter.goodsId = goodsId;
      moveFilter.goodsId = goodsId;
    }

    const now = new Date();
    const [batches, movements] = await Promise.all([
      Inventory.find(invFilter)
        .populate('goodsId', 'name nameAm unit category')
        .lean(),
      StockMovement.find(moveFilter)
        .populate('goodsId', 'name nameAm unit category')
        .lean()
    ]);

    const itemMap = new Map();
    const ensureItem = (goodsDoc) => {
      if (!goodsDoc) return null;
      const gId = (goodsDoc._id || goodsDoc).toString();
      if (!itemMap.has(gId)) {
        itemMap.set(gId, {
          goodsId: gId,
          goodsName: goodsDoc.name || 'Unknown Item',
          goodsNameAm: goodsDoc.nameAm || goodsDoc.name || 'Unknown Item',
          unit: goodsDoc.unit || '',
          received: 0,
          givenOut: 0,
          left: 0,
          nearestExpiry: null
        });
      }
      return itemMap.get(gId);
    };

    for (const b of batches) {
      const entry = ensureItem(b.goodsId);
      if (!entry) continue;
      const exp = b.expiryDate ? new Date(b.expiryDate) : null;
      const isExpired = exp ? exp <= now || b.status === 'expired' : b.status === 'expired';
      if (!isExpired && b.status === 'available') {
        entry.left = Number((entry.left + Number(b.quantity || 0)).toFixed(2));
        if (exp && (!entry.nearestExpiry || exp < new Date(entry.nearestExpiry))) {
          entry.nearestExpiry = exp;
        }
      }
    }

    for (const m of movements) {
      const entry = ensureItem(m.goodsId);
      if (!entry) continue;
      const qty = Math.abs(Number(m.quantityChange || 0));
      if (m.type === 'receipt' || m.type === 'transfer_in') {
        entry.received = Number((entry.received + qty).toFixed(2));
      } else if (m.type === 'transfer_out' || m.type === 'distribution') {
        entry.givenOut = Number((entry.givenOut + qty).toFixed(2));
      } else if (m.type === 'reversal') {
        entry.givenOut = Math.max(0, Number((entry.givenOut - qty).toFixed(2)));
      }
    }

    const items = Array.from(itemMap.values()).sort((a, b) => a.goodsName.localeCompare(b.goodsName));

    return successResponse(res, { items }, 'Store items report generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate store items report', 500);
  }
};

module.exports = {
  getInventoryReport,
  getDistributionReport,
  getBeneficiariesReport,
  getStockMovementsReport,
  getAllocationsReport,
  getReconciliationReport,
  getStoreItemsReport
};

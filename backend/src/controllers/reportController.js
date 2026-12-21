const Inventory = require('../models/Inventory');
const Distribution = require('../models/Distribution');
const Beneficiary = require('../models/Beneficiary');
const StockMovement = require('../models/StockMovement');
const MonthlyAllocation = require('../models/MonthlyAllocation');
const SupplyOrder = require('../models/SupplyOrder');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, resolveScopedLocationFilter } = require('../utils/locationScope');

const getInventoryReport = async (req, res) => {
  try {
    const { locationId, goodsId } = req.query;
    const filter = { status: 'available' };

    const scope = await resolveScopedLocationFilter(req.user, locationId);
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

    const scope = await resolveScopedLocationFilter(req.user, kebeleId);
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

    // Calculate aggregated totals by good and official ETB value (excluding reversed and reversal records)
    const totalsByGoods = {};
    let totalEstimatedValueEtb = 0;
    distributions.forEach(d => {
      if (d.status === 'Reversed' || d.isReversalRecord) return;
      d.items.forEach(item => {
        if (!item.goodsId) return;
        if (goodsId && item.goodsId._id.toString() !== goodsId.toString()) return;
        const name = item.goodsId.name;
        const unitPrice = Number(item.goodsId.priceCeiling || 0);
        const lineValue = Number(((item.quantity || 0) * unitPrice).toFixed(2));
        if (!totalsByGoods[name]) {
          totalsByGoods[name] = {
            goodsName: name,
            goodsNameAm: item.goodsId.nameAm,
            unit: item.goodsId.unit,
            unitPrice,
            totalQuantity: 0,
            estimatedValueEtb: 0
          };
        }
        totalsByGoods[name].totalQuantity += item.quantity;
        totalsByGoods[name].estimatedValueEtb = Number(
          (totalsByGoods[name].estimatedValueEtb + lineValue).toFixed(2)
        );
        totalEstimatedValueEtb = Number((totalEstimatedValueEtb + lineValue).toFixed(2));
      });
    });

    return successResponse(res, {
      totalDistributions: distributions.filter(d => d.status !== 'Reversed' && !d.isReversalRecord).length,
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

    const accessible = await getAccessibleLocationIds(req.user);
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

    const scope = await resolveScopedLocationFilter(req.user, locationId);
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

    let totalIn = 0;
    let totalOut = 0;
    movements.forEach(m => {
      if (m.quantityChange >= 0) totalIn += m.quantityChange;
      else totalOut += Math.abs(m.quantityChange);
    });

    return successResponse(res, {
      summary: {
        totalMovements: movements.length,
        totalIn,
        totalOut
      },
      movements
    }, 'Stock movements report generated');
  } catch (err) {
    return errorResponse(res, 'Failed to generate stock movements report', 500);
  }
};

const getAllocationsReport = async (req, res) => {
  try {
    const { locationId, goodsId, periodKey, level, status } = req.query;
    const accessible = await getAccessibleLocationIds(req.user);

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
    let totalAllocatedQuantity = 0;
    let totalEstimatedValueEtb = 0;
    let lettersIssued = 0;
    let dispatched = 0;
    let received = 0;
    let shortages = 0;

    allocations.forEach(a => {
      const qty = Number(a.allocatedQuantity || 0);
      const price = Number(a.unitPrice ?? a.goodsId?.priceCeiling ?? 0);
      const val = Number((qty * price).toFixed(2));
      totalAllocatedQuantity += qty;
      totalEstimatedValueEtb = Number((totalEstimatedValueEtb + val).toFixed(2));
      if (a.letterNo) lettersIssued += 1;
      if (a.status === 'dispatched') dispatched += 1;
      if (a.status === 'received') received += 1;
      if (a.status === 'received_with_shortage') shortages += 1;

      const gName = a.goodsId?.name || 'Commodity';
      if (!totalsByGoods[gName]) {
        totalsByGoods[gName] = {
          goodsName: gName,
          unit: a.goodsId?.unit || '',
          totalQuantity: 0,
          estimatedValueEtb: 0
        };
      }
      totalsByGoods[gName].totalQuantity += qty;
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
          totalAllocatedQuantity,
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
    const accessible = await getAccessibleLocationIds(req.user);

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
        .populate('items.goodsId', 'name unit priceCeiling')
        .populate('assignedDistributerId', 'fullName username')
        .sort({ updatedAt: -1 })
        .limit(300),
      StockMovement.find(moveFilter)
        .populate('locationId', 'name code type')
        .populate('goodsId', 'name unit priceCeiling')
        .populate('createdBy', 'fullName username')
        .sort({ createdAt: -1 })
        .limit(200)
    ]);

    let totalDispatchedQty = 0;
    let totalReceivedQty = 0;
    let totalShortageQty = 0;
    let totalShortageValueEtb = 0;
    let receivedInFull = 0;
    let withShortage = 0;
    let inTransit = 0;

    orders.forEach(o => {
      if (o.status === 'received') receivedInFull += 1;
      else if (o.status === 'received_with_shortage') withShortage += 1;
      else if (o.status === 'dispatched') inTransit += 1;

      (o.items || []).forEach(it => {
        if (goodsId && (it.goodsId?._id || it.goodsId)?.toString() !== goodsId.toString()) return;
        const sent = Number(it.quantitySent || 0);
        const recv = Number(it.quantityReceived || 0);
        const short = Number(it.shortageQuantity || 0);
        const price = Number(it.goodsId?.priceCeiling || 0);
        totalDispatchedQty += sent;
        totalReceivedQty += recv;
        totalShortageQty += short;
        totalShortageValueEtb = Number((totalShortageValueEtb + short * price).toFixed(2));
      });
    });

    let totalWriteOffQty = 0;
    adjustments.forEach(m => {
      if (m.type === 'write_off') {
        totalWriteOffQty += Math.abs(Number(m.quantityChange || 0));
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
          totalDispatchedQty,
          totalReceivedQty,
          totalShortageQty,
          totalShortageValueEtb,
          totalWriteOffQty
        },
        orders,
        adjustments
      },
      'Transfer and shortage reconciliation report generated'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to generate reconciliation report', 500);
  }
};

module.exports = {
  getInventoryReport,
  getDistributionReport,
  getBeneficiariesReport,
  getStockMovementsReport,
  getAllocationsReport,
  getReconciliationReport
};

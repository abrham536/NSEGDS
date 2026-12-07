const Inventory = require('../models/Inventory');
const Location = require('../models/Location');
const Beneficiary = require('../models/Beneficiary');
const SupplyOrder = require('../models/SupplyOrder');
const Distribution = require('../models/Distribution');
const StockCount = require('../models/StockCount');
const StockMovement = require('../models/StockMovement');
const StockAdjustmentRequest = require('../models/StockAdjustmentRequest');
const Notification = require('../models/Notification');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds } = require('../utils/locationScope');
const { normalizeRole } = require('../middleware/auth');
const { getEthiopianPeriodKey, getEthiopianMonthStart, toEthiopianDate } = require('../utils/ethiopianDate');

/**
 * BR-22: Read-only live dashboard driven directly from the ledger,
 * strictly scoped to caller's office and child offices (BR-16).
 */
const getDashboardSummary = async (req, res) => {
  try {
    const accessible = await getAccessibleLocationIds(req.user);
    const locFilter = accessible ? { locationId: { $in: accessible } } : {};
    const officeFilter = accessible ? { $in: accessible } : null;
    const now = new Date();
    const expiryThreshold = new Date();
    expiryThreshold.setDate(expiryThreshold.getDate() + 30);

    // 1. Live unexpired inventory & stock grouped by office (Woreda / Kebele / Zone)
    const inventoryBatches = await Inventory.find({
      ...locFilter,
      status: 'available',
      quantity: { $gt: 0 },
      expiryDate: { $gt: now }
    })
      .populate('goodsId', 'name nameAm unit')
      .populate('locationId', 'name nameAm code type parentId');

    const totalStockByGoods = {};
    const expiringSoon = [];
    const stockByLocationMap = {};

    inventoryBatches.forEach(b => {
      if (!b.goodsId) return;
      const gKey = b.goodsId.name;
      if (!totalStockByGoods[gKey]) {
        totalStockByGoods[gKey] = {
          goodsId: b.goodsId._id,
          name: b.goodsId.name,
          nameAm: b.goodsId.nameAm,
          unit: b.goodsId.unit,
          quantity: 0
        };
      }
      totalStockByGoods[gKey].quantity += b.quantity;

      if (b.expiryDate <= expiryThreshold) {
        expiringSoon.push({
          _id: b._id,
          batchNumber: b.batchNumber,
          goodsName: b.goodsId.name,
          unit: b.goodsId.unit,
          locationName: b.locationId?.name || '',
          quantity: b.quantity,
          expiryDate: b.expiryDate
        });
      }

      if (b.locationId) {
        const lid = b.locationId._id.toString();
        if (!stockByLocationMap[lid]) {
          stockByLocationMap[lid] = {
            locationId: b.locationId._id,
            name: b.locationId.name,
            nameAm: b.locationId.nameAm,
            code: b.locationId.code,
            type: b.locationId.type,
            parentId: b.locationId.parentId,
            totalQuantity: 0
          };
        }
        stockByLocationMap[lid].totalQuantity += b.quantity;
      }
    });

    // Roll up stock by Woreda for Zone Officer visibility (BR-22)
    const woredas = await Location.find({
      type: 'woreda',
      ...(officeFilter ? { _id: officeFilter } : {})
    }).lean();
    const kebeles = await Location.find({
      type: 'kebele',
      ...(officeFilter ? { _id: officeFilter } : {})
    }).lean();

    const stockByWoreda = woredas.map(w => {
      const childKebeleIds = new Set(
        kebeles.filter(k => k.parentId && k.parentId.toString() === w._id.toString()).map(k => k._id.toString())
      );
      let woredaStoreQty = stockByLocationMap[w._id.toString()]?.totalQuantity || 0;
      let kebeleStoresQty = 0;
      childKebeleIds.forEach(kid => {
        kebeleStoresQty += stockByLocationMap[kid]?.totalQuantity || 0;
      });
      return {
        woredaId: w._id,
        name: w.name,
        nameAm: w.nameAm,
        code: w.code,
        woredaStoreStock: woredaStoreQty,
        kebelesStock: kebeleStoresQty,
        totalStock: woredaStoreQty + kebeleStoresQty
      };
    });

    // 2. Households by status
    const benFilter = {};
    if (officeFilter) {
      benFilter.$or = [{ kebeleId: officeFilter }, { woredaId: officeFilter }];
    }
    const [
      totalBeneficiaries,
      verifiedBeneficiaries,
      registeredBeneficiaries,
      returnedBeneficiaries,
      suspendedBeneficiaries
    ] = await Promise.all([
      Beneficiary.countDocuments(benFilter),
      Beneficiary.countDocuments({ ...benFilter, status: 'verified' }),
      Beneficiary.countDocuments({ ...benFilter, status: 'registered' }),
      Beneficiary.countDocuments({ ...benFilter, status: 'returned' }),
      Beneficiary.countDocuments({ ...benFilter, status: 'suspended' })
    ]);

    // 3. SupplyOrders by status
    const orderBaseFilter = officeFilter
      ? { $or: [{ fromLocationId: officeFilter }, { toLocationId: officeFilter }] }
      : {};
    const orderAgg = await SupplyOrder.aggregate([
      { $match: orderBaseFilter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const ordersByStatus = {
      pending: 0,
      approved: 0,
      dispatched: 0,
      received: 0,
      received_with_shortage: 0,
      rejected: 0,
      cancelled: 0
    };
    orderAgg.forEach(item => {
      ordersByStatus[item._id] = item.count;
    });

    // 4. Shortages & unclosed physical stock count variances
    const shortageOrdersCount = ordersByStatus.received_with_shortage || 0;
    const openStockVariancesCount = await StockCount.countDocuments({
      ...locFilter,
      difference: { $ne: 0 },
      closedByAdjustmentId: null
    });

    // 5. Distributions this Ethiopian month
    const periodKey = getEthiopianPeriodKey(now);
    const ethToday = toEthiopianDate(now);
    const distFilter = {
      periodKey,
      isReversalRecord: { $ne: true },
      status: { $ne: 'Reversed' }
    };
    if (officeFilter) distFilter.kebeleId = officeFilter;

    const [monthlyDistributionsCount, monthlyReversedCount] = await Promise.all([
      Distribution.countDocuments(distFilter),
      Distribution.countDocuments({
        periodKey,
        status: 'Reversed',
        isReversalRecord: { $ne: true },
        ...(officeFilter ? { kebeleId: officeFilter } : {})
      })
    ]);

    // 6. Officer monthly adjustments & write-offs (count & total quantity) + pending approval count
    const callerRole = normalizeRole(req.user.role);
    const isOfficer = ['zone_officer', 'woreda_officer', 'kebele_officer'].includes(callerRole);
    let monthlyAdjustmentsAndWriteOffs = null;
    let pendingAdjustmentRequestsCount = 0;

    if (isOfficer) {
      const ethMonthStart = getEthiopianMonthStart(now);
      const userLocId = req.user.locationId ? req.user.locationId._id || req.user.locationId : null;

      const [movementAgg, pendingReqCount] = await Promise.all([
        StockMovement.aggregate([
          {
            $match: {
              ...locFilter,
              type: { $in: ['adjustment', 'write_off'] },
              createdAt: { $gte: ethMonthStart }
            }
          },
          {
            $group: {
              _id: '$type',
              count: { $sum: 1 },
              totalQuantity: { $sum: { $abs: '$quantityChange' } },
              netQuantity: { $sum: '$quantityChange' }
            }
          }
        ]),
        userLocId
          ? StockAdjustmentRequest.countDocuments({ officeId: userLocId, status: 'pending' })
          : 0
      ]);

      const adjRow = movementAgg.find(r => r._id === 'adjustment');
      const woRow = movementAgg.find(r => r._id === 'write_off');

      const adjustmentsCount = adjRow ? adjRow.count : 0;
      const adjustmentsQuantity = adjRow ? Number(adjRow.totalQuantity.toFixed(4)) : 0;
      const writeOffsCount = woRow ? woRow.count : 0;
      const writeOffsQuantity = woRow ? Number(woRow.totalQuantity.toFixed(4)) : 0;

      monthlyAdjustmentsAndWriteOffs = {
        adjustmentsCount,
        adjustmentsQuantity,
        writeOffsCount,
        writeOffsQuantity,
        totalCount: adjustmentsCount + writeOffsCount,
        totalQuantity: Number((adjustmentsQuantity + writeOffsQuantity).toFixed(4))
      };
      pendingAdjustmentRequestsCount = pendingReqCount;
    }

    // 7. Unread alert notifications for current user
    const [activeAlertsCount, recentAlerts] = await Promise.all([
      Notification.countDocuments({ userId: req.user._id, category: 'alert', isRead: false }),
      Notification.find({ userId: req.user._id, category: 'alert', isRead: false })
        .populate('locationId', 'name code')
        .populate('goodsId', 'name')
        .sort({ createdAt: -1 })
        .limit(5)
    ]);

    return successResponse(
      res,
      {
        role: req.user.role,
        userOffice: req.user.locationId ? req.user.locationId.name : 'System-Wide',
        currentPeriod: periodKey,
        ethiopianDate: ethToday,
        metrics: {
          totalStockByGoods: Object.values(totalStockByGoods),
          stockByOffice: Object.values(stockByLocationMap),
          stockByWoreda,
          totalBeneficiaries,
          verifiedBeneficiaries,
          beneficiaryStatusBreakdown: {
            verified: verifiedBeneficiaries,
            registered: registeredBeneficiaries,
            returned: returnedBeneficiaries,
            suspended: suspendedBeneficiaries
          },
          ordersByStatus,
          pendingRequestsCount: ordersByStatus.pending,
          inTransitTransfersCount: ordersByStatus.dispatched,
          shortagesCount: shortageOrdersCount,
          openStockVariancesCount,
          expiringSoonCount: expiringSoon.length,
          expiringBatches: expiringSoon.slice(0, 10),
          activeAlertsCount,
          monthlyDistributionsCount,
          monthlyReversedCount,
          ...(isOfficer ? { monthlyAdjustmentsAndWriteOffs, pendingAdjustmentRequestsCount } : {})
        },
        recentAlerts
      },
      'Live read-only dashboard metrics retrieved'
    );
  } catch (err) {
    console.error('Dashboard error:', err);
    return errorResponse(res, 'Failed to fetch dashboard metrics', 500);
  }
};

module.exports = {
  getDashboardSummary
};

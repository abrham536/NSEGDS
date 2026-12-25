const Distribution = require('../models/Distribution');
const distributionService = require('../services/distributionService');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, canAccessLocation } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');

const getUserLocationId = (user) => {
  if (!user || !user.locationId) return null;
  return (user.locationId._id || user.locationId).toString();
};

const populateDistribution = (query) =>
  query
    .populate('beneficiaryId', 'headName idNumber faydaId rationCardId phone familySize')
    .populate('kebeleId', 'name nameAm code')
    .populate('items.goodsId', 'name nameAm unit category priceCeiling')
    .populate('distributedBy', 'fullName username')
    .populate('reversalOf', 'receiptNo distributedAt')
    .populate('reversalRequestedBy', 'fullName username')
    .populate('reversalDecidedBy', 'fullName username');

const getDistributions = async (req, res) => {
  try {
    const { kebeleId, beneficiaryId, periodKey, status, startDate, endDate } = req.query;
    const filter = {};

    const accessible = await getAccessibleLocationIds(req.user);
    if (kebeleId) {
      if (accessible && !accessible.some(id => id.toString() === kebeleId.toString())) {
        return errorResponse(res, 'Access denied for this Kebele distributions', 403);
      }
      filter.kebeleId = kebeleId;
    } else if (accessible) {
      filter.kebeleId = { $in: accessible };
    }

    if (beneficiaryId) filter.beneficiaryId = beneficiaryId;
    if (periodKey) filter.periodKey = periodKey;
    if (status) filter.status = status;

    if (startDate || endDate) {
      filter.distributedAt = {};
      if (startDate) filter.distributedAt.$gte = new Date(startDate);
      if (endDate) filter.distributedAt.$lte = new Date(endDate);
    }

    const distributions = await populateDistribution(
      Distribution.find(filter).sort({ distributedAt: -1 }).limit(150)
    );

    return successResponse(res, distributions, 'Distributions retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch distributions', 500);
  }
};

const getDistributionById = async (req, res) => {
  try {
    const distribution = await populateDistribution(Distribution.findById(req.params.id));
    if (!distribution) {
      return errorResponse(res, 'Distribution record not found', 404);
    }

    const allowed = await canAccessLocation(req.user, distribution.kebeleId?._id || distribution.kebeleId);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this distribution record', 403);
    }

    return successResponse(res, distribution, 'Distribution record retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch distribution record', 500);
  }
};

/**
 * W4: Kebele Distributer records distribution to a verified household in their Kebele.
 */
const recordDistribution = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele-level Distributer can distribute goods to households', 403);
    }

    const kebeleId = req.body.kebeleId || userLocId;
    if (kebeleId.toString() !== userLocId) {
      return errorResponse(res, 'Access denied: cannot record distribution outside your Kebele store', 403);
    }

    const { beneficiaryId, items, collectedBy, payment } = req.body;
    const distribution = await distributionService.executeDistribution({
      beneficiaryId,
      kebeleId,
      items,
      collectedBy,
      payment,
      userId: req.user._id,
      allowedGots: Array.isArray(req.user.assignedGots) ? req.user.assignedGots : []
    });

    await logAudit(req, 'DISTRIBUTION_EXECUTE', 'Distribution', distribution._id, {
      receiptNo: distribution.receiptNo,
      beneficiaryId,
      kebeleId,
      periodKey: distribution.periodKey,
      paymentMethod: distribution.paymentMethod,
      paymentReference: distribution.paymentReference || null,
      collectorType: distribution.collectorType,
      collectorName: distribution.collectorName,
      collectorId: distribution.collectorId,
      itemsCount: items.length
    });

    const populated = await populateDistribution(Distribution.findById(distribution._id));
    return successResponse(res, populated, 'Distribution recorded successfully and receipt generated', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to record distribution', err.statusCode || 400);
  }
};

const requestReversal = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only a Kebele Distributer can request a distribution reversal', 403);
    }

    const updated = await distributionService.requestDistributionReversal({
      distributionId: req.params.id,
      reason: req.body.reason,
      kebeleId: userLocId,
      userId: req.user._id
    });

    await logAudit(req, 'DISTRIBUTION_REVERSAL_REQUEST', 'Distribution', updated._id, {
      receiptNo: updated.receiptNo,
      reason: updated.reversalReason
    });

    const populated = await populateDistribution(Distribution.findById(updated._id));
    return successResponse(res, populated, 'Distribution reversal requested; awaiting Kebele Officer approval');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to request distribution reversal', 400);
  }
};

const decideReversal = async (req, res) => {
  try {
    const userLocId = getUserLocationId(req.user);
    if (!userLocId || req.user.locationId?.type !== 'kebele') {
      return errorResponse(res, 'Only the Kebele Officer of that Kebele can decide reversal requests', 403);
    }

    const { decision, decisionNote } = req.body;
    const result = await distributionService.decideDistributionReversal({
      distributionId: req.params.id,
      decision,
      decisionNote,
      kebeleId: userLocId,
      userId: req.user._id
    });

    await logAudit(req, `DISTRIBUTION_REVERSAL_${decision.toUpperCase()}`, 'Distribution', result.original._id, {
      receiptNo: result.original.receiptNo,
      decision,
      decisionNote: result.original.reversalDecisionNote,
      reversalReceiptNo: result.reversalRecord?.receiptNo || null
    });

    const populated = await populateDistribution(Distribution.findById(result.original._id));
    return successResponse(
      res,
      { distribution: populated, reversalRecord: result.reversalRecord },
      decision === 'approve'
        ? 'Distribution reversed atomically: stock and quota restored'
        : 'Distribution reversal request rejected'
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to process reversal decision', 400);
  }
};

const getDistributionReceipt = async (req, res) => {
  try {
    const distribution = await Distribution.findById(req.params.id)
      .populate('beneficiaryId')
      .populate('kebeleId')
      .populate('items.goodsId')
      .populate('distributedBy', 'fullName username');

    if (!distribution) {
      return errorResponse(res, 'Distribution record not found', 404);
    }

    const allowed = await canAccessLocation(req.user, distribution.kebeleId?._id || distribution.kebeleId);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this receipt', 403);
    }

    return successResponse(res, distribution, 'Official distribution receipt retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch receipt', 500);
  }
};

const verifyReceiptCode = async (req, res) => {
  try {
    const rawCode = (req.params.receiptNo || '').trim().toUpperCase();
    if (!rawCode) {
      return errorResponse(res, 'Receipt number is required', 400);
    }

    const distribution = await populateDistribution(Distribution.findOne({ receiptNo: rawCode }));
    if (!distribution) {
      return errorResponse(res, `No distribution receipt matches code '${rawCode}'`, 404);
    }

    const allowed = await canAccessLocation(req.user, distribution.kebeleId?._id || distribution.kebeleId);
    if (!allowed) {
      return errorResponse(res, 'Access denied for this receipt verification', 403);
    }

    return successResponse(
      res,
      {
        valid: true,
        receiptNo: distribution.receiptNo,
        status: distribution.status,
        issuedAt: distribution.distributedAt,
        periodKey: distribution.periodKey,
        kebele: distribution.kebeleId,
        beneficiary: distribution.beneficiaryId,
        collectorType: distribution.collectorType,
        collectorName: distribution.collectorName,
        collectorId: distribution.collectorId,
        items: distribution.items,
        totalCash: distribution.totalCash,
        paymentMethod: distribution.paymentMethod || 'CASH',
        paymentStatus: distribution.paymentStatus || 'PAID',
        paymentReference: distribution.paymentReference || '',
        paymentGatewayRef: distribution.paymentGatewayRef || '',
        paymentAccountMasked: distribution.paymentAccountMasked || '',
        paymentRefundRef: distribution.paymentRefundRef || '',
        distributedBy: distribution.distributedBy
      },
      'Receipt verified in official ledger'
    );
  } catch (err) {
    return errorResponse(res, 'Failed to verify receipt', 500);
  }
};

module.exports = {
  getDistributions,
  getDistributionById,
  recordDistribution,
  requestReversal,
  decideReversal,
  getDistributionReceipt,
  verifyReceiptCode
};

const Distribution = require('../models/Distribution');
const DistributionTransaction = require('../models/DistributionTransaction');
const distributionService = require('../services/distributionService');
const { successResponse, errorResponse } = require('../utils/response');
const { getAccessibleLocationIds, canAccessLocation } = require('../utils/locationScope');
const { logAudit } = require('../middleware/audit');

const getDistributions = async (req, res) => {
  try {
    const { kebeleId, beneficiaryId, periodKey, startDate, endDate } = req.query;
    const filter = {};

    if (kebeleId) {
      filter.kebeleId = kebeleId;
    } else {
      const accessible = await getAccessibleLocationIds(req.user);
      if (accessible) {
        filter.kebeleId = { $in: accessible };
      }
    }

    if (beneficiaryId) filter.beneficiaryId = beneficiaryId;
    if (periodKey) filter.periodKey = periodKey;

    if (startDate || endDate) {
      filter.distributedAt = {};
      if (startDate) filter.distributedAt.$gte = new Date(startDate);
      if (endDate) filter.distributedAt.$lte = new Date(endDate);
    }

    const distributions = await Distribution.find(filter)
      .populate('beneficiaryId', 'headName idNumber phone familySize')
      .populate('kebeleId', 'name nameAm code')
      .populate('items.goodsId', 'name nameAm unit category')
      .populate('distributedBy', 'fullName username')
      .sort({ distributedAt: -1 })
      .limit(100);

    return successResponse(res, distributions, 'Distributions retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch distributions', 500);
  }
};

const getDistributionById = async (req, res) => {
  try {
    const distribution = await Distribution.findById(req.params.id)
      .populate('beneficiaryId')
      .populate('kebeleId')
      .populate('items.goodsId')
      .populate('distributedBy', 'fullName username role');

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

const recordDistribution = async (req, res) => {
  try {
    const { beneficiaryId, kebeleId, items } = req.body;

    if (!beneficiaryId || !kebeleId || !items || !Array.isArray(items) || items.length === 0) {
      return errorResponse(res, 'Beneficiary, Kebele office, and items array are required', 400);
    }

    const allowed = await canAccessLocation(req.user, kebeleId);
    if (!allowed) {
      return errorResponse(res, 'Access denied: cannot record distribution outside your Kebele office', 403);
    }

    const distribution = await distributionService.executeDistribution({
      beneficiaryId,
      kebeleId,
      items,
      userId: req.user._id
    });

    await logAudit(req, 'DISTRIBUTION_EXECUTE', 'Distribution', distribution._id, {
      receiptNo: distribution.receiptNo,
      beneficiaryId,
      kebeleId,
      periodKey: distribution.periodKey,
      itemsCount: items.length
    });

    // Populate for response
    const populated = await Distribution.findById(distribution._id)
      .populate('beneficiaryId')
      .populate('kebeleId')
      .populate('items.goodsId')
      .populate('distributedBy', 'fullName username');

    return successResponse(res, populated, 'Distribution recorded successfully and receipt generated', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to record distribution', 400);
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
      return errorResponse(res, 'Access denied for this distribution receipt', 403);
    }

    const receipt = {
      receiptNumber: distribution.receiptNo,
      distributionDate: distribution.distributedAt,
      period: distribution.periodKey,
      office: {
        name: distribution.kebeleId.name,
        nameAm: distribution.kebeleId.nameAm,
        code: distribution.kebeleId.code
      },
      beneficiary: {
        headName: distribution.beneficiaryId.headName,
        idType: distribution.beneficiaryId.idType,
        idNumber: distribution.beneficiaryId.idNumber,
        phone: distribution.beneficiaryId.phone,
        familySize: distribution.beneficiaryId.familySize,
        address: distribution.beneficiaryId.address
      },
      items: distribution.items.map(item => ({
        goodsName: item.goodsId.name,
        goodsNameAm: item.goodsId.nameAm,
        batchNumber: item.batchNumber,
        quantity: item.quantity,
        unit: item.goodsId.unit
      })),
      issuer: {
        name: distribution.distributedBy.fullName,
        username: distribution.distributedBy.username
      },
      verificationNote: 'Official Subsidy Distribution Record — North Shewa Zone Administration'
    };

    return successResponse(res, receipt, 'Receipt generated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to generate receipt', 500);
  }
};

const verifyReceiptByNumber = async (req, res) => {
  try {
    const rawReceipt = (req.params.receiptNo || '').trim().toUpperCase();
    if (!rawReceipt) {
      return errorResponse(res, 'Receipt number is required', 400);
    }

    const legacyDist = await Distribution.findOne({ receiptNo: rawReceipt })
      .populate('beneficiaryId', 'headName idType idNumber phone familySize rationCardId')
      .populate('kebeleId', 'name nameAm code')
      .populate('items.goodsId', 'name nameAm unit')
      .populate('distributedBy', 'fullName username');

    if (legacyDist) {
      const allowed = await canAccessLocation(req.user, legacyDist.kebeleId?._id || legacyDist.kebeleId);
      if (!allowed) {
        return errorResponse(res, 'Access denied: receipt belongs to another office jurisdiction', 403);
      }

      await logAudit(req, 'RECEIPT_VERIFIED', 'Distribution', legacyDist._id, {
        receiptNo: rawReceipt,
        source: 'distribution'
      });

      return successResponse(res, {
        valid: true,
        source: 'distribution',
        receiptNumber: legacyDist.receiptNo,
        issuedAt: legacyDist.distributedAt,
        period: legacyDist.periodKey,
        status: 'VERIFIED',
        office: legacyDist.kebeleId ? {
          name: legacyDist.kebeleId.name,
          nameAm: legacyDist.kebeleId.nameAm,
          code: legacyDist.kebeleId.code
        } : null,
        beneficiary: legacyDist.beneficiaryId ? {
          headName: legacyDist.beneficiaryId.headName,
          idNumber: legacyDist.beneficiaryId.idNumber,
          rationCardId: legacyDist.beneficiaryId.rationCardId,
          familySize: legacyDist.beneficiaryId.familySize
        } : null,
        items: (legacyDist.items || []).map(item => ({
          goodsName: item.goodsId?.name || 'Commodity',
          goodsNameAm: item.goodsId?.nameAm || '',
          batchNumber: item.batchNumber,
          quantity: item.quantity,
          unit: item.goodsId?.unit || ''
        })),
        issuer: legacyDist.distributedBy ? {
          name: legacyDist.distributedBy.fullName,
          username: legacyDist.distributedBy.username
        } : null
      }, 'Official receipt verified successfully');
    }

    const posTx = await DistributionTransaction.findOne({ receiptNo: rawReceipt })
      .populate('kebeleId', 'name nameAm code')
      .populate('storeId', 'name nameAm code')
      .populate('storekeeperId', 'fullName username')
      .populate('cycleId', 'title month');

    if (posTx) {
      const allowed = await canAccessLocation(req.user, posTx.kebeleId?._id || posTx.kebeleId);
      if (!allowed) {
        return errorResponse(res, 'Access denied: receipt belongs to another office jurisdiction', 403);
      }

      await logAudit(req, 'RECEIPT_VERIFIED', 'DistributionTransaction', posTx._id, {
        receiptNo: rawReceipt,
        source: 'pos'
      });

      return successResponse(res, {
        valid: true,
        source: 'pos',
        receiptNumber: posTx.receiptNo,
        issuedAt: posTx.collectedAt,
        period: posTx.cycleId?.month || '',
        status: posTx.status,
        totalCash: posTx.totalCash,
        office: posTx.kebeleId ? {
          name: posTx.kebeleId.name,
          nameAm: posTx.kebeleId.nameAm,
          code: posTx.kebeleId.code
        } : null,
        storeName: posTx.storeId?.name || '',
        beneficiary: {
          headName: posTx.headName,
          idNumber: posTx.faydaId,
          rationCardId: posTx.rationCardId,
          familySize: posTx.familySize
        },
        collectedBy: posTx.collectedBy || null,
        items: (posTx.items || []).map(item => ({
          goodsName: item.goodsName,
          goodsNameAm: item.goodsNameAm,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitPrice,
          subtotal: item.subtotal
        })),
        issuer: posTx.storekeeperId ? {
          name: posTx.storekeeperId.fullName,
          username: posTx.storekeeperId.username
        } : null
      }, 'Official POS receipt verified successfully');
    }

    await logAudit(req, 'RECEIPT_VERIFY_NOT_FOUND', 'Distribution', null, { receiptNo: rawReceipt });
    return successResponse(res, {
      valid: false,
      receiptNumber: rawReceipt,
      message: `No official distribution receipt found matching "${rawReceipt}".`
    }, 'Receipt not found');
  } catch (err) {
    return errorResponse(res, 'Failed to verify receipt', 500);
  }
};

module.exports = {
  getDistributions,
  getDistributionById,
  recordDistribution,
  getDistributionReceipt,
  verifyReceiptByNumber
};

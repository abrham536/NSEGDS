const QuotaRule = require('../models/QuotaRule');
const distributionService = require('../services/distributionService');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');

const getQuotaRules = async (req, res) => {
  try {
    const rules = await QuotaRule.find().populate('goodsId');
    return successResponse(res, rules, 'Quota rules retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch quota rules', 500);
  }
};

const upsertQuotaRule = async (req, res) => {
  try {
    const { goodsId, quantityPerPerson, minPerHousehold, maxPerHousehold, familyTiers, active } = req.body;

    if (!goodsId || quantityPerPerson === undefined || maxPerHousehold === undefined) {
      return errorResponse(res, 'Goods, quantity per person, and max per household are required', 400);
    }

    if (quantityPerPerson <= 0 || maxPerHousehold <= 0) {
      return errorResponse(res, 'Quota quantities must be greater than zero', 400);
    }

    const parsedMin = minPerHousehold !== undefined ? Number(minPerHousehold) : 0;
    if (!Number.isFinite(parsedMin) || parsedMin < 0 || parsedMin > Number(maxPerHousehold)) {
      return errorResponse(res, 'Minimum per household must be between 0 and max per household', 400);
    }

    const rule = await QuotaRule.findOneAndUpdate(
      { goodsId },
      {
        quantityPerPerson: Number(quantityPerPerson),
        minPerHousehold: parsedMin,
        maxPerHousehold: Number(maxPerHousehold),
        ...(Array.isArray(familyTiers) ? { familyTiers } : {}),
        active: active !== undefined ? active : true
      },
      { new: true, upsert: true, runValidators: true }
    ).populate('goodsId');

    await logAudit(req, 'QUOTA_RULE_UPSERT', 'QuotaRule', rule._id, {
      goodsId,
      quantityPerPerson,
      minPerHousehold: parsedMin,
      maxPerHousehold
    });

    return successResponse(res, rule, 'Quota rule saved successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to save quota rule', 500);
  }
};

const getBeneficiaryQuota = async (req, res) => {
  try {
    const { periodKey } = req.query;
    const quotaInfo = await distributionService.getBeneficiaryQuotaStatus(
      req.params.beneficiaryId,
      periodKey
    );
    return successResponse(res, quotaInfo, 'Beneficiary quota status retrieved');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to fetch beneficiary quota', 500);
  }
};

const deleteQuotaRule = async (req, res) => {
  try {
    const rule = await QuotaRule.findById(req.params.id).populate('goodsId', 'name');
    if (!rule) {
      return errorResponse(res, 'Quota rule not found', 404);
    }

    await QuotaRule.findByIdAndDelete(rule._id);

    await logAudit(req, 'QUOTA_RULE_DELETE', 'QuotaRule', rule._id, {
      goodsId: rule.goodsId?._id || rule.goodsId,
      goodsName: rule.goodsId?.name || ''
    });

    return successResponse(
      res,
      { _id: rule._id },
      `Quota rule for '${rule.goodsId?.name || 'commodity'}' deleted successfully`
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to delete quota rule', 500);
  }
};

module.exports = {
  getQuotaRules,
  upsertQuotaRule,
  deleteQuotaRule,
  getBeneficiaryQuota
};

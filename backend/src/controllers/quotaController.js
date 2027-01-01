const QuotaRule = require('../models/QuotaRule');
const Setting = require('../models/Setting');
const Location = require('../models/Location');
const Goods = require('../models/Goods');
const distributionService = require('../services/distributionService');
const { DEFAULT_GROUP_TIERS } = require('../utils/quotaHelper');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');

const getTierPresetsFromSettings = async () => {
  const setting = await Setting.findOne({ key: 'quotaTierPresets' }).lean();
  if (setting && setting.value && typeof setting.value === 'object') {
    return setting.value;
  }
  const created = await Setting.findOneAndUpdate(
    { key: 'quotaTierPresets' },
    {
      $setOnInsert: {
        value: DEFAULT_GROUP_TIERS,
        description: 'Editable default family-size quota presets (Normal and Shortage) for Sugar (kg) and Oil (liter)'
      }
    },
    { new: true, upsert: true }
  ).lean();
  return created.value;
};

const getQuotaRules = async (req, res) => {
  try {
    const [rules] = await Promise.all([
      QuotaRule.find()
        .populate('goodsId')
        .populate('woredaOverrides.woredaId', 'name nameAm code')
        .populate('woredaOverrides.updatedBy', 'fullName username'),
      getTierPresetsFromSettings()
    ]);
    return successResponse(res, rules, 'Quota rules retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch quota rules', 500);
  }
};

const upsertQuotaRule = async (req, res) => {
  try {
    const {
      goodsId,
      quantityPerPerson,
      minPerHousehold,
      maxPerHousehold,
      useFamilyTiers,
      shortageMode,
      familyTiers,
      shortageTiers,
      active
    } = req.body;

    if (!goodsId) {
      return errorResponse(res, 'Goods is required', 400);
    }

    const existing = await QuotaRule.findOne({ goodsId });
    const hasTiers = (Array.isArray(familyTiers) && familyTiers.length > 0) || Boolean(useFamilyTiers) || Boolean(existing?.useFamilyTiers);

    const qpp = quantityPerPerson !== undefined ? Number(quantityPerPerson) : (existing?.quantityPerPerson || 1);
    const maxHh = maxPerHousehold !== undefined ? Number(maxPerHousehold) : (existing?.maxPerHousehold || 5);
    const parsedMin = minPerHousehold !== undefined ? Number(minPerHousehold) : (existing?.minPerHousehold ?? 0);

    if (!hasTiers && (quantityPerPerson === undefined || maxPerHousehold === undefined)) {
      return errorResponse(res, 'Goods, quantity per person, and max per household are required', 400);
    }

    if (qpp <= 0 || maxHh <= 0) {
      return errorResponse(res, 'Quota quantities must be greater than zero', 400);
    }

    if (!Number.isFinite(parsedMin) || parsedMin < 0 || parsedMin > maxHh) {
      return errorResponse(res, 'Minimum per household must be between 0 and max per household', 400);
    }

    const updateDoc = {
      quantityPerPerson: qpp,
      minPerHousehold: parsedMin,
      maxPerHousehold: maxHh,
      active: active !== undefined ? active : (existing ? existing.active : true)
    };
    if (useFamilyTiers !== undefined) updateDoc.useFamilyTiers = Boolean(useFamilyTiers);
    if (shortageMode !== undefined) updateDoc.shortageMode = Boolean(shortageMode);
    if (Array.isArray(familyTiers)) updateDoc.familyTiers = familyTiers;
    if (Array.isArray(shortageTiers)) updateDoc.shortageTiers = shortageTiers;

    const rule = await QuotaRule.findOneAndUpdate(
      { goodsId },
      updateDoc,
      { new: true, upsert: true, runValidators: true }
    )
      .populate('goodsId')
      .populate('woredaOverrides.woredaId', 'name nameAm code');

    await logAudit(req, 'QUOTA_RULE_UPSERT', 'QuotaRule', rule._id, {
      actorName: req.user?.fullName || req.user?.username,
      goodsId,
      quantityPerPerson: qpp,
      minPerHousehold: parsedMin,
      maxPerHousehold: maxHh,
      useFamilyTiers: rule.useFamilyTiers,
      shortageMode: rule.shortageMode,
      familyTiers: rule.familyTiers,
      shortageTiers: rule.shortageTiers
    });

    return successResponse(res, rule, 'Quota rule saved successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to save quota rule', 500);
  }
};

const upsertWoredaOverride = async (req, res) => {
  try {
    const { goodsId } = req.params;
    const { woredaId, reason, familyTiers, shortageTiers } = req.body;

    const [goods, woreda] = await Promise.all([
      Goods.findById(goodsId),
      Location.findOne({ _id: woredaId, type: 'woreda' })
    ]);
    if (!goods) return errorResponse(res, 'Commodity not found', 404);
    if (!woreda) return errorResponse(res, 'Target Woreda not found', 404);

    let rule = await QuotaRule.findOne({ goodsId });
    if (!rule) {
      const presets = await getTierPresetsFromSettings();
      rule = await QuotaRule.create({
        goodsId,
        quantityPerPerson: goods.defaultQuotaPerPerson || 1,
        minPerHousehold: goods.defaultMinPerHousehold || 0,
        maxPerHousehold: goods.defaultMaxPerHousehold || 5,
        useFamilyTiers: true,
        familyTiers: presets.normal || DEFAULT_GROUP_TIERS.normal,
        shortageTiers: presets.shortage || DEFAULT_GROUP_TIERS.shortage
      });
    }

    const idx = (rule.woredaOverrides || []).findIndex(
      o => o.woredaId.toString() === woredaId.toString()
    );
    const entry = {
      woredaId,
      reason: String(reason).trim(),
      familyTiers,
      shortageTiers: Array.isArray(shortageTiers) && shortageTiers.length > 0 ? shortageTiers : rule.shortageTiers,
      updatedBy: req.user._id,
      updatedAt: new Date()
    };

    if (idx >= 0) {
      rule.woredaOverrides[idx] = entry;
    } else {
      rule.woredaOverrides.push(entry);
    }
    await rule.save();

    await logAudit(req, 'QUOTA_WOREDA_OVERRIDE', 'QuotaRule', rule._id, {
      actorName: req.user?.fullName || req.user?.username,
      goodsId,
      goodsName: goods.name,
      woredaId,
      woredaName: woreda.name,
      reason: entry.reason,
      familyTiers
    });

    const populated = await QuotaRule.findById(rule._id)
      .populate('goodsId')
      .populate('woredaOverrides.woredaId', 'name nameAm code')
      .populate('woredaOverrides.updatedBy', 'fullName username');

    return successResponse(res, populated, `Woreda quota override saved for ${woreda.name}`);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to save Woreda quota override', 500);
  }
};

const removeWoredaOverride = async (req, res) => {
  try {
    const { goodsId, woredaId } = req.params;
    const rule = await QuotaRule.findOne({ goodsId });
    if (!rule) return errorResponse(res, 'Quota rule not found', 404);

    rule.woredaOverrides = (rule.woredaOverrides || []).filter(
      o => o.woredaId.toString() !== woredaId.toString()
    );
    await rule.save();

    await logAudit(req, 'QUOTA_WOREDA_OVERRIDE_REMOVE', 'QuotaRule', rule._id, {
      actorName: req.user?.fullName || req.user?.username,
      goodsId,
      woredaId
    });

    const populated = await QuotaRule.findById(rule._id)
      .populate('goodsId')
      .populate('woredaOverrides.woredaId', 'name nameAm code');
    return successResponse(res, populated, 'Woreda quota override removed');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to remove Woreda override', 500);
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
  upsertWoredaOverride,
  removeWoredaOverride,
  deleteQuotaRule,
  getBeneficiaryQuota
};

const Setting = require('../models/Setting');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');

const ALLOWED_KEYS = {
  expiryWarningDays: {
    type: 'number',
    description: 'Days before batch expiry to alert',
    min: 1,
    max: 365
  },
  transferOverdueDays: {
    type: 'number',
    description: 'Days in transit before transfer is overdue',
    min: 1,
    max: 90
  },
  stockCountVariancePct: {
    type: 'number',
    description: 'Physical stock count variance % threshold to notify Officer',
    min: 0,
    max: 100
  },
  adjustmentApprovalPct: {
    type: 'number',
    description: 'Stock adjustment/write-off reduction % threshold requiring Officer approval',
    min: 0,
    max: 100
  },
  proxyHouseholdWarningLimit: {
    type: 'integer',
    description: 'Distinct households per month before proxy collector warning',
    min: 1,
    max: 100
  },
  reversalWindowDays: {
    type: 'number',
    description: 'Maximum days after distribution to request reversal',
    min: 1,
    max: 90
  },
  calendar: {
    type: 'enum',
    description: 'Active monthly quota calendar system',
    values: ['ethiopian']
  },
  fingerprintSimulationEnabled: {
    type: 'boolean',
    description: 'Require simulated fingerprint verification before household distribution'
  },
  quotaTierPresets: {
    type: 'object',
    description: 'Editable default family-size quota presets (Normal and Shortage)'
  }
};

const getSettings = async (req, res) => {
  try {
    const settings = await Setting.find().sort({ key: 1 });
    return successResponse(res, settings, 'System settings retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch settings', 500);
  }
};

const upsertSetting = async (req, res) => {
  try {
    const key = req.params.key || req.body.key;
    const { value, description } = req.body;

    if (!key || value === undefined || value === null || value === '') {
      return errorResponse(res, 'Setting key and value are required', 400);
    }

    const rule = ALLOWED_KEYS[key];
    if (!rule) {
      return errorResponse(
        res,
        `Unsupported setting key '${key}'. Allowed keys: ${Object.keys(ALLOWED_KEYS).join(', ')}`,
        400
      );
    }

    let parsedValue = value;
    if (rule.type === 'object') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return errorResponse(res, `${key} must be a JSON object`, 400);
      }
      parsedValue = value;
    } else if (rule.type === 'boolean') {
      if (typeof value === 'boolean') {
        parsedValue = value;
      } else if (typeof value === 'string' && ['true', 'false'].includes(value.trim().toLowerCase())) {
        parsedValue = value.trim().toLowerCase() === 'true';
      } else {
        return errorResponse(res, `${key} must be true or false`, 400);
      }
    } else if (rule.type === 'enum') {
      const normalized = String(value).trim().toLowerCase();
      if (!rule.values.includes(normalized)) {
        return errorResponse(
          res,
          `${key} must be one of: ${rule.values.join(', ')}`,
          400
        );
      }
      parsedValue = normalized;
    } else {
      parsedValue = Number(value);
      if (!Number.isFinite(parsedValue) || parsedValue < rule.min || parsedValue > rule.max) {
        return errorResponse(
          res,
          `${key} must be a number between ${rule.min} and ${rule.max}`,
          400
        );
      }
      if (rule.type === 'integer' && !Number.isInteger(parsedValue)) {
        return errorResponse(res, `${key} must be a whole number`, 400);
      }
    }

    const setting = await Setting.findOneAndUpdate(
      { key },
      {
        value: parsedValue,
        description: description || rule.description || ''
      },
      { new: true, upsert: true, runValidators: true }
    );

    await logAudit(req, 'SETTING_UPDATE', 'Setting', setting._id, {
      key: setting.key,
      value: setting.value
    });

    return successResponse(res, setting, 'Setting saved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to save setting', 500);
  }
};

module.exports = {
  getSettings,
  upsertSetting
};

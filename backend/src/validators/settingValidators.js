const { z } = require('zod');

const SETTING_KEYS = [
  'expiryWarningDays',
  'transferOverdueDays',
  'stockCountVariancePct',
  'adjustmentApprovalPct',
  'proxyHouseholdWarningLimit',
  'reversalWindowDays',
  'calendar',
  'fingerprintSimulationEnabled',
  'quotaTierPresets'
];

const upsertSettingSchema = {
  params: z.object({
    key: z.enum(SETTING_KEYS, {
      errorMap: () => ({
        message: `Unsupported setting key. Allowed keys: ${SETTING_KEYS.map(k => `'${k}'`).join(', ')}`
      })
    })
  }),
  body: z.object({
    value: z.union([z.boolean(), z.number(), z.string().trim().min(1), z.record(z.any())], {
      required_error: 'Setting value is required'
    }),
    description: z.string().trim().max(300).optional()
  })
};

module.exports = {
  SETTING_KEYS,
  upsertSettingSchema
};

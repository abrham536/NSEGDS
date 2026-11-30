const { z } = require('zod');

const upsertSettingSchema = {
  params: z.object({
    key: z.enum(['expiryWarningDays', 'transferOverdueDays'], {
      errorMap: () => ({ message: "Unsupported setting key. Allowed keys: 'expiryWarningDays', 'transferOverdueDays'" })
    })
  }),
  body: z.object({
    value: z.union([z.number(), z.string().trim().min(1)], {
      required_error: 'Setting value is required'
    }),
    description: z.string().trim().max(300).optional()
  })
};

module.exports = {
  upsertSettingSchema
};

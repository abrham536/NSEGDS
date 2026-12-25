const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema
} = require('./common');

const SAMPLE_PAYMENT_PROVIDERS = ['TELEBIRR_SAMPLE', 'CBE_BIRR_SAMPLE', 'CHAPA_SAMPLE'];

const initiatePaymentSchema = {
  body: z
    .object({
      beneficiaryId: objectIdSchema('Beneficiary'),
      kebeleId: optionalObjectIdSchema('Kebele office'),
      provider: z.enum(SAMPLE_PAYMENT_PROVIDERS, {
        errorMap: () => ({
          message: `Provider must be one of: ${SAMPLE_PAYMENT_PROVIDERS.join(', ')}`
        })
      }),
      payerAccount: z
        .string({ required_error: 'Payer phone or wallet account is required' })
        .trim()
        .min(8, 'Payer phone or account must be at least 8 characters')
        .max(24, 'Payer phone or account cannot exceed 24 characters')
        .regex(/^[A-Za-z0-9+\- ]+$/, 'Payer account contains invalid characters'),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            quantity: positiveNumberSchema('Distribution quantity'),
            unitPrice: nonNegativeNumberSchema('Unit price').optional()
          })
        )
        .min(1, 'At least one item is required to initiate payment')
    })
    .superRefine((data, ctx) => {
      const seen = new Set();
      for (let i = 0; i < data.items.length; i++) {
        const id = String(data.items[i].goodsId);
        if (seen.has(id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', i, 'goodsId'],
            message: 'Duplicate commodity in payment items'
          });
          return;
        }
        seen.add(id);
      }
    })
};

const paymentReferenceParamSchema = z.object({
  reference: z
    .string({ required_error: 'Payment reference is required' })
    .trim()
    .min(5, 'Invalid payment reference')
    .max(60, 'Invalid payment reference')
});

const confirmPaymentSchema = {
  params: paymentReferenceParamSchema,
  body: z
    .object({
      outcome: z.enum(['success', 'fail']).default('success'),
      otp: z.string().trim().max(12).optional(),
      failureReason: z.string().trim().max(200).optional()
    })
    .superRefine((data, ctx) => {
      if (data.outcome === 'success' && (!data.otp || data.otp.trim().length < 4)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['otp'],
          message: 'Sample gateway OTP is required to authorize payment'
        });
      }
    })
};

module.exports = {
  SAMPLE_PAYMENT_PROVIDERS,
  initiatePaymentSchema,
  confirmPaymentSchema,
  getPaymentStatusSchema: { params: paymentReferenceParamSchema }
};

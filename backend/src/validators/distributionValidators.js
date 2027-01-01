const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  validDateSchema,
  personNameSchema,
  beneficiaryIdNumberSchema,
  idParamSchema
} = require('./common');

const GOODS_UNITS = ['kg', 'liter', 'piece', 'quintal'];
const PAYMENT_METHODS = ['CASH', 'TELEBIRR_SAMPLE', 'CBE_BIRR_SAMPLE', 'CHAPA_SAMPLE'];

const listDistributionsSchema = {
  query: z.object({
    kebeleId: optionalObjectIdSchema('Kebele ID'),
    beneficiaryId: optionalObjectIdSchema('Beneficiary ID'),
    periodKey: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Period key must be YYYY-MM').optional(),
    status: z.enum(['Completed', 'Reversal requested', 'Reversed']).optional(),
    startDate: validDateSchema('Start date').optional(),
    endDate: validDateSchema('End date').optional()
  })
};

const recordDistributionSchema = {
  body: z
    .object({
      beneficiaryId: objectIdSchema('Beneficiary'),
      kebeleId: optionalObjectIdSchema('Kebele office'),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            quantity: positiveNumberSchema('Distribution quantity'),
            unitPrice: nonNegativeNumberSchema('Unit price').optional()
          })
        )
        .min(1, 'At least one distribution item is required'),
      collectedBy: z
        .object({
          collectorType: z.enum(['HEAD', 'PROXY']).optional().default('HEAD'),
          collectorName: personNameSchema('Collector name').optional(),
          collectorId: beneficiaryIdNumberSchema('Collector ID').optional()
        })
        .optional(),
      payment: z
        .object({
          method: z.enum(PAYMENT_METHODS).optional().default('CASH'),
          paymentReference: z.string().trim().max(60).optional()
        })
        .optional()
    })
    .superRefine((data, ctx) => {
      const seen = new Set();
      for (let i = 0; i < data.items.length; i++) {
        const id = String(data.items[i].goodsId);
        if (seen.has(id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', i, 'goodsId'],
            message: 'Duplicate commodity in distribution items'
          });
          return;
        }
        seen.add(id);
      }

      if (data.collectedBy && data.collectedBy.collectorType === 'PROXY') {
        if (!data.collectedBy.collectorName) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['collectedBy', 'collectorName'],
            message: 'Proxy collector name is required when someone other than the head collects'
          });
        }
        if (!data.collectedBy.collectorId) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['collectedBy', 'collectorId'],
            message: 'Proxy collector ID number is required when someone other than the head collects'
          });
        }
      }

      if (data.payment && data.payment.method && data.payment.method !== 'CASH') {
        if (!data.payment.paymentReference || !data.payment.paymentReference.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['payment', 'paymentReference'],
            message: 'Authorized sample payment reference is required for electronic settlement'
          });
        }
      }
    })
};

const requestReversalSchema = {
  params: idParamSchema,
  body: z.object({
    reason: z
      .string({ required_error: 'Reversal reason is required' })
      .trim()
      .min(3, 'Reversal reason must be at least 3 characters')
      .max(300)
  })
};

const decideReversalSchema = {
  params: idParamSchema,
  body: z
    .object({
      decision: z.enum(['approve', 'reject']),
      decisionNote: z.string().trim().max(300).optional()
    })
    .superRefine((data, ctx) => {
      if (data.decision === 'reject' && (!data.decisionNote || data.decisionNote.trim().length < 3)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['decisionNote'],
          message: 'A written reason is required when rejecting a reversal request'
        });
      }
    })
};

const tierInputSchema = z.object({
  minMembers: z.coerce.number().int().min(1),
  maxMembers: z.coerce.number().int().min(1).nullable().optional(),
  quantity: nonNegativeNumberSchema('Tier quantity')
});

const upsertQuotaRuleSchema = {
  body: z.object({
    goodsId: objectIdSchema('Goods'),
    quantityPerPerson: positiveNumberSchema('Quantity per person').optional(),
    minPerHousehold: nonNegativeNumberSchema('Min per household').optional(),
    maxPerHousehold: positiveNumberSchema('Max per household').optional(),
    useFamilyTiers: z.boolean().optional(),
    shortageMode: z.boolean().optional(),
    familyTiers: z.array(tierInputSchema).max(20).optional(),
    shortageTiers: z.array(tierInputSchema).max(20).optional(),
    active: z.boolean().optional()
  })
};

const woredaOverrideSchema = {
  params: z.object({
    goodsId: objectIdSchema('Goods')
  }),
  body: z.object({
    woredaId: objectIdSchema('Woreda'),
    reason: z.string({ required_error: 'Reason is required for a Woreda quota override' }).trim().min(3, 'Reason must be at least 3 characters').max(300),
    familyTiers: z.array(tierInputSchema).min(1, 'At least one normal tier is required').max(20),
    shortageTiers: z.array(tierInputSchema).max(20).optional()
  })
};

const getBeneficiaryQuotaSchema = {
  params: z.object({
    beneficiaryId: objectIdSchema('Beneficiary ID')
  }),
  query: z.object({
    periodKey: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Period key must be YYYY-MM').optional()
  })
};

const createGoodSchema = {
  body: z.object({
    name: z.string({ required_error: 'Good name is required' }).trim().min(2, 'Good name must be at least 2 characters').max(100),
    nameAm: z.string().trim().max(100).optional(),
    category: z.string().trim().max(80).optional(),
    unit: z.enum(GOODS_UNITS, {
      errorMap: () => ({ message: `Unit must be one of: ${GOODS_UNITS.join(', ')}` })
    }),
    priceCeiling: nonNegativeNumberSchema('Price ceiling').optional(),
    defaultQuotaPerPerson: positiveNumberSchema('Default quota per person').optional(),
    defaultMaxPerHousehold: positiveNumberSchema('Default max per household').optional()
  })
};

const updateGoodSchema = {
  params: idParamSchema,
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    nameAm: z.string().trim().max(100).optional(),
    category: z.string().trim().max(80).optional(),
    unit: z.enum(GOODS_UNITS).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    priceCeiling: nonNegativeNumberSchema('Price ceiling').optional(),
    defaultQuotaPerPerson: positiveNumberSchema('Default quota per person').optional(),
    defaultMaxPerHousehold: positiveNumberSchema('Default max per household').optional()
  })
};

module.exports = {
  listDistributionsSchema,
  getDistributionByIdSchema: { params: idParamSchema },
  recordDistributionSchema,
  requestReversalSchema,
  decideReversalSchema,
  upsertQuotaRuleSchema,
  woredaOverrideSchema,
  getBeneficiaryQuotaSchema,
  createGoodSchema,
  updateGoodSchema,
  getGoodByIdSchema: { params: idParamSchema }
};

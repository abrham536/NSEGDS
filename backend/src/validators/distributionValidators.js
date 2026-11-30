const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  validDateSchema,
  idParamSchema
} = require('./common');

const GOODS_UNITS = ['kg', 'liter', 'piece', 'quintal'];

const listDistributionsSchema = {
  query: z.object({
    kebeleId: optionalObjectIdSchema('Kebele ID'),
    beneficiaryId: optionalObjectIdSchema('Beneficiary ID'),
    periodKey: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Period key must be YYYY-MM').optional(),
    startDate: validDateSchema('Start date').optional(),
    endDate: validDateSchema('End date').optional()
  })
};

const recordDistributionSchema = {
  body: z
    .object({
      beneficiaryId: objectIdSchema('Beneficiary'),
      kebeleId: objectIdSchema('Kebele office'),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            quantity: positiveNumberSchema('Distribution quantity')
          })
        )
        .min(1, 'At least one distribution item is required')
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
    })
};

const upsertQuotaRuleSchema = {
  body: z.object({
    goodsId: objectIdSchema('Goods'),
    quantityPerPerson: positiveNumberSchema('Quantity per person'),
    maxPerHousehold: positiveNumberSchema('Max per household'),
    active: z.boolean().optional()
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
  upsertQuotaRuleSchema,
  getBeneficiaryQuotaSchema,
  createGoodSchema,
  updateGoodSchema,
  getGoodByIdSchema: { params: idParamSchema }
};

const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  validDateSchema,
  ethiopianPhoneSchema,
  optionalEthiopianPhoneSchema,
  optionalEmailSchema
} = require('./common');

const updatePriceCeilingSchema = {
  params: z.object({
    goodsId: objectIdSchema('Commodity ID')
  }),
  body: z
    .object({
      priceCeiling: nonNegativeNumberSchema('Price ceiling').optional(),
      defaultQuotaPerPerson: positiveNumberSchema('Default quota per person').optional(),
      defaultMaxPerHousehold: positiveNumberSchema('Default max per household').optional()
    })
    .refine(
      d =>
        d.priceCeiling !== undefined ||
        d.defaultQuotaPerPerson !== undefined ||
        d.defaultMaxPerHousehold !== undefined,
      { message: 'At least one pricing or quota field is required' }
    )
};

const allocateWoredasSchema = {
  body: z
    .object({
      cycleCode: z.string({ required_error: 'Cycle code is required' }).trim().min(2).max(40),
      title: z.string().trim().max(150).optional(),
      titleAm: z.string().trim().max(150).optional(),
      month: z.string({ required_error: 'Month is required' }).trim().min(4).max(20),
      allocations: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            totalZoneQuantity: positiveNumberSchema('Total zone quantity'),
            woredaId: optionalObjectIdSchema('Woreda ID')
          })
        )
        .min(1, 'At least one commodity allocation is required')
    })
    .superRefine((data, ctx) => {
      const seen = new Set();
      for (let i = 0; i < data.allocations.length; i++) {
        const id = String(data.allocations[i].goodsId);
        if (seen.has(id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['allocations', i, 'goodsId'],
            message: 'Duplicate commodity in zone allocation'
          });
          return;
        }
        seen.add(id);
      }
    })
};

const allocateKebelesSchema = {
  body: z.object({
    cycleId: objectIdSchema('Distribution cycle'),
    kebeleAllocations: z
      .array(
        z.object({
          kebeleId: objectIdSchema('Kebele'),
          storeId: objectIdSchema('Cooperative store'),
          goodsId: objectIdSchema('Commodity'),
          allocatedQuantity: positiveNumberSchema('Allocated quantity'),
          quotaRule: z
            .object({
              quantityPerPerson: positiveNumberSchema('Quantity per person').optional(),
              maxPerHousehold: positiveNumberSchema('Max per household').optional(),
              unitPrice: nonNegativeNumberSchema('Unit price').optional()
            })
            .default({}),
          distributionWindow: z
            .object({
              startDate: validDateSchema('Window start date'),
              endDate: validDateSchema('Window end date')
            })
            .refine(w => w.endDate >= w.startDate, {
              message: 'Distribution window end date cannot be earlier than start date'
            })
            .optional()
        })
      )
      .min(1, 'At least one Kebele allocation is required')
  })
};

const confirmArrivalSchema = {
  body: z.object({
    cycleId: objectIdSchema('Distribution cycle'),
    kebeleId: objectIdSchema('Kebele'),
    goodsId: objectIdSchema('Commodity'),
    receivedQuantity: positiveNumberSchema('Received quantity').optional()
  })
};

const posSearchQuerySchema = {
  query: z.object({
    query: z.string({ required_error: 'Search term (Ration ID or Fayda ID) required' }).trim().min(2, 'Search term must be at least 2 characters').max(64),
    kebeleId: optionalObjectIdSchema('Kebele ID')
  })
};

const posHandoverSchema = {
  body: z
    .object({
      householdId: objectIdSchema('Household ID'),
      cycleId: objectIdSchema('Cycle ID'),
      storeId: objectIdSchema('Store ID'),
      collectedBy: z
        .object({
          collectorType: z.enum(['HEAD', 'FAMILY_MEMBER']).default('HEAD'),
          memberId: optionalObjectIdSchema('Family Member ID'),
          idNumber: z.string().trim().max(40).optional()
        })
        .optional(),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            quantity: positiveNumberSchema('Handover quantity'),
            unitPrice: nonNegativeNumberSchema('Unit price').optional()
          })
        )
        .min(1, 'At least one commodity item is required')
    })
    .superRefine((data, ctx) => {
      const seen = new Set();
      for (let i = 0; i < data.items.length; i++) {
        const id = String(data.items[i].goodsId);
        if (seen.has(id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', i, 'goodsId'],
            message: 'Duplicate commodity in POS handover items'
          });
          return;
        }
        seen.add(id);
      }
    })
};

const sendSmsSchema = {
  body: z.object({
    kebeleId: objectIdSchema('Kebele ID'),
    cycleId: optionalObjectIdSchema('Cycle ID'),
    got: z.string().trim().max(100).optional(),
    customMessage: z.string().trim().max(500).optional()
  })
};

const gotScheduleSchema = {
  body: z.object({
    kebeleId: objectIdSchema('Kebele'),
    cycleId: objectIdSchema('Distribution cycle'),
    got: z.string({ required_error: 'Got cluster is required' }).trim().min(2).max(100),
    distributionDate: validDateSchema('Distribution date'),
    timeSlot: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(300).optional()
  })
};

const provisionWoredaOfficerSchema = {
  body: z.object({
    fullName: z.string({ required_error: 'Full name is required' }).trim().min(2).max(120),
    username: z
      .string({ required_error: 'Username is required' })
      .trim()
      .toLowerCase()
      .min(3)
      .max(50)
      .regex(/^[a-z0-9._-]+$/, 'Username can only contain letters, numbers, dots, underscores, and hyphens'),
    email: optionalEmailSchema,
    phone: optionalEthiopianPhoneSchema('Phone number'),
    password: z.string({ required_error: 'Password is required' }).min(1),
    woredaId: objectIdSchema('Woreda ID'),
    language: z.enum(['en', 'am']).optional()
  })
};

module.exports = {
  updatePriceCeilingSchema,
  allocateWoredasSchema,
  allocateKebelesSchema,
  confirmArrivalSchema,
  posSearchQuerySchema,
  posHandoverSchema,
  sendSmsSchema,
  gotScheduleSchema,
  provisionWoredaOfficerSchema,
  woredaDashboardParamsSchema: {
    params: z.object({ woredaId: optionalObjectIdSchema('Woreda ID') })
  },
  allocationLetterParamsSchema: {
    params: z.object({
      cycleId: objectIdSchema('Cycle ID'),
      kebeleId: objectIdSchema('Kebele ID')
    })
  },
  storeStockParamsSchema: {
    params: z.object({
      kebeleId: z
        .string()
        .trim()
        .refine(v => v === 'me' || /^[a-f\d]{24}$/i.test(v), {
          message: 'Invalid Kebele ID format'
        })
    })
  },
  noticePosterParamsSchema: {
    params: z.object({
      kebeleId: objectIdSchema('Kebele ID'),
      cycleId: optionalObjectIdSchema('Cycle ID')
    })
  }
};

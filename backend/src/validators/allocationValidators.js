const { z } = require('zod');
const { objectIdSchema, idParamSchema } = require('./common');

const publishAllocationsSchema = {
  body: z.object({
    goodsId: objectIdSchema('Goods ID'),
    periodKey: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}$/, 'Period key must be in YYYY-MM format')
      .optional(),
    unitPrice: z.coerce.number().min(0, 'Unit price cannot be negative').optional(),
    quotaPerPerson: z.coerce.number().positive('Quota per person must be greater than zero').optional(),
    minPerHousehold: z.coerce.number().min(0, 'Minimum per household cannot be negative').optional(),
    maxPerHousehold: z.coerce.number().positive('Max per household must be greater than zero').optional(),
    note: z.string().trim().max(300).optional(),
    allocations: z
      .array(
        z.object({
          toLocationId: objectIdSchema('Target office ID'),
          allocatedQuantity: z.coerce.number().positive('Allocated quantity must be greater than zero')
        })
      )
      .min(1, 'At least one office allocation is required')
  })
};

const listAllocationsSchema = {
  query: z.object({
    periodKey: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
    level: z.enum(['zone_to_woreda', 'woreda_to_kebele']).optional(),
    status: z
      .enum(['allocated', 'letter_issued', 'dispatched', 'received', 'received_with_shortage'])
      .optional(),
    goodsId: objectIdSchema('Goods ID').optional()
  })
};

const issueCollectionLetterSchema = {
  params: idParamSchema,
  body: z.object({
    assignedDistributerId: objectIdSchema('Assigned distributer ID'),
    letterNote: z.string().trim().max(300).optional()
  })
};

module.exports = {
  publishAllocationsSchema,
  listAllocationsSchema,
  allocationIdParamSchema: { params: idParamSchema },
  issueCollectionLetterSchema
};

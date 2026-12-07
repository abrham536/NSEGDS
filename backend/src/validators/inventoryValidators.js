const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  validDateSchema,
  idParamSchema
} = require('./common');

const listInventorySchema = {
  query: z.object({
    locationId: optionalObjectIdSchema('Location ID'),
    goodsId: optionalObjectIdSchema('Goods ID'),
    status: z.enum(['available', 'written_off']).optional()
  })
};

const expiringQuerySchema = {
  query: z.object({
    days: z.coerce.number().int().min(1).max(365).optional(),
    locationId: optionalObjectIdSchema('Location ID')
  })
};

const movementsQuerySchema = {
  query: z.object({
    locationId: optionalObjectIdSchema('Location ID'),
    goodsId: optionalObjectIdSchema('Goods ID'),
    type: z.enum(['receipt', 'transfer_in', 'transfer_out', 'distribution', 'reversal', 'adjustment', 'write_off']).optional(),
    startDate: validDateSchema('Start date').optional(),
    endDate: validDateSchema('End date').optional()
  })
};

const receiveStockSchema = {
  body: z.object({
    locationId: optionalObjectIdSchema('Location'),
    goodsId: objectIdSchema('Goods'),
    batchNumber: z
      .string({ required_error: 'Batch number is required' })
      .trim()
      .min(2, 'Batch number must be at least 2 characters')
      .max(60, 'Batch number is too long'),
    quantity: positiveNumberSchema('Quantity'),
    expiryDate: validDateSchema('Expiry date').refine(d => d > new Date(), {
      message: 'Expiry date must be in the future'
    }),
    receivedDate: validDateSchema('Received date').optional()
  })
};

const adjustStockSchema = {
  body: z.object({
    locationId: optionalObjectIdSchema('Location'),
    goodsId: objectIdSchema('Goods'),
    batchNumber: z
      .string({ required_error: 'Batch number is required' })
      .trim()
      .min(1, 'Batch number is required')
      .max(60),
    newQuantity: nonNegativeNumberSchema('New quantity'),
    reason: z
      .string({ required_error: 'A mandatory reason is required for stock adjustment' })
      .trim()
      .min(3, 'Adjustment reason must be at least 3 characters')
      .max(300),
    stockCountId: optionalObjectIdSchema('Stock count ID')
  })
};

const writeOffStockSchema = {
  body: z.object({
    locationId: optionalObjectIdSchema('Location'),
    goodsId: objectIdSchema('Goods'),
    batchNumber: z
      .string({ required_error: 'Batch number is required' })
      .trim()
      .min(1, 'Batch number is required')
      .max(60),
    quantity: positiveNumberSchema('Quantity').optional(),
    reason: z
      .string({ required_error: 'Write-off reason is required' })
      .trim()
      .min(3, 'Write-off reason must be at least 3 characters')
      .max(300)
  })
};

const recordStockCountSchema = {
  body: z.object({
    locationId: optionalObjectIdSchema('Location'),
    goodsId: objectIdSchema('Goods'),
    batchNumber: z
      .string({ required_error: 'Batch number is required' })
      .trim()
      .min(1, 'Batch number is required')
      .max(60),
    countedQuantity: nonNegativeNumberSchema('Counted quantity'),
    notes: z.string().trim().max(300).optional()
  })
};

const setStockLevelSchema = {
  body: z.object({
    locationId: optionalObjectIdSchema('Location'),
    goodsId: objectIdSchema('Goods'),
    minLevel: nonNegativeNumberSchema('Minimum stock level')
  })
};

const listAdjustmentRequestsSchema = {
  query: z.object({
    status: z.enum(['pending', 'approved', 'rejected', 'all']).optional()
  })
};

const decideAdjustmentRequestSchema = {
  params: idParamSchema,
  body: z
    .object({
      decision: z.enum(['approve', 'reject']),
      decisionReason: z.string().trim().max(500).optional()
    })
    .superRefine((data, ctx) => {
      if (data.decision === 'reject' && (!data.decisionReason || data.decisionReason.trim().length < 10)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['decisionReason'],
          message: 'Rejection reason must be at least 10 characters'
        });
      }
    })
};

module.exports = {
  listInventorySchema,
  expiringQuerySchema,
  movementsQuerySchema,
  receiveStockSchema,
  adjustStockSchema,
  writeOffStockSchema,
  recordStockCountSchema,
  setStockLevelSchema,
  listAdjustmentRequestsSchema,
  decideAdjustmentRequestSchema
};

const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  idParamSchema
} = require('./common');

const noDuplicateGoodsRefinement = (items, ctx, fieldName = 'items') => {
  const seen = new Set();
  for (let i = 0; i < items.length; i++) {
    const id = String(items[i].goodsId);
    if (seen.has(id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [fieldName, i, 'goodsId'],
        message: 'Duplicate commodity in items list; combine quantities into a single line'
      });
      return;
    }
    seen.add(id);
  }
};

const listStockRequestsSchema = {
  query: z.object({
    status: z.enum(['pending', 'approved', 'rejected', 'fulfilled', 'cancelled']).optional(),
    fromLocationId: optionalObjectIdSchema('From Location ID'),
    toLocationId: optionalObjectIdSchema('To Location ID')
  })
};

const createStockRequestSchema = {
  body: z
    .object({
      fromLocationId: objectIdSchema('Requesting location'),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            quantityRequested: positiveNumberSchema('Requested quantity')
          })
        )
        .min(1, 'At least one item is required')
    })
    .superRefine((data, ctx) => noDuplicateGoodsRefinement(data.items, ctx))
};

const decideStockRequestSchema = {
  params: idParamSchema,
  body: z.object({
    decision: z.enum(['approve', 'reject'], {
      errorMap: () => ({ message: "Decision must be 'approve' or 'reject'" })
    }),
    itemsApproved: z
      .array(
        z.object({
          goodsId: objectIdSchema('Commodity'),
          quantityApproved: nonNegativeNumberSchema('Approved quantity')
        })
      )
      .optional(),
    decisionNote: z.string().trim().max(300).optional()
  })
};

const listTransfersSchema = {
  query: z.object({
    status: z.enum(['in_transit', 'received', 'received_with_discrepancy']).optional(),
    fromLocationId: optionalObjectIdSchema('From Location ID'),
    toLocationId: optionalObjectIdSchema('To Location ID')
  })
};

const dispatchTransferSchema = {
  body: z
    .object({
      requestId: optionalObjectIdSchema('Stock Request ID'),
      fromLocationId: objectIdSchema('Origin location'),
      toLocationId: objectIdSchema('Destination location'),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Commodity'),
            quantitySent: positiveNumberSchema('Quantity sent')
          })
        )
        .min(1, 'At least one item is required')
    })
    .refine(data => data.fromLocationId !== data.toLocationId, {
      message: 'Origin and destination offices cannot be the same'
    })
    .superRefine((data, ctx) => noDuplicateGoodsRefinement(data.items, ctx))
};

const confirmReceiptSchema = {
  params: idParamSchema,
  body: z.object({
    receivedItems: z
      .array(
        z.object({
          goodsId: objectIdSchema('Commodity'),
          batchNumber: z.string().trim().min(1).optional(),
          quantityReceived: nonNegativeNumberSchema('Quantity received')
        })
      )
      .min(1, 'Received items array is required'),
    discrepancyNote: z.string().trim().max(500).optional()
  })
};

module.exports = {
  listStockRequestsSchema,
  getStockRequestByIdSchema: { params: idParamSchema },
  createStockRequestSchema,
  decideStockRequestSchema,
  cancelStockRequestSchema: { params: idParamSchema },
  listTransfersSchema,
  getTransferByIdSchema: { params: idParamSchema },
  dispatchTransferSchema,
  confirmReceiptSchema
};

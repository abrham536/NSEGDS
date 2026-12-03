const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  positiveNumberSchema,
  nonNegativeNumberSchema,
  idParamSchema
} = require('./common');

const SUPPLY_ORDER_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'cancelled',
  'dispatched',
  'received',
  'received_with_shortage'
];

const listSupplyOrdersSchema = {
  query: z.object({
    status: z.enum(SUPPLY_ORDER_STATUSES).optional(),
    fromLocationId: optionalObjectIdSchema('From location ID'),
    toLocationId: optionalObjectIdSchema('To location ID')
  })
};

const createSupplyOrderSchema = {
  body: z
    .object({
      fromLocationId: optionalObjectIdSchema('Requesting office ID'),
      items: z
        .array(
          z.object({
            goodsId: objectIdSchema('Goods'),
            quantityRequested: positiveNumberSchema('Requested quantity')
          })
        )
        .min(1, 'At least one item is required')
    })
    .superRefine((data, ctx) => {
      const seen = new Set();
      data.items.forEach((item, idx) => {
        const key = String(item.goodsId);
        if (seen.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['items', idx, 'goodsId'],
            message: 'Duplicate commodity in supply order'
          });
        }
        seen.add(key);
      });
    })
};

const decideSupplyOrderSchema = {
  params: idParamSchema,
  body: z
    .object({
      decision: z.enum(['approve', 'reject']),
      decisionNote: z.string().trim().max(300).optional(),
      itemsApproved: z
        .array(
          z.object({
            goodsId: objectIdSchema('Goods'),
            quantityApproved: nonNegativeNumberSchema('Approved quantity')
          })
        )
        .optional()
    })
    .superRefine((data, ctx) => {
      if (data.decision === 'reject' && (!data.decisionNote || data.decisionNote.trim().length < 3)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['decisionNote'],
          message: 'A written reason is required when rejecting an order'
        });
      }
    })
};

const dispatchSupplyOrderSchema = {
  params: idParamSchema,
  body: z.object({
    items: z
      .array(
        z.object({
          goodsId: objectIdSchema('Goods'),
          quantitySent: positiveNumberSchema('Sent quantity')
        })
      )
      .optional()
  })
};

const receiveSupplyOrderSchema = {
  params: idParamSchema,
  body: z.object({
    receivedItems: z
      .array(
        z.object({
          goodsId: objectIdSchema('Goods'),
          quantityReceived: nonNegativeNumberSchema('Received quantity')
        })
      )
      .min(1, 'Received items list is required'),
    shortageNote: z.string().trim().max(300).optional()
  })
};

module.exports = {
  SUPPLY_ORDER_STATUSES,
  listSupplyOrdersSchema,
  getSupplyOrderByIdSchema: { params: idParamSchema },
  createSupplyOrderSchema,
  decideSupplyOrderSchema,
  cancelSupplyOrderSchema: { params: idParamSchema },
  dispatchSupplyOrderSchema,
  receiveSupplyOrderSchema
};

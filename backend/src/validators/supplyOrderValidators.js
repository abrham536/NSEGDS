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
    transfer_note_number: z
      .string({ required_error: 'Transfer note number is required' })
      .trim()
      .min(1, 'Transfer note number is required')
      .max(64),
    receivedItems: z
      .array(
        z.object({
          goodsId: objectIdSchema('Goods'),
          quantityReceived: nonNegativeNumberSchema('Received quantity')
        })
      )
      .min(1, 'Received items list is required'),
    receipt_remark: z.string().trim().max(500).nullable().optional(),
    shortageNote: z.string().trim().max(500).optional()
  })
};

const acknowledgeShortageSchema = {
  params: idParamSchema,
  body: z.object({
    shortage_status: z.enum(['accepted', 'under_investigation'], {
      errorMap: () => ({ message: 'Shortage status must be accepted or under_investigation' })
    }),
    shortage_reason: z
      .string({ required_error: 'Shortage reason is required' })
      .trim()
      .min(10, 'Shortage reason must be at least 10 characters')
      .max(500, 'Shortage reason cannot exceed 500 characters')
  })
};

const rejectCollectionSchema = {
  params: idParamSchema,
  body: z.object({
    reason: z
      .string({ required_error: 'Rejection reason is required' })
      .trim()
      .min(5, 'Rejection reason must be at least 5 characters')
      .max(500, 'Rejection reason cannot exceed 500 characters')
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
  rejectCollectionSchema,
  receiveSupplyOrderSchema,
  acknowledgeShortageSchema
};

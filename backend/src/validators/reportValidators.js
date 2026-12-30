const { z } = require('zod');
const { optionalObjectIdSchema, validDateSchema } = require('./common');

const optionalDateQuerySchema = (label) =>
  z.preprocess(
    val => (val === '' || val === null ? undefined : val),
    validDateSchema(label).optional()
  );

const inventoryReportSchema = {
  query: z.object({
    locationId: optionalObjectIdSchema('Location ID'),
    goodsId: optionalObjectIdSchema('Goods ID')
  })
};

const distributionReportSchema = {
  query: z.object({
    kebeleId: optionalObjectIdSchema('Kebele ID'),
    goodsId: optionalObjectIdSchema('Goods ID'),
    periodKey: z.string().trim().max(16).optional(),
    startDate: optionalDateQuerySchema('Start date'),
    endDate: optionalDateQuerySchema('End date')
  })
};

const beneficiariesReportSchema = {
  query: z.object({
    woredaId: optionalObjectIdSchema('Woreda ID'),
    kebeleId: optionalObjectIdSchema('Kebele ID'),
    status: z.enum(['registered', 'verified', 'returned', 'suspended', 'transferred']).optional()
  })
};

const movementsReportSchema = {
  query: z.object({
    locationId: optionalObjectIdSchema('Location ID'),
    goodsId: optionalObjectIdSchema('Goods ID'),
    type: z.enum(['receipt', 'transfer_in', 'transfer_out', 'distribution', 'reversal', 'adjustment', 'write_off']).optional(),
    startDate: optionalDateQuerySchema('Start date'),
    endDate: optionalDateQuerySchema('End date')
  })
};

const allocationsReportSchema = {
  query: z.object({
    locationId: optionalObjectIdSchema('Location ID'),
    goodsId: optionalObjectIdSchema('Goods ID'),
    periodKey: z.string().trim().max(16).optional(),
    level: z.enum(['zone_to_woreda', 'woreda_to_kebele']).optional(),
    status: z
      .enum(['allocated', 'letter_issued', 'dispatched', 'received', 'received_with_shortage'])
      .optional()
  })
};

const reconciliationReportSchema = {
  query: z.object({
    locationId: optionalObjectIdSchema('Location ID'),
    goodsId: optionalObjectIdSchema('Goods ID'),
    status: z.enum(['dispatched', 'received', 'received_with_shortage']).optional(),
    startDate: optionalDateQuerySchema('Start date'),
    endDate: optionalDateQuerySchema('End date')
  })
};

const collectionStatusReportSchema = {
  query: z.object({
    kebeleId: optionalObjectIdSchema('Kebele ID'),
    periodKey: z.string().trim().max(16).optional()
  })
};

module.exports = {
  inventoryReportSchema,
  distributionReportSchema,
  beneficiariesReportSchema,
  movementsReportSchema,
  allocationsReportSchema,
  reconciliationReportSchema,
  collectionStatusReportSchema
};

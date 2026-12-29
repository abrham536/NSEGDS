const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  optionalEthiopianPhoneSchema,
  optionalEmailSchema,
  idParamSchema
} = require('./common');

const staffPayloadSchema = z.object({
  fullName: z.string({ required_error: 'Officer full name is required' }).trim().min(2).max(120),
  username: z
    .string({ required_error: 'Username is required' })
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters')
    .max(50)
    .regex(/^[a-z0-9._-]+$/, 'Username can only contain letters, numbers, dots, underscores, and hyphens'),
  password: z.string({ required_error: 'Password is required' }).min(1),
  phone: optionalEthiopianPhoneSchema('Phone number'),
  email: optionalEmailSchema
});

const createLocationSchema = {
  body: z
    .object({
      name: z.string({ required_error: 'Location name is required' }).trim().min(2).max(120),
      nameAm: z.string().trim().max(120).optional(),
      code: z.string({ required_error: 'Location code is required' }).trim().min(2).max(40),
      type: z.enum(['zone', 'woreda', 'kebele']),
      adminType: z.enum(['ZONE', 'CITY_ADMIN', 'RURAL_WOREDA', 'KEBELE']).optional(),
      parentId: optionalObjectIdSchema('Parent office ID')
    })
    .refine(d => d.type === 'zone' || Boolean(d.parentId), {
      message: 'Non-zone locations must have a parent office assigned'
    })
};

const updateLocationSchema = {
  params: idParamSchema,
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    nameAm: z.string().trim().max(120).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    parentId: optionalObjectIdSchema('Parent office ID')
  })
};

const createZoneWithOfficerSchema = {
  body: z.object({
    name: z.string({ required_error: 'Zone name is required' }).trim().min(2).max(120),
    nameAm: z.string().trim().max(120).optional(),
    code: z.string({ required_error: 'Zone code is required' }).trim().min(2).max(40),
    population: z.coerce.number().int().min(0).optional(),
    householdCount: z.coerce.number().int().min(0).optional(),
    officer: staffPayloadSchema
  })
};

const createWoredaWithOfficerSchema = {
  body: z.object({
    name: z.string({ required_error: 'Woreda name is required' }).trim().min(2).max(120),
    nameAm: z.string().trim().max(120).optional(),
    code: z.string({ required_error: 'Woreda code is required' }).trim().min(2).max(40),
    adminType: z.enum(['CITY_ADMIN', 'RURAL_WOREDA']).optional(),
    population: z.coerce.number().int().min(0).optional(),
    householdCount: z.coerce.number().int().min(0).optional(),
    officer: staffPayloadSchema,
    distributer: staffPayloadSchema.optional()
  })
};

const createKebeleWithOfficerSchema = {
  body: z.object({
    name: z.string({ required_error: 'Kebele name is required' }).trim().min(2).max(120),
    nameAm: z.string().trim().max(120).optional(),
    code: z.string({ required_error: 'Kebele code is required' }).trim().min(2).max(40),
    woredaId: optionalObjectIdSchema('Woreda ID'),
    population: z.coerce.number().int().min(0).optional(),
    householdCount: z.coerce.number().int().min(0).optional(),
    gots: z.array(z.string().trim().min(1)).optional(),
    officer: staffPayloadSchema,
    distributer: staffPayloadSchema.optional()
  })
};

const createDistributorWithStorekeeperSchema = {
  body: z.object({
    name: z.string({ required_error: 'Distributor name is required' }).trim().min(2).max(150),
    nameAm: z.string().trim().max(150).optional(),
    code: z.string({ required_error: 'Distributor code is required' }).trim().min(2).max(40),
    kebeleId: objectIdSchema('Kebele ID'),
    contactPhone: optionalEthiopianPhoneSchema('Contact phone'),
    address: z.string().trim().max(200).optional(),
    storekeeper: staffPayloadSchema
  })
};

const updateKebeleGotsSchema = {
  params: idParamSchema,
  body: z.object({
    gots: z.array(z.string().trim().min(1, 'Got name cannot be empty').max(100)).max(50)
  })
};

module.exports = {
  getLocationByIdSchema: { params: idParamSchema },
  createLocationSchema,
  updateLocationSchema,
  updateKebeleGotsSchema,
  createZoneWithOfficerSchema,
  createWoredaWithOfficerSchema,
  createKebeleWithOfficerSchema,
  createDistributorWithStorekeeperSchema
};

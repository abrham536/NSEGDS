const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  optionalEthiopianPhoneSchema,
  optionalEmailSchema,
  idParamSchema
} = require('./common');

const USER_ROLES = [
  'admin',
  'zone_officer',
  'woreda_officer',
  'kebele_officer',
  'distributer',
  'SYSTEM_ADMIN',
  'ZONE_EXPERT',
  'WOREDA_OFFICER',
  'KEBELE_OFFICER',
  'STOREKEEPER',
  'store_manager'
];

const listUsersSchema = {
  query: z.object({
    role: z.enum(USER_ROLES).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    locationId: optionalObjectIdSchema('Location ID')
  })
};

const createUserSchema = {
  body: z.object({
    fullName: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(120, 'Full name must be under 120 characters'),
    username: z
      .string({ required_error: 'Username is required' })
      .trim()
      .toLowerCase()
      .min(3, 'Username must be at least 3 characters')
      .max(50, 'Username must be under 50 characters')
      .regex(/^[a-z0-9._-]+$/, 'Username can only contain letters, numbers, dots, underscores, and hyphens'),
    email: optionalEmailSchema,
    password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required'),
    phone: optionalEthiopianPhoneSchema('Phone number'),
    role: z.enum(USER_ROLES, {
      errorMap: () => ({ message: 'Invalid user role specified' })
    }),
    locationId: optionalObjectIdSchema('Location ID'),
    assignedGots: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    language: z.enum(['en', 'am']).optional(),
    mustChangePassword: z.boolean().optional()
  })
};

const updateUserSchema = {
  params: idParamSchema,
  body: z.object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
    email: optionalEmailSchema,
    phone: optionalEthiopianPhoneSchema('Phone number'),
    role: z.enum(USER_ROLES, {
      errorMap: () => ({ message: 'Invalid user role specified' })
    }).optional(),
    locationId: optionalObjectIdSchema('Location ID'),
    assignedGots: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    language: z.enum(['en', 'am']).optional(),
    password: z.string().min(1).optional()
  })
};

const resetPasswordSchema = {
  params: idParamSchema,
  body: z.object({
    newPassword: z.string({ required_error: 'New password is required' }).min(1, 'New password is required'),
    mustChangePassword: z.boolean().optional()
  })
};

const updateUserStatusSchema = {
  params: idParamSchema,
  body: z
    .object({
      status: z.enum(['active', 'inactive']).optional(),
      unlock: z.boolean().optional()
    })
    .refine(data => data.status !== undefined || data.unlock !== undefined, {
      message: 'Either status or unlock flag must be provided'
    })
};

module.exports = {
  listUsersSchema,
  getUserByIdSchema: { params: idParamSchema },
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
  updateUserStatusSchema,
  USER_ROLES
};

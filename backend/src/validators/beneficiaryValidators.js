const { z } = require('zod');
const {
  objectIdSchema,
  optionalObjectIdSchema,
  householdPhoneSchema,
  optionalHouseholdPhoneSchema,
  fayda16DigitSchema,
  beneficiaryIdNumberSchema,
  personNameSchema,
  idParamSchema
} = require('./common');

const EXEMPT_REASONS = [
  '',
  'UNDERAGE_NO_ID',
  'BIRTH_CERTIFICATE_PENDING',
  'ELDERLY_UNABLE',
  'DISABILITY_UNABLE',
  'OTHER_SPECIAL_CASE'
];

const familyMemberInputSchema = z
  .object({
    name: personNameSchema('Dependent name'),
    relationship: z.enum(['Spouse', 'Child', 'Parent', 'Sibling', 'Other']).default('Child'),
    faydaOrBirthId: z.string().trim().optional(),
    idExempt: z.boolean().optional().default(false),
    idExemptReason: z.enum(EXEMPT_REASONS).optional().default(''),
    age: z.coerce.number().int('Age must be a whole number').min(0, 'Age cannot be negative').max(130, 'Invalid age').default(0),
    dateOfBirth: z.coerce.date().optional(),
    gender: z.enum(['male', 'female']).default('male'),
    status: z.enum(['active', 'removed']).optional().default('active'),
    removedReason: z.string().trim().max(200).optional().default('')
  })
  .superRefine((dep, ctx) => {
    if (dep.idExempt) {
      if (!dep.idExemptReason) {
        if (dep.age < 18) {
          dep.idExemptReason = 'UNDERAGE_NO_ID';
        } else {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['idExemptReason'],
            message: 'Special-case exemption reason is required when dependent has no ID'
          });
        }
      }
      dep.faydaOrBirthId = undefined;
      return;
    }

    const parsedId = beneficiaryIdNumberSchema('Dependent Fayda / Birth Certificate ID').safeParse(
      dep.faydaOrBirthId || ''
    );
    if (!parsedId.success) {
      parsedId.error.issues.forEach(issue =>
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['faydaOrBirthId'],
          message: issue.message
        })
      );
      return;
    }
    dep.faydaOrBirthId = parsedId.data.toUpperCase();
  });

const listBeneficiariesSchema = {
  query: z.object({
    kebeleId: optionalObjectIdSchema('Kebele ID'),
    woredaId: optionalObjectIdSchema('Woreda ID'),
    status: z.enum(['registered', 'verified', 'returned', 'transferred', 'suspended']).optional(),
    got: z.string().trim().max(100).optional(),
    search: z.string().trim().max(100).optional()
  })
};

const checkIdQuerySchema = {
  query: z
    .object({
      idNumber: z.string().trim().optional(),
      faydaId: z.string().trim().optional(),
      idType: z.enum(['fayda', 'kebele']).optional(),
      kebeleId: optionalObjectIdSchema('Kebele ID'),
      excludeId: optionalObjectIdSchema('Exclude Household ID')
    })
    .refine(q => Boolean(q.faydaId || q.idNumber), {
      message: 'ID number or Fayda ID is required'
    })
};

const registerBeneficiarySchema = {
  body: z
    .object({
      headName: personNameSchema('Household head name'),
      gender: z.enum(['male', 'female'], {
        errorMap: () => ({ message: "Gender must be 'male' or 'female'" })
      }),
      maritalStatus: z.enum(['Single', 'Married', 'Divorced', 'Widowed']).optional(),
      idType: z.enum(['fayda', 'kebele']).optional(),
      idNumber: z.string().trim().optional(),
      faydaId: z.string().trim().optional(),
      phone: householdPhoneSchema('Phone number'),
      got: z.string().trim().max(100).optional(),
      houseNumber: z.string().trim().max(50).optional(),
      address: z.string().trim().max(200).optional(),
      kebeleId: objectIdSchema('Kebele office'),
      familySize: z.coerce.number().int('Family size must be a whole number').min(1, 'Family size must be at least 1').max(30, 'Family size cannot exceed 30').optional(),
      familyMembers: z.array(familyMemberInputSchema).max(29, 'Cannot exceed 29 dependents').optional()
    })
    .superRefine((data, ctx) => {
      const primaryId = (data.faydaId || data.idNumber || '').trim();
      if (!primaryId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['faydaId'],
          message: 'National/Fayda ID number is required'
        });
        return;
      }

      const idValidator =
        data.idType === 'kebele'
          ? beneficiaryIdNumberSchema('Kebele ID')
          : fayda16DigitSchema('National ID (Fayda)');

      const parsed = idValidator.safeParse(primaryId);
      if (!parsed.success) {
        parsed.error.issues.forEach(issue =>
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['faydaId'],
            message: issue.message
          })
        );
      }

      if (data.familyMembers && data.familyMembers.length > 0) {
        if (data.familySize !== undefined && data.familySize !== 1 + data.familyMembers.length) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['familySize'],
            message: `Family size (${data.familySize}) must equal 1 + number of dependents (${1 + data.familyMembers.length})`
          });
        }

        const seen = new Set([primaryId.toUpperCase()]);
        for (let i = 0; i < data.familyMembers.length; i++) {
          const member = data.familyMembers[i];
          if (member.idExempt || !member.faydaOrBirthId) continue;
          const depId = member.faydaOrBirthId.trim().toUpperCase();
          if (seen.has(depId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['familyMembers', i, 'faydaOrBirthId'],
              message: `Duplicate ID within this registration: ID ${depId} appears more than once in the household form.`
            });
            break;
          }
          seen.add(depId);
        }
      }
    })
};

const updateFamilyMembersSchema = {
  params: idParamSchema,
  body: z.object({
    familyMembers: z.array(familyMemberInputSchema).max(29, 'Cannot exceed 29 dependents').default([]),
    maritalStatus: z.enum(['Single', 'Married', 'Divorced', 'Widowed']).optional(),
    phone: optionalHouseholdPhoneSchema('Phone number'),
    got: z.string().trim().max(100).optional(),
    houseNumber: z.string().trim().max(50).optional()
  })
};

const returnBeneficiarySchema = {
  params: idParamSchema,
  body: z.object({
    reason: z
      .string({ required_error: 'Return reason is required' })
      .trim()
      .min(3, 'Return reason must be at least 3 characters')
      .max(300)
  })
};

const resubmitBeneficiarySchema = {
  params: idParamSchema,
  body: z.object({
    headName: personNameSchema('Household head name').optional(),
    phone: optionalHouseholdPhoneSchema('Phone number'),
    got: z.string().trim().max(100).optional(),
    houseNumber: z.string().trim().max(50).optional(),
    address: z.string().trim().max(200).optional(),
    maritalStatus: z.enum(['Single', 'Married', 'Divorced', 'Widowed']).optional()
  })
};

const removeMemberSchema = {
  params: z.object({
    id: objectIdSchema('Beneficiary ID'),
    memberId: objectIdSchema('Member ID')
  }),
  body: z.object({
    reason: z
      .string({ required_error: 'Removal reason is required' })
      .trim()
      .min(2, 'Removal reason must be at least 2 characters')
      .max(200)
  })
};

const reassignHeadSchema = {
  params: idParamSchema,
  body: z.object({
    newHeadMemberId: objectIdSchema('New household head member'),
    reason: z.string().trim().max(200).optional(),
    newHeadIdNumber: z.string().trim().optional(),
    idType: z.enum(['fayda', 'kebele']).optional()
  })
};

const suspendBeneficiarySchema = {
  params: idParamSchema,
  body: z.object({
    reason: z
      .string({ required_error: 'Suspension reason is required' })
      .trim()
      .min(3, 'Suspension reason must be at least 3 characters')
      .max(300)
  })
};

const transferRequestSchema = {
  params: idParamSchema,
  body: z.object({
    targetKebeleId: objectIdSchema('Target Kebele'),
    reason: z.string().trim().max(300).optional()
  })
};

const bulkImportSchema = {
  body: z.object({
    kebeleId: objectIdSchema('Kebele office'),
    households: z
      .array(z.record(z.any()))
      .min(1, 'Kebele office and a non-empty households array are required')
      .max(1000, 'Maximum 1000 households can be imported per batch')
  })
};

const bulkVerifyBeneficiariesSchema = {
  body: z.object({
    beneficiaryIds: z
      .array(objectIdSchema('Beneficiary ID'))
      .min(1, 'Select at least one household to verify')
      .max(1000, 'Maximum 1000 households can be verified per batch')
  })
};

module.exports = {
  listBeneficiariesSchema,
  getBeneficiaryByIdSchema: { params: idParamSchema },
  checkIdQuerySchema,
  registerBeneficiarySchema,
  updateFamilyMembersSchema,
  returnBeneficiarySchema,
  resubmitBeneficiarySchema,
  removeMemberSchema,
  reassignHeadSchema,
  suspendBeneficiarySchema,
  reinstateBeneficiarySchema: { params: idParamSchema },
  transferRequestSchema,
  bulkImportSchema,
  bulkVerifyBeneficiariesSchema
};

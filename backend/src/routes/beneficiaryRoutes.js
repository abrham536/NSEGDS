const express = require('express');
const router = express.Router();
const beneficiaryController = require('../controllers/beneficiaryController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { idParamSchema } = require('../validators/common');
const {
  listBeneficiariesSchema,
  getBeneficiaryByIdSchema,
  checkIdQuerySchema,
  registerBeneficiarySchema,
  updateFamilyMembersSchema,
  suspendBeneficiarySchema,
  transferRequestSchema,
  bulkImportSchema
} = require('../validators/beneficiaryValidators');

router.use(authenticate);

// Duplicate check helper
router.get('/check-id', validate(checkIdQuerySchema), beneficiaryController.checkIdAvailability);

// Booklet slip data
router.get('/:id/booklet-slip', validate({ params: idParamSchema }), beneficiaryController.getBookletSlipData);

// Read beneficiaries (scoped by role/office)
router.get('/', validate(listBeneficiariesSchema), beneficiaryController.getBeneficiaries);
router.get('/:id', validate(getBeneficiaryByIdSchema), beneficiaryController.getBeneficiaryById);

// Register beneficiaries
router.post(
  '/bulk-import',
  requireRoles('admin', 'SYSTEM_ADMIN', 'kebele_officer', 'KEBELE_OFFICER'),
  validate(bulkImportSchema),
  beneficiaryController.bulkImportBeneficiaries
);

router.post(
  '/',
  requireRoles('admin', 'SYSTEM_ADMIN', 'kebele_officer', 'KEBELE_OFFICER'),
  validate(registerBeneficiarySchema),
  beneficiaryController.registerBeneficiary
);

// Update family members and status
router.put(
  '/:id/family',
  requireRoles('admin', 'SYSTEM_ADMIN', 'kebele_officer', 'KEBELE_OFFICER'),
  validate(updateFamilyMembersSchema),
  beneficiaryController.updateFamilyMembers
);

// Inter-Kebele transfers
router.post(
  '/:id/transfer-request',
  requireRoles('admin', 'SYSTEM_ADMIN', 'kebele_officer', 'KEBELE_OFFICER', 'woreda_officer', 'WOREDA_OFFICER'),
  validate(transferRequestSchema),
  beneficiaryController.requestHouseholdTransfer
);

router.post(
  '/:id/transfer-approve',
  requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'),
  validate({ params: idParamSchema }),
  beneficiaryController.approveHouseholdTransfer
);

// Verify beneficiary
router.post(
  '/:id/verify',
  requireRoles('admin', 'SYSTEM_ADMIN', 'kebele_officer', 'KEBELE_OFFICER', 'woreda_officer', 'WOREDA_OFFICER'),
  validate({ params: idParamSchema }),
  beneficiaryController.verifyBeneficiary
);

// Suspend beneficiary
router.post(
  '/:id/suspend',
  requireRoles('admin', 'SYSTEM_ADMIN', 'kebele_officer', 'KEBELE_OFFICER', 'woreda_officer', 'WOREDA_OFFICER'),
  validate(suspendBeneficiarySchema),
  beneficiaryController.suspendBeneficiary
);

module.exports = router;

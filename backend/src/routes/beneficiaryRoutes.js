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
  returnBeneficiarySchema,
  resubmitBeneficiarySchema,
  removeMemberSchema,
  reassignHeadSchema,
  suspendBeneficiarySchema,
  reinstateBeneficiarySchema,
  transferRequestSchema,
  bulkImportSchema,
  bulkVerifyBeneficiariesSchema
} = require('../validators/beneficiaryValidators');

router.use(authenticate);

// Operational staff only (Admin blocked per Section 4.1)
router.get(
  '/check-id',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(checkIdQuerySchema),
  beneficiaryController.checkIdAvailability
);

router.get(
  '/:id/booklet-slip',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate({ params: idParamSchema }),
  beneficiaryController.getBookletSlipData
);

router.get(
  '/',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(listBeneficiariesSchema),
  beneficiaryController.getBeneficiaries
);
router.get(
  '/:id',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(getBeneficiaryByIdSchema),
  beneficiaryController.getBeneficiaryById
);

// Kebele Officer registers, corrects, updates members, or reassigns head
router.post(
  '/bulk-import',
  requireRoles('kebele_officer'),
  validate(bulkImportSchema),
  beneficiaryController.bulkImportBeneficiaries
);

router.post(
  '/',
  requireRoles('kebele_officer'),
  validate(registerBeneficiarySchema),
  beneficiaryController.registerBeneficiary
);

router.put(
  '/:id/resubmit',
  requireRoles('kebele_officer'),
  validate(resubmitBeneficiarySchema),
  beneficiaryController.resubmitBeneficiary
);

router.put(
  '/:id/family',
  requireRoles('kebele_officer'),
  validate(updateFamilyMembersSchema),
  beneficiaryController.updateFamilyMembers
);

router.post(
  '/:id/members/:memberId/remove',
  requireRoles('kebele_officer'),
  validate(removeMemberSchema),
  beneficiaryController.removeFamilyMember
);

router.post(
  '/:id/reassign-head',
  requireRoles('kebele_officer'),
  validate(reassignHeadSchema),
  beneficiaryController.reassignHead
);

// Inter-Kebele move: Kebele Officer requests, Woreda Officer approves (Section 11)
router.post(
  '/:id/transfer-request',
  requireRoles('kebele_officer', 'woreda_officer'),
  validate(transferRequestSchema),
  beneficiaryController.requestHouseholdTransfer
);

router.post(
  '/:id/transfer-approve',
  requireRoles('woreda_officer'),
  validate({ params: idParamSchema }),
  beneficiaryController.approveHouseholdTransfer
);

// BR-11: Only Woreda Officer verifies or returns households (never Kebele Officer or Admin)
router.post(
  '/bulk-verify',
  requireRoles('woreda_officer'),
  validate(bulkVerifyBeneficiariesSchema),
  beneficiaryController.bulkVerifyBeneficiaries
);

router.post(
  '/:id/verify',
  requireRoles('woreda_officer'),
  validate({ params: idParamSchema }),
  beneficiaryController.verifyBeneficiary
);

router.post(
  '/:id/return',
  requireRoles('woreda_officer'),
  validate(returnBeneficiarySchema),
  beneficiaryController.returnBeneficiary
);

// Suspend & Reinstate (Section 5 & 9)
router.post(
  '/:id/suspend',
  requireRoles('kebele_officer', 'woreda_officer'),
  validate(suspendBeneficiarySchema),
  beneficiaryController.suspendBeneficiary
);

router.post(
  '/:id/reinstate',
  requireRoles('kebele_officer', 'woreda_officer'),
  validate(reinstateBeneficiarySchema),
  beneficiaryController.reinstateBeneficiary
);

// Remove registered households (Kebele Officer only)
router.delete(
  '/remove-all',
  requireRoles('kebele_officer'),
  beneficiaryController.removeAllBeneficiaries
);

router.delete(
  '/:id',
  requireRoles('kebele_officer'),
  validate({ params: idParamSchema }),
  beneficiaryController.removeBeneficiary
);

module.exports = router;

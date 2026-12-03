const express = require('express');
const router = express.Router();
const distributionController = require('../controllers/distributionController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  listDistributionsSchema,
  getDistributionByIdSchema,
  recordDistributionSchema,
  requestReversalSchema,
  decideReversalSchema
} = require('../validators/distributionValidators');

router.use(authenticate);

// Operational staff only (Admin excluded per Section 4.1)
router.get(
  '/',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(listDistributionsSchema),
  distributionController.getDistributions
);
router.get(
  '/verify/:receiptNo',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  distributionController.verifyReceiptCode
);
router.get(
  '/:id',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(getDistributionByIdSchema),
  distributionController.getDistributionById
);
router.get(
  '/:id/receipt',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(getDistributionByIdSchema),
  distributionController.getDistributionReceipt
);

// W4: Only Kebele Distributer executes counter distributions
router.post(
  '/',
  requireRoles('distributer'),
  validate(recordDistributionSchema),
  distributionController.recordDistribution
);

// W8 / BR-21: Kebele Distributer requests reversal; Kebele Officer approves/rejects
router.post(
  '/:id/request-reversal',
  requireRoles('distributer'),
  validate(requestReversalSchema),
  distributionController.requestReversal
);
router.post(
  '/:id/decide-reversal',
  requireRoles('kebele_officer'),
  validate(decideReversalSchema),
  distributionController.decideReversal
);

module.exports = router;

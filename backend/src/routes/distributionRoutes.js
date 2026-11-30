const express = require('express');
const router = express.Router();
const distributionController = require('../controllers/distributionController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { idParamSchema } = require('../validators/common');
const {
  listDistributionsSchema,
  getDistributionByIdSchema,
  recordDistributionSchema
} = require('../validators/distributionValidators');

router.use(authenticate);

router.get('/', validate(listDistributionsSchema), distributionController.getDistributions);
router.get('/verify/:receiptNo', distributionController.verifyReceiptByNumber);
router.get('/:id', validate(getDistributionByIdSchema), distributionController.getDistributionById);
router.get('/:id/receipt', validate({ params: idParamSchema }), distributionController.getDistributionReceipt);

// Only Kebele Officers and Admin can execute distributions
router.post(
  '/',
  requireRoles('admin', 'kebele_officer'),
  validate(recordDistributionSchema),
  distributionController.recordDistribution
);

module.exports = router;

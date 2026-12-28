const express = require('express');
const router = express.Router();
const quotaController = require('../controllers/quotaController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { upsertQuotaRuleSchema, getBeneficiaryQuotaSchema } = require('../validators/distributionValidators');

router.use(authenticate);

// List active quota rules
router.get('/', quotaController.getQuotaRules);

// Check quota balance for specific beneficiary
router.get('/beneficiary/:beneficiaryId', validate(getBeneficiaryQuotaSchema), quotaController.getBeneficiaryQuota);

// Zone Officer only can set quota rules (Section 4.2 & Permission Matrix)
router.post(
  '/',
  requireRoles('zone_officer'),
  validate(upsertQuotaRuleSchema),
  quotaController.upsertQuotaRule
);
router.delete(
  '/:id',
  requireRoles('zone_officer'),
  quotaController.deleteQuotaRule
);

module.exports = router;

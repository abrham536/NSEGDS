const express = require('express');
const router = express.Router();
const quotaController = require('../controllers/quotaController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { upsertQuotaRuleSchema, woredaOverrideSchema, getBeneficiaryQuotaSchema } = require('../validators/distributionValidators');

router.use(authenticate);

// List active quota rules
router.get('/', quotaController.getQuotaRules);

// Check quota balance for specific beneficiary
router.get('/beneficiary/:beneficiaryId', validate(getBeneficiaryQuotaSchema), quotaController.getBeneficiaryQuota);

// Zone Officer only can set quota rules, shortage mode, and Woreda overrides
router.post(
  '/',
  requireRoles('zone_officer'),
  validate(upsertQuotaRuleSchema),
  quotaController.upsertQuotaRule
);
router.put(
  '/:goodsId/woreda-override',
  requireRoles('zone_officer'),
  validate(woredaOverrideSchema),
  quotaController.upsertWoredaOverride
);
router.delete(
  '/:goodsId/woreda-override/:woredaId',
  requireRoles('zone_officer'),
  quotaController.removeWoredaOverride
);
router.delete(
  '/:id',
  requireRoles('zone_officer'),
  quotaController.deleteQuotaRule
);

module.exports = router;

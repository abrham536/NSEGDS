const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  inventoryReportSchema,
  distributionReportSchema,
  beneficiariesReportSchema,
  movementsReportSchema,
  allocationsReportSchema,
  reconciliationReportSchema,
  collectionStatusReportSchema
} = require('../validators/reportValidators');

router.use(authenticate);

// Operational staff only (Admin excluded per Section 4.1)
const operationalRoles = requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer');

router.get('/store-items', operationalRoles, validate(inventoryReportSchema), reportController.getStoreItemsReport);
router.get('/office-summary', requireRoles('zone_officer', 'woreda_officer'), validate(inventoryReportSchema), reportController.getOfficeSummaryReport);
router.get('/collection-status', requireRoles('kebele_officer'), validate(collectionStatusReportSchema), reportController.getCollectionStatusReport);
router.get('/inventory', operationalRoles, validate(inventoryReportSchema), reportController.getInventoryReport);
router.get('/distribution', operationalRoles, validate(distributionReportSchema), reportController.getDistributionReport);
router.get('/beneficiaries', operationalRoles, validate(beneficiariesReportSchema), reportController.getBeneficiariesReport);
router.get('/movements', operationalRoles, validate(movementsReportSchema), reportController.getStockMovementsReport);
router.get('/allocations', operationalRoles, validate(allocationsReportSchema), reportController.getAllocationsReport);
router.get('/reconciliation', operationalRoles, validate(reconciliationReportSchema), reportController.getReconciliationReport);
router.get(
  '/fingerprint-overrides',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer'),
  reportController.getFingerprintOverridesReport
);
router.get(
  '/got-summary',
  requireRoles('woreda_officer', 'kebele_officer', 'distributer'),
  reportController.getGotSummaryReport
);

module.exports = router;

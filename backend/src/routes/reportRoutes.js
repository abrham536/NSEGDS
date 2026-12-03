const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { authenticate, requireRoles } = require('../middleware/auth');

router.use(authenticate);

// Operational staff only (Admin excluded per Section 4.1)
const operationalRoles = requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer');

router.get('/inventory', operationalRoles, reportController.getInventoryReport);
router.get('/distribution', operationalRoles, reportController.getDistributionReport);
router.get('/beneficiaries', operationalRoles, reportController.getBeneficiariesReport);
router.get('/movements', operationalRoles, reportController.getStockMovementsReport);

module.exports = router;

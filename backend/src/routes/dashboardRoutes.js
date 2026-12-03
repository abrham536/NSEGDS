const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboardController');
const { authenticate, requireRoles } = require('../middleware/auth');

router.use(authenticate);

// Operational staff only (BR-22; Admin excluded per Section 4.1)
router.get(
  '/summary',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  dashboardController.getDashboardSummary
);

module.exports = router;

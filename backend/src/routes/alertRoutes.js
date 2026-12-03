const express = require('express');
const router = express.Router();
const alertController = require('../controllers/alertController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { idParamSchema } = require('../validators/common');

router.use(authenticate);

// Operational staff only (Admin excluded per Section 4.1)
router.get('/', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), alertController.getAlerts);
router.patch('/:id/dismiss', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate({ params: idParamSchema }), alertController.dismissAlert);

// Manual scan trigger (Zone Officer only)
router.post('/scan', requireRoles('zone_officer'), alertController.triggerAlertScan);

module.exports = router;

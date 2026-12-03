const express = require('express');
const router = express.Router();
const auditLogController = require('../controllers/auditLogController');
const { authenticate, requireRoles } = require('../middleware/auth');

router.use(authenticate);

// Viewable only by Admin (BR-17)
router.get('/', requireRoles('admin'), auditLogController.getAuditLogs);

module.exports = router;

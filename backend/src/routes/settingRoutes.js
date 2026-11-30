const express = require('express');
const router = express.Router();
const settingController = require('../controllers/settingController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { upsertSettingSchema } = require('../validators/settingValidators');

router.use(authenticate);

router.get('/', requireRoles('admin', 'SYSTEM_ADMIN', 'zone_officer', 'ZONE_EXPERT'), settingController.getSettings);
router.put('/:key', requireRoles('admin', 'SYSTEM_ADMIN'), validate(upsertSettingSchema), settingController.upsertSetting);

module.exports = router;

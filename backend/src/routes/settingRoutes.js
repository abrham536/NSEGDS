const express = require('express');
const router = express.Router();
const settingController = require('../controllers/settingController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { upsertSettingSchema } = require('../validators/settingValidators');

router.use(authenticate);

router.get('/', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), settingController.getSettings);
router.put('/:key', requireRoles('zone_officer'), validate(upsertSettingSchema), settingController.upsertSetting);

module.exports = router;

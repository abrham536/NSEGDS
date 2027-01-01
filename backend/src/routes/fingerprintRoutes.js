const express = require('express');
const router = express.Router();
const fingerprintController = require('../controllers/fingerprintController');
const { authenticate, requireRoles } = require('../middleware/auth');

router.use(authenticate);

router.post('/enroll', requireRoles('kebele_officer'), fingerprintController.enrollFingerprint);
router.post('/verify', requireRoles('distributer'), fingerprintController.verifyFingerprint);
router.post('/override', requireRoles('kebele_officer'), fingerprintController.overrideFingerprint);
router.get(
  '/status/:beneficiaryId',
  requireRoles('kebele_officer', 'distributer'),
  fingerprintController.getHouseholdFingerprintStatus
);

module.exports = router;

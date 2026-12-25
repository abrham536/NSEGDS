const express = require('express');
const router = express.Router();
const paymentGatewayController = require('../controllers/paymentGatewayController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  initiatePaymentSchema,
  confirmPaymentSchema,
  getPaymentStatusSchema
} = require('../validators/paymentGatewayValidators');

router.use(authenticate);

// Sample Electronic Payment Gateway endpoints (Sandbox mode)
router.get(
  '/providers',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  paymentGatewayController.listProviders
);

router.get(
  '/:reference',
  requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'),
  validate(getPaymentStatusSchema),
  paymentGatewayController.getPaymentStatus
);

router.post(
  '/initiate',
  requireRoles('distributer'),
  validate(initiatePaymentSchema),
  paymentGatewayController.initiatePayment
);

router.post(
  '/:reference/confirm',
  requireRoles('distributer'),
  validate(confirmPaymentSchema),
  paymentGatewayController.confirmPayment
);

module.exports = router;

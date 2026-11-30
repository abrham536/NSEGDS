const express = require('express');
const router = express.Router();
const transferController = require('../controllers/transferController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  listTransfersSchema,
  getTransferByIdSchema,
  dispatchTransferSchema,
  confirmReceiptSchema
} = require('../validators/requestTransferValidators');

router.use(authenticate);

router.get('/', validate(listTransfersSchema), transferController.getTransfers);
router.get('/:id', validate(getTransferByIdSchema), transferController.getTransferById);

// Store managers or Admin can dispatch transfers
router.post(
  '/dispatch',
  requireRoles('admin', 'store_manager'),
  validate(dispatchTransferSchema),
  transferController.dispatchTransfer
);

// Store managers or Admin confirm receipt
router.post(
  '/:id/receive',
  requireRoles('admin', 'store_manager'),
  validate(confirmReceiptSchema),
  transferController.confirmReceipt
);

module.exports = router;

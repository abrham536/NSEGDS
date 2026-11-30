const express = require('express');
const router = express.Router();
const stockRequestController = require('../controllers/stockRequestController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  listStockRequestsSchema,
  getStockRequestByIdSchema,
  createStockRequestSchema,
  decideStockRequestSchema,
  cancelStockRequestSchema
} = require('../validators/requestTransferValidators');

router.use(authenticate);

router.get('/', validate(listStockRequestsSchema), stockRequestController.getStockRequests);
router.get('/:id', validate(getStockRequestByIdSchema), stockRequestController.getStockRequestById);

// Submit request (Woreda officer, Kebele officer, admin)
router.post(
  '/',
  requireRoles('admin', 'woreda_officer', 'kebele_officer'),
  validate(createStockRequestSchema),
  stockRequestController.createStockRequest
);

// Approve or reject (Zone officer approves Woreda, Woreda officer approves Kebele, admin)
router.post(
  '/:id/decide',
  requireRoles('admin', 'zone_officer', 'woreda_officer'),
  validate(decideStockRequestSchema),
  stockRequestController.decideStockRequest
);

// Cancel pending request
router.post(
  '/:id/cancel',
  requireRoles('admin', 'woreda_officer', 'kebele_officer'),
  validate(cancelStockRequestSchema),
  stockRequestController.cancelStockRequest
);

module.exports = router;

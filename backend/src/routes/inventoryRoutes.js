const express = require('express');
const router = express.Router();
const inventoryController = require('../controllers/inventoryController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  listInventorySchema,
  expiringQuerySchema,
  movementsQuerySchema,
  receiveStockSchema,
  adjustStockSchema,
  writeOffStockSchema,
  recordStockCountSchema,
  setStockLevelSchema,
  listAdjustmentRequestsSchema,
  decideAdjustmentRequestSchema
} = require('../validators/inventoryValidators');

router.use(authenticate);

// Operational inventory read endpoints (Admin excluded per Section 4.1)
router.get('/', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate(listInventorySchema), inventoryController.getInventory);
router.get('/store-summary', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), inventoryController.getStoreSummary);
router.get('/expiring', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate(expiringQuerySchema), inventoryController.getExpiringBatches);
router.get('/movements', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate(movementsQuerySchema), inventoryController.getStockMovements);
router.get('/levels', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), inventoryController.getStockLevels);
router.get('/stock-counts', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), inventoryController.getStockCounts);

// Only Distributer handles physical stock (Section 4.5, 5 & BR-05, BR-07, BR-19)
router.post('/receive', requireRoles('distributer'), validate(receiveStockSchema), inventoryController.receiveSupplierStock);
router.post('/adjust', requireRoles('distributer'), validate(adjustStockSchema), inventoryController.adjustStock);
router.post('/write-off', requireRoles('distributer'), validate(writeOffStockSchema), inventoryController.writeOffStock);
router.post('/stock-counts', requireRoles('distributer'), validate(recordStockCountSchema), inventoryController.recordStockCount);

// Stock adjustment & write-off approval requests
router.get('/adjustment-requests', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate(listAdjustmentRequestsSchema), inventoryController.getAdjustmentRequests);
router.post('/adjustment-requests/:id/decide', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer'), validate(decideAdjustmentRequestSchema), inventoryController.decideAdjustmentRequest);

// Each office's Officer sets minimum stock levels for their own office (Section 5)
router.post('/levels', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer'), validate(setStockLevelSchema), inventoryController.setStockLevel);

module.exports = router;

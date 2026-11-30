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
  setStockLevelSchema
} = require('../validators/inventoryValidators');

router.use(authenticate);

// Public inventory reading (scoped to office)
router.get('/', validate(listInventorySchema), inventoryController.getInventory);
router.get('/expiring', validate(expiringQuerySchema), inventoryController.getExpiringBatches);
router.get('/movements', validate(movementsQuerySchema), inventoryController.getStockMovements);
router.get('/levels', inventoryController.getStockLevels);

// Store managers and admin can receive stock, adjust stock, or write off
router.post('/receive', requireRoles('admin', 'store_manager'), validate(receiveStockSchema), inventoryController.receiveSupplierStock);
router.post('/adjust', requireRoles('admin', 'store_manager'), validate(adjustStockSchema), inventoryController.adjustStock);
router.post('/write-off', requireRoles('admin', 'store_manager'), validate(writeOffStockSchema), inventoryController.writeOffStock);
router.post('/levels', requireRoles('admin', 'zone_officer'), validate(setStockLevelSchema), inventoryController.setStockLevel);

module.exports = router;

const express = require('express');
const router = express.Router();
const supplyOrderController = require('../controllers/supplyOrderController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  listSupplyOrdersSchema,
  getSupplyOrderByIdSchema,
  createSupplyOrderSchema,
  decideSupplyOrderSchema,
  cancelSupplyOrderSchema,
  dispatchSupplyOrderSchema,
  rejectCollectionSchema,
  receiveSupplyOrderSchema,
  acknowledgeShortageSchema
} = require('../validators/supplyOrderValidators');

router.use(authenticate);

// Operational staff only (Admin blocked per Section 4.1)
router.get('/', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate(listSupplyOrdersSchema), supplyOrderController.getSupplyOrders);
router.get('/allocation-plan', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), supplyOrderController.getAllocationPlan);
router.get('/:id', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), validate(getSupplyOrderByIdSchema), supplyOrderController.getSupplyOrderById);

// W2 Step 1: Child Officer submits order to parent office
router.post('/', requireRoles('woreda_officer', 'kebele_officer'), validate(createSupplyOrderSchema), supplyOrderController.createSupplyOrder);

// W2 Step 2: Parent Officer approves (full/partial) or rejects with reason
router.post('/:id/decide', requireRoles('zone_officer', 'woreda_officer'), validate(decideSupplyOrderSchema), supplyOrderController.decideSupplyOrder);

// Cancel pending order
router.post('/:id/cancel', requireRoles('woreda_officer', 'kebele_officer'), validate(cancelSupplyOrderSchema), supplyOrderController.cancelSupplyOrder);

// W2 Step 3: Parent Distributer previews FEFO batches and confirms dispatch
router.get('/:id/dispatch-preview', requireRoles('distributer'), validate(getSupplyOrderByIdSchema), supplyOrderController.previewDispatch);
router.post('/:id/dispatch', requireRoles('distributer'), validate(dispatchSupplyOrderSchema), supplyOrderController.dispatchSupplyOrder);
router.post('/:id/reject-collection', requireRoles('distributer'), validate(rejectCollectionSchema), supplyOrderController.rejectCollection);

// W2 Step 4: Child Distributer confirms receipt (or records shortage)
router.post('/:id/receive', requireRoles('distributer'), validate(receiveSupplyOrderSchema), supplyOrderController.confirmSupplyOrderReceipt);

// W2 Step 5: Approving Officer acknowledges shortage (accepted | under_investigation)
router.post('/:id/acknowledge-shortage', requireRoles('zone_officer', 'woreda_officer'), validate(acknowledgeShortageSchema), supplyOrderController.acknowledgeSupplyOrderShortage);

module.exports = router;

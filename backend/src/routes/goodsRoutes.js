const express = require('express');
const router = express.Router();
const goodsController = require('../controllers/goodsController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { getGoodByIdSchema, createGoodSchema, updateGoodSchema } = require('../validators/distributionValidators');

router.use(authenticate);

router.get('/', goodsController.getGoods);
router.get('/:id', validate(getGoodByIdSchema), goodsController.getGoodById);

// Zone Officer only catalog modifications (Section 4.2 & Permission Matrix)
router.post('/', requireRoles('zone_officer'), validate(createGoodSchema), goodsController.createGood);
router.put('/:id', requireRoles('zone_officer'), validate(updateGoodSchema), goodsController.updateGood);
router.delete('/:id', requireRoles('zone_officer'), validate(getGoodByIdSchema), goodsController.deleteGood);

module.exports = router;

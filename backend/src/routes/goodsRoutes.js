const express = require('express');
const router = express.Router();
const goodsController = require('../controllers/goodsController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { getGoodByIdSchema, createGoodSchema, updateGoodSchema } = require('../validators/distributionValidators');

router.use(authenticate);

router.get('/', goodsController.getGoods);
router.get('/:id', validate(getGoodByIdSchema), goodsController.getGoodById);

// Admin-only catalog modifications
router.post('/', requireRoles('admin'), validate(createGoodSchema), goodsController.createGood);
router.put('/:id', requireRoles('admin'), validate(updateGoodSchema), goodsController.updateGood);

module.exports = router;

const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticate, requireRoles } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  listUsersSchema,
  getUserByIdSchema,
  createUserSchema,
  updateUserSchema,
  resetPasswordSchema,
  updateUserStatusSchema
} = require('../validators/userValidators');

router.use(authenticate);

// Verified receiving office directory (Officers + Distributers of child offices) for parent Officers & Distributers
router.get('/receiving-directory', requireRoles('zone_officer', 'woreda_officer', 'kebele_officer', 'distributer'), userController.getReceivingDirectory);

// List and get user (Officers see own hierarchy; Admin sees Zone Officers)
router.get('/', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(listUsersSchema), userController.getUsers);
router.get('/:id', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(getUserByIdSchema), userController.getUserById);

// Hierarchical account provisioning & management (Who Creates Whom - Section 3)
router.post('/', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(createUserSchema), userController.createUser);
router.put('/:id', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(updateUserSchema), userController.updateUser);
router.post('/:id/reset-password', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(resetPasswordSchema), userController.resetPassword);
router.patch('/:id/status', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(updateUserStatusSchema), userController.updateUserStatus);
router.delete('/my-added', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), userController.deleteAllMyAddedUsers);
router.delete('/:id', requireRoles('admin', 'zone_officer', 'woreda_officer', 'kebele_officer'), validate(getUserByIdSchema), userController.deleteUser);

module.exports = router;

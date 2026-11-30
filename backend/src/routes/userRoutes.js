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

// List and get user
router.get('/', requireRoles('admin', 'SYSTEM_ADMIN', 'zone_officer', 'ZONE_EXPERT', 'woreda_officer', 'WOREDA_OFFICER'), validate(listUsersSchema), userController.getUsers);
router.get('/:id', validate(getUserByIdSchema), userController.getUserById);

// Admin & Delegated Woreda mutations
router.post('/', requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'), validate(createUserSchema), userController.createUser);
router.put('/:id', requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'), validate(updateUserSchema), userController.updateUser);
router.post('/:id/reset-password', requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'), validate(resetPasswordSchema), userController.resetPassword);
router.patch('/:id/status', requireRoles('admin', 'SYSTEM_ADMIN', 'woreda_officer', 'WOREDA_OFFICER'), validate(updateUserStatusSchema), userController.updateUserStatus);

module.exports = router;

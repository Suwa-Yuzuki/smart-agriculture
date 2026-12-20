const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const {
  requireAdminPortal,
  requirePermission,
} = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const userController = require('../controllers/userController')
const {
  usernameRule,
  passwordRule,
  confirmPasswordRule,
  oldPasswordRule,
  realNameRule,
  optionalRealNameRule,
  optionalPhoneRule,
  optionalEmailRule,
  roleIdsRule,
  statusRule,
  idParamRule,
  userListQueryRules,
} = require('../middleware/rules')

const router = express.Router()

router.use(authenticate)

router.put(
  '/me',
  requirePermission('profile:update'),
  optionalRealNameRule(),
  optionalPhoneRule(),
  optionalEmailRule(),
  validate,
  asyncHandler(userController.updateMe),
)

router.put(
  '/me/password',
  requirePermission('profile:password'),
  oldPasswordRule(),
  passwordRule('newPassword'),
  confirmPasswordRule('confirmPassword', 'newPassword'),
  validate,
  asyncHandler(userController.changePassword),
)

router.get(
  '/options',
  asyncHandler(userController.listUserOptions),
)

router.get(
  '/',
  requireAdminPortal,
  requirePermission('user:view'),
  userListQueryRules(),
  validate,
  asyncHandler(userController.listUsers),
)

router.post(
  '/',
  requireAdminPortal,
  requirePermission('user:create'),
  usernameRule(),
  passwordRule(),
  realNameRule(),
  optionalPhoneRule(),
  optionalEmailRule(),
  roleIdsRule(),
  validate,
  asyncHandler(userController.createUser),
)

router.get(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('user:view'),
  idParamRule(),
  validate,
  asyncHandler(userController.getUser),
)

router.put(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('user:update'),
  idParamRule(),
  optionalRealNameRule(),
  optionalPhoneRule(),
  optionalEmailRule(),
  validate,
  asyncHandler(userController.updateUser),
)

router.put(
  '/:id(\\d+)/roles',
  requireAdminPortal,
  requirePermission('user:assign-role'),
  idParamRule(),
  roleIdsRule(),
  validate,
  asyncHandler(userController.assignRoles),
)

router.patch(
  '/:id(\\d+)/status',
  requireAdminPortal,
  requirePermission('user:status'),
  idParamRule(),
  statusRule(),
  validate,
  asyncHandler(userController.updateUserStatus),
)

router.post(
  '/:id(\\d+)/reset-password',
  requireAdminPortal,
  requirePermission('user:reset-password'),
  idParamRule(),
  passwordRule('newPassword'),
  validate,
  asyncHandler(userController.resetPassword),
)

router.delete(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('user:delete'),
  idParamRule(),
  validate,
  asyncHandler(userController.deleteUser),
)

module.exports = router

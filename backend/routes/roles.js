const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const {
  requireAdminPortal,
  requirePermission,
} = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const roleController = require('../controllers/roleController')
const {
  roleNameRule,
  roleCodeRule,
  optionalRoleStatusRule,
  optionalRoleDescriptionRule,
  permissionRules,
  idParamRule,
  roleListQueryRules,
} = require('../middleware/rules')

const router = express.Router()

router.use(authenticate, requireAdminPortal)

router.get(
  '/',
  requirePermission('role:view'),
  roleListQueryRules(),
  validate,
  asyncHandler(roleController.listRoles),
)

router.post(
  '/',
  requirePermission('role:create'),
  roleNameRule(),
  roleCodeRule(),
  optionalRoleDescriptionRule(),
  optionalRoleStatusRule(),
  validate,
  asyncHandler(roleController.createRole),
)

router.get(
  '/:id(\\d+)',
  requirePermission('role:view'),
  idParamRule(),
  validate,
  asyncHandler(roleController.getRole),
)

router.put(
  '/:id(\\d+)',
  requirePermission('role:update'),
  idParamRule(),
  roleNameRule(false),
  roleCodeRule(false),
  optionalRoleDescriptionRule(),
  optionalRoleStatusRule(),
  validate,
  asyncHandler(roleController.updateRole),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('role:delete'),
  idParamRule(),
  validate,
  asyncHandler(roleController.deleteRole),
)

router.get(
  '/:id(\\d+)/permissions',
  requirePermission('role:view'),
  idParamRule(),
  validate,
  asyncHandler(roleController.getRolePermissions),
)

router.put(
  '/:id(\\d+)/permissions',
  requirePermission('role:assign-permission'),
  idParamRule(),
  ...permissionRules(),
  validate,
  asyncHandler(roleController.setRolePermissions),
)

module.exports = router

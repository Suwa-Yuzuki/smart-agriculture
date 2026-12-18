const express = require('express')
const authenticate = require('../middleware/auth')
const {
  requireAdminPortal,
  requirePermission,
} = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const permissionController = require('../controllers/permissionController')

const router = express.Router()

router.get(
  '/tree',
  authenticate,
  requireAdminPortal,
  requirePermission('permission:view'),
  asyncHandler(permissionController.getPermissionTree),
)

module.exports = router

const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const dashboardController = require('../controllers/dashboardController')

const router = express.Router()

router.use(authenticate)

router.get(
  '/user-overview',
  requirePermission('dashboard:view'),
  asyncHandler(dashboardController.getUserOverview),
)

router.get(
  '/admin-overview',
  requireAdminPortal,
  requirePermission('dashboard:view'),
  asyncHandler(dashboardController.getAdminOverview),
)

module.exports = router

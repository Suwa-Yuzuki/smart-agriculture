const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const warningController = require('../controllers/warningController')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('warning:view'),
  asyncHandler(warningController.listWarnings),
)

router.get(
  '/:id(\\d+)',
  requirePermission('warning:view'),
  asyncHandler(warningController.getWarning),
)

router.post(
  '/:id(\\d+)/handle',
  requirePermission('warning:handle'),
  asyncHandler(warningController.handleWarning),
)

router.post(
  '/:id(\\d+)/remind',
  requireAdminPortal,
  requirePermission('warning:remind'),
  asyncHandler(warningController.remindWarning),
)

module.exports = router

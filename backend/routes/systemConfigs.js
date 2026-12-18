const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const systemController = require('../controllers/systemController')
const { systemConfigUpdateRules } = require('../middleware/configRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requireAdminPortal,
  requirePermission('config:view'),
  asyncHandler(systemController.getSystemConfigs),
)

router.put(
  '/',
  requireAdminPortal,
  requirePermission('config:update'),
  ...systemConfigUpdateRules(),
  validate,
  asyncHandler(systemController.updateSystemConfigs),
)

module.exports = router

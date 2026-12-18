const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const environmentDataController = require('../controllers/environmentDataController')
const { idParamRule } = require('../middleware/rules')
const {
  environmentListQueryRules,
  environmentLatestQueryRules,
  environmentTrendQueryRules,
  environmentCleanupRules,
} = require('../middleware/environmentRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/latest',
  requirePermission('environment:view'),
  environmentLatestQueryRules(),
  validate,
  asyncHandler(environmentDataController.getLatestEnvironmentData),
)

router.get(
  '/trend',
  requirePermission('environment:view'),
  environmentTrendQueryRules(),
  validate,
  asyncHandler(environmentDataController.getEnvironmentTrend),
)

router.post(
  '/cleanup',
  requireAdminPortal,
  requirePermission('environment:delete'),
  environmentCleanupRules(),
  validate,
  asyncHandler(environmentDataController.cleanupEnvironmentData),
)

router.get(
  '/',
  requirePermission('environment:view'),
  environmentListQueryRules(),
  validate,
  asyncHandler(environmentDataController.listEnvironmentData),
)

router.get(
  '/:id(\\d+)',
  requirePermission('environment:view'),
  idParamRule(),
  validate,
  asyncHandler(environmentDataController.getEnvironmentData),
)

module.exports = router

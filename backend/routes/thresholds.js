const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const thresholdController = require('../controllers/thresholdController')
const { idParamRule } = require('../middleware/rules')
const {
  thresholdCreateRules,
  thresholdUpdateRules,
  thresholdStatusRules,
  thresholdListQueryRules,
  thresholdEffectiveQueryRules,
} = require('../middleware/thresholdRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/effective',
  requirePermission('environment:view'),
  thresholdEffectiveQueryRules(),
  validate,
  asyncHandler(thresholdController.getEffectiveThresholds),
)

router.get(
  '/',
  requireAdminPortal,
  requirePermission('threshold:view'),
  thresholdListQueryRules(),
  validate,
  asyncHandler(thresholdController.listThresholds),
)

router.post(
  '/',
  requireAdminPortal,
  requirePermission('threshold:create'),
  ...thresholdCreateRules(),
  validate,
  asyncHandler(thresholdController.createThreshold),
)

router.put(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('threshold:update'),
  idParamRule(),
  ...thresholdUpdateRules(),
  validate,
  asyncHandler(thresholdController.updateThreshold),
)

router.patch(
  '/:id(\\d+)/status',
  requireAdminPortal,
  requirePermission('threshold:status'),
  idParamRule(),
  ...thresholdStatusRules(),
  validate,
  asyncHandler(thresholdController.updateThresholdStatus),
)

router.delete(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('threshold:delete'),
  idParamRule(),
  validate,
  asyncHandler(thresholdController.deleteThreshold),
)

module.exports = router

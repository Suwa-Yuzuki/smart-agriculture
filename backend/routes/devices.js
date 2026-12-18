const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const deviceController = require('../controllers/deviceController')
const { idParamRule } = require('../middleware/rules')
const {
  deviceCreateRules,
  deviceUpdateRules,
  deviceStatusRules,
  deviceListQueryRules,
} = require('../middleware/deviceRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('device:view'),
  deviceListQueryRules(),
  validate,
  asyncHandler(deviceController.listDevices),
)

router.post(
  '/',
  requireAdminPortal,
  requirePermission('device:create'),
  ...deviceCreateRules(),
  validate,
  asyncHandler(deviceController.createDevice),
)

router.get(
  '/:id(\\d+)',
  requirePermission('device:view'),
  idParamRule(),
  validate,
  asyncHandler(deviceController.getDevice),
)

router.put(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('device:update'),
  idParamRule(),
  ...deviceUpdateRules(),
  validate,
  asyncHandler(deviceController.updateDevice),
)

router.patch(
  '/:id(\\d+)/status',
  requireAdminPortal,
  requirePermission('device:status'),
  idParamRule(),
  ...deviceStatusRules(),
  validate,
  asyncHandler(deviceController.updateDeviceStatus),
)

router.delete(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('device:delete'),
  idParamRule(),
  validate,
  asyncHandler(deviceController.deleteDevice),
)

module.exports = router

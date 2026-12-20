const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const cropController = require('../controllers/cropController')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('crop:view'),
  asyncHandler(cropController.listCrops),
)

router.post(
  '/',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.createCrop),
)

router.get(
  '/:id(\\d+)/operation-templates',
  requirePermission('crop:view'),
  asyncHandler(cropController.listCropOperationTemplates),
)

router.put(
  '/:id(\\d+)/conditions',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.updateCropConditions),
)

router.delete(
  '/:id(\\d+)/conditions',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.resetCropConditions),
)

router.get(
  '/:id(\\d+)',
  requirePermission('crop:view'),
  asyncHandler(cropController.getCrop),
)

router.put(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.updateCrop),
)

router.delete(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.deleteCrop),
)

module.exports = router

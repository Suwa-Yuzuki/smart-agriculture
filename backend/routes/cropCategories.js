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
  asyncHandler(cropController.listCropCategories),
)

router.post(
  '/',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.createCropCategory),
)

router.put(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.updateCropCategory),
)

router.delete(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('crop:manage'),
  asyncHandler(cropController.deleteCropCategory),
)

module.exports = router

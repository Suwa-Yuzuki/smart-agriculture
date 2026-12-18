const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const cropController = require('../controllers/cropController')
const { idParamRule } = require('../middleware/rules')
const {
  cropCreateRules,
  cropUpdateRules,
  cropListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('crop:view'),
  cropListQueryRules(),
  validate,
  asyncHandler(cropController.listCrops),
)

router.post(
  '/',
  requirePermission('crop:create'),
  ...cropCreateRules(),
  validate,
  asyncHandler(cropController.createCrop),
)

router.get(
  '/:id(\\d+)',
  requirePermission('crop:view'),
  idParamRule(),
  validate,
  asyncHandler(cropController.getCrop),
)

router.put(
  '/:id(\\d+)',
  requirePermission('crop:update'),
  idParamRule(),
  ...cropUpdateRules(),
  validate,
  asyncHandler(cropController.updateCrop),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('crop:delete'),
  idParamRule(),
  validate,
  asyncHandler(cropController.deleteCrop),
)

module.exports = router

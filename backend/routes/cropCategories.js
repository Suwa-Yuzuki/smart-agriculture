const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const cropCategoryController = require('../controllers/cropCategoryController')
const { idParamRule } = require('../middleware/rules')
const {
  cropCategoryCreateRules,
  cropCategoryUpdateRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('crop-category:view'),
  asyncHandler(cropCategoryController.listCropCategories),
)

router.post(
  '/',
  requirePermission('crop-category:create'),
  ...cropCategoryCreateRules(),
  validate,
  asyncHandler(cropCategoryController.createCropCategory),
)

router.put(
  '/:id(\\d+)',
  requirePermission('crop-category:update'),
  idParamRule(),
  ...cropCategoryUpdateRules(),
  validate,
  asyncHandler(cropCategoryController.updateCropCategory),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('crop-category:delete'),
  idParamRule(),
  validate,
  asyncHandler(cropCategoryController.deleteCropCategory),
)

module.exports = router

const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmRegionController = require('../controllers/farmRegionController')
const { idParamRule } = require('../middleware/rules')
const {
  regionListQueryRulesV2,
  regionUpdateRulesV2,
} = require('../middleware/farmRulesV2')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farm:view'),
  ...regionListQueryRulesV2(),
  validate,
  asyncHandler(farmRegionController.listRegions),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farm:view'),
  idParamRule(),
  validate,
  asyncHandler(farmRegionController.getRegion),
)

router.put(
  '/:id(\\d+)',
  requirePermission('region:manage'),
  idParamRule(),
  ...regionUpdateRulesV2(),
  validate,
  asyncHandler(farmRegionController.updateRegion),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('region:manage'),
  idParamRule(),
  validate,
  asyncHandler(farmRegionController.deleteRegion),
)

module.exports = router

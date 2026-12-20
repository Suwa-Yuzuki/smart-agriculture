const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmController = require('../controllers/farmController')
const farmRegionController = require('../controllers/farmRegionController')
const { idParamRule } = require('../middleware/rules')
const {
  farmListQueryRulesV2,
  farmCreateRulesV2,
  farmUpdateRulesV2,
  farmStatusRulesV2,
  regionCreateRulesV2,
} = require('../middleware/farmRulesV2')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farm:view'),
  ...farmListQueryRulesV2(),
  validate,
  asyncHandler(farmController.listFarms),
)

router.post(
  '/',
  requirePermission('farm:create'),
  ...farmCreateRulesV2(),
  validate,
  asyncHandler(farmController.createFarm),
)

router.post(
  '/:id(\\d+)/submit',
  requirePermission('farm:submit'),
  idParamRule(),
  validate,
  asyncHandler(farmController.submitFarm),
)

router.get(
  '/:id(\\d+)/available-area',
  requirePermission('farm:view'),
  idParamRule(),
  validate,
  asyncHandler(farmController.getAvailableArea),
)

// 新增区域入口：POST /farms/:id/regions（与区域列表/详情共用 regionService）
router.post(
  '/:id(\\d+)/regions',
  requirePermission('region:manage'),
  idParamRule(),
  ...regionCreateRulesV2(),
  validate,
  asyncHandler(farmRegionController.createRegion),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farm:view'),
  idParamRule(),
  validate,
  asyncHandler(farmController.getFarm),
)

router.put(
  '/:id(\\d+)',
  requirePermission('farm:update'),
  idParamRule(),
  ...farmUpdateRulesV2(),
  validate,
  asyncHandler(farmController.updateFarm),
)

router.patch(
  '/:id(\\d+)/status',
  requirePermission('farm:update'),
  idParamRule(),
  ...farmStatusRulesV2(),
  validate,
  asyncHandler(farmController.updateFarmStatus),
)

module.exports = router

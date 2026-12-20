const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const climateController = require('../controllers/climateController')

const router = express.Router()

router.use(authenticate)

// 普通用户默认只拥有 climate:view，但允许创建/维护本人自定义场景；
// 归属与内置场景保护由 climateService 强制校验，管理员可维护全部自定义场景。
const climateWritePermission = requirePermission(['climate:view', 'climate:manage'])

router.get(
  '/',
  requirePermission('climate:view'),
  asyncHandler(climateController.listClimateLocations),
)

router.post(
  '/',
  climateWritePermission,
  asyncHandler(climateController.createClimateLocation),
)

router.get(
  '/:id(\\d+)',
  requirePermission('climate:view'),
  asyncHandler(climateController.getClimateLocation),
)

router.put(
  '/:id(\\d+)',
  climateWritePermission,
  asyncHandler(climateController.updateClimateLocation),
)

router.patch(
  '/:id(\\d+)/status',
  climateWritePermission,
  asyncHandler(climateController.updateClimateLocationStatus),
)

router.delete(
  '/:id(\\d+)',
  climateWritePermission,
  asyncHandler(climateController.deleteClimateLocation),
)

module.exports = router

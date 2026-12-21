const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmConfigController = require('../controllers/farmConfigController')
const { idParamRule } = require('../middleware/rules')
const {
  configVersionListQueryRulesV2,
  configVersionCreateRulesV2,
  configVersionSubmitRulesV2,
  configVersionMetricsResetRulesV2,
  detectorCreateRulesV2,
  detectorUpdateRulesV2,
  detectorIdParamRule,
} = require('../middleware/farmRulesV2')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farm:view'),
  ...configVersionListQueryRulesV2(),
  validate,
  asyncHandler(farmConfigController.listVersions),
)

router.post(
  '/',
  requirePermission('farm-config:submit'),
  ...configVersionCreateRulesV2(),
  validate,
  asyncHandler(farmConfigController.createVersion),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farm:view'),
  idParamRule(),
  validate,
  asyncHandler(farmConfigController.getVersionDetail),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('farm-config:submit'),
  idParamRule(),
  validate,
  asyncHandler(farmConfigController.deleteVersion),
)

router.put(
  '/:id(\\d+)/metrics',
  requirePermission('farm-config:submit'),
  idParamRule(),
  validate,
  asyncHandler(farmConfigController.saveMetrics),
)

router.post(
  '/:id(\\d+)/metrics/reset',
  requirePermission('farm-config:submit'),
  idParamRule(),
  ...configVersionMetricsResetRulesV2(),
  validate,
  asyncHandler(farmConfigController.resetMetrics),
)

router.post(
  '/:id(\\d+)/detectors',
  requirePermission('farm-config:submit'),
  idParamRule(),
  ...detectorCreateRulesV2(),
  validate,
  asyncHandler(farmConfigController.addDetector),
)

router.put(
  '/:id(\\d+)/detectors/:detectorId(\\d+)',
  requirePermission('farm-config:submit'),
  idParamRule(),
  detectorIdParamRule(),
  ...detectorUpdateRulesV2(),
  validate,
  asyncHandler(farmConfigController.updateDetector),
)

// 兼容 /detectors（请求体/查询串携带 id 或 detectorId）的维护方式。
router.put(
  '/:id(\\d+)/detectors',
  requirePermission('farm-config:submit'),
  idParamRule(),
  ...detectorUpdateRulesV2(),
  validate,
  asyncHandler(farmConfigController.updateDetector),
)

router.delete(
  '/:id(\\d+)/detectors',
  requirePermission('farm-config:submit'),
  idParamRule(),
  validate,
  asyncHandler(farmConfigController.deleteDetector),
)

router.delete(
  '/:id(\\d+)/detectors/:detectorId(\\d+)',
  requirePermission('farm-config:submit'),
  idParamRule(),
  detectorIdParamRule(),
  validate,
  asyncHandler(farmConfigController.deleteDetector),
)

router.post(
  '/:id(\\d+)/submit',
  requirePermission('farm-config:submit'),
  idParamRule(),
  ...configVersionSubmitRulesV2(),
  validate,
  asyncHandler(farmConfigController.submitVersion),
)

module.exports = router

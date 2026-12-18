const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const statisticsController = require('../controllers/statisticsController')
const {
  environmentTrendQueryRules,
  warningStatisticsQueryRules,
  plantingAreaQueryRules,
  yieldQueryRules,
} = require('../middleware/statisticsRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/environment-trend',
  requirePermission('statistics:view'),
  environmentTrendQueryRules(),
  validate,
  asyncHandler(statisticsController.getEnvironmentTrend),
)

router.get(
  '/warnings',
  requirePermission('statistics:view'),
  warningStatisticsQueryRules(),
  validate,
  asyncHandler(statisticsController.getWarningStatistics),
)

router.get(
  '/planting-area',
  requirePermission('statistics:view'),
  plantingAreaQueryRules(),
  validate,
  asyncHandler(statisticsController.getPlantingAreaStatistics),
)

router.get(
  '/yield',
  requirePermission('statistics:view'),
  yieldQueryRules(),
  validate,
  asyncHandler(statisticsController.getYieldStatistics),
)

module.exports = router

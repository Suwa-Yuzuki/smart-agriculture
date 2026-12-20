const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const environmentObservationController = require('../controllers/environmentObservationController')

const router = express.Router()

router.use(authenticate)
router.use(requirePermission('simulation:view'))

// 固定子路径必须注册在 /:id 之前。
router.get(
  '/latest',
  asyncHandler(environmentObservationController.getLatestEnvironmentObservations),
)
router.get(
  '/trend',
  asyncHandler(environmentObservationController.getEnvironmentObservationTrend),
)
router.get('/', asyncHandler(environmentObservationController.listEnvironmentObservations))
router.get('/:id', asyncHandler(environmentObservationController.getEnvironmentObservationById))

module.exports = router

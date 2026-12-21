const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const simulationRunController = require('../controllers/simulationRunController')
const simulationPlanController = require('../controllers/simulationPlanController')

// /api/simulation-runs 路由
const router = express.Router()
router.use(authenticate)

router.get(
  '/',
  requirePermission('simulation:view'),
  asyncHandler(simulationRunController.listRuns),
)

router.get(
  '/:id(\\d+)',
  requirePermission('simulation:view'),
  asyncHandler(simulationRunController.getRun),
)

router.post(
  '/:id(\\d+)/advance',
  requirePermission('simulation:advance'),
  asyncHandler(simulationRunController.advanceRun),
)

router.post(
  '/:id(\\d+)/pause',
  requirePermission('simulation:advance'),
  asyncHandler(simulationRunController.pauseRun),
)

router.post(
  '/:id(\\d+)/resume',
  requirePermission('simulation:advance'),
  asyncHandler(simulationRunController.resumeRun),
)

router.patch(
  '/:id(\\d+)/duration',
  requirePermission('simulation:advance'),
  asyncHandler(simulationRunController.updateDuration),
)

router.post(
  '/:id(\\d+)/reset',
  requirePermission('simulation:advance'),
  asyncHandler(simulationRunController.resetRun),
)

router.patch(
  '/:id(\\d+)/mode',
  requirePermission('simulation:advance'),
  asyncHandler(simulationRunController.switchMode),
)

router.post(
  '/:id(\\d+)/finish',
  requirePermission('simulation:finish'),
  asyncHandler(simulationRunController.finishRun),
)

router.post(
  '/:id(\\d+)/replay',
  requirePermission('simulation:replay'),
  asyncHandler(simulationRunController.replayRun),
)

// /api/farms/:id/simulation-runs 路由（由主路由挂载到 /farms 下）
const farmRouter = express.Router()
farmRouter.use(authenticate)
farmRouter.get(
  '/:id(\\d+)/simulation-readiness',
  requirePermission('simulation:view'),
  asyncHandler(simulationPlanController.getReadiness),
)
farmRouter.post(
  '/:id(\\d+)/simulation-approval',
  requirePermission('simulation:start'),
  asyncHandler(simulationPlanController.submitSimulationApproval),
)
farmRouter.post(
  '/:id(\\d+)/simulation-runs',
  requirePermission('simulation:start'),
  asyncHandler(simulationRunController.startRun),
)

module.exports = router
module.exports.farmRouter = farmRouter

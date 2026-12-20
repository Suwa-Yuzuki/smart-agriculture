const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const simulationReportController = require('../controllers/simulationReportController')

const router = express.Router()

router.use(authenticate)

// 固定子路径必须在 /:id 之前注册。
router.get(
  '/unsubmitted',
  requirePermission('report:view'),
  asyncHandler(simulationReportController.listUnsubmittedReports),
)

router.get(
  '/',
  requirePermission('report:view'),
  asyncHandler(simulationReportController.listReports),
)

router.put(
  '/:id(\\d+)',
  requirePermission('report:edit'),
  asyncHandler(simulationReportController.updateReportSummary),
)

router.post(
  '/:id(\\d+)/submit',
  requirePermission('report:submit'),
  asyncHandler(simulationReportController.submitReport),
)

router.post(
  '/:id(\\d+)/review',
  requireAdminPortal,
  requirePermission('report:review'),
  asyncHandler(simulationReportController.reviewReport),
)

router.post(
  '/:id(\\d+)/remind',
  requireAdminPortal,
  requirePermission('report:remind'),
  asyncHandler(simulationReportController.remindReport),
)

router.delete(
  '/:id(\\d+)',
  requireAdminPortal,
  requirePermission('report:destroy'),
  asyncHandler(simulationReportController.destroyReport),
)

router.get(
  '/:id(\\d+)',
  requirePermission('report:view'),
  asyncHandler(simulationReportController.getReport),
)

module.exports = router

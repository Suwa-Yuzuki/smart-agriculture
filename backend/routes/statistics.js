const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const statisticsController = require('../controllers/statisticsController')

const router = express.Router()

router.use(authenticate)
router.use(requirePermission('statistics:view'))

router.get('/overview', asyncHandler(statisticsController.getOverview))
router.get('/trend', asyncHandler(statisticsController.getTrend))
router.get('/breakdown', asyncHandler(statisticsController.getBreakdown))

module.exports = router

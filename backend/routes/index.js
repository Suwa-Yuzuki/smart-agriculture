const express = require('express')

const authRoutes = require('./auth')
const systemRoutes = require('./system')
const userRoutes = require('./users')
const roleRoutes = require('./roles')
const permissionRoutes = require('./permissions')

const cropCategoryRoutes = require('./cropCategories')
const cropRoutes = require('./crops')
const climateLocationRoutes = require('./climateLocations')

const farmRoutes = require('./farms')
const farmRegionRoutes = require('./farmRegions')
const farmConfigRoutes = require('./farmConfigs')
const approvalRoutes = require('./approvals')

const plantingBatchRoutes = require('./plantingBatches')
const farmingRecordRoutes = require('./farmingRecords')
const harvestRecordRoutes = require('./harvestRecords')

const simulationRunRoutes = require('./simulationRuns')
const simulationReportsRoutes = require('./simulationReports')
const warningRoutes = require('./warnings')

const environmentObservationRoutes = require('./environmentObservations')
const statisticsRoutes = require('./statistics')
const dashboardRoutes = require('./dashboard')
const notificationRoutes = require('./notifications')
const systemConfigRoutes = require('./systemConfigs')
const operationLogRoutes = require('./operationLogs')

const router = express.Router()

router.use('/auth', authRoutes)
router.use('/system', systemRoutes)
router.use('/users', userRoutes)
router.use('/roles', roleRoutes)
router.use('/permissions', permissionRoutes)

router.use('/crop-categories', cropCategoryRoutes)
router.use('/crops', cropRoutes)
router.use('/climate-locations', climateLocationRoutes)

router.use('/farms', simulationRunRoutes.farmRouter)
router.use('/farms', farmRoutes)
router.use('/farm-regions', farmRegionRoutes)
router.use('/farm-config-versions', farmConfigRoutes)
router.use('/approvals', approvalRoutes)

router.use('/planting-batches', plantingBatchRoutes)
router.use('/farming-records', farmingRecordRoutes)
router.use('/harvest-records', harvestRecordRoutes)

router.use('/simulation-runs', simulationRunRoutes)
router.use('/simulation-reports', simulationReportsRoutes)
router.use('/warnings', warningRoutes)

router.use('/environment-observations', environmentObservationRoutes)
router.use('/statistics', statisticsRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/notifications', notificationRoutes)
router.use('/system-configs', systemConfigRoutes)
router.use('/operation-logs', operationLogRoutes)

module.exports = router

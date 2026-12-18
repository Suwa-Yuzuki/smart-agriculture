const express = require('express')

const authRoutes = require('./auth')
const systemRoutes = require('./system')
const userRoutes = require('./users')
const roleRoutes = require('./roles')
const permissionRoutes = require('./permissions')
const farmRoutes = require('./farms')
const farmAreaRoutes = require('./farmAreas')
const cropCategoryRoutes = require('./cropCategories')
const cropRoutes = require('./crops')
const plantingPlanRoutes = require('./plantingPlans')
const plantingBatchRoutes = require('./plantingBatches')

const router = express.Router()

router.use('/auth', authRoutes)
router.use('/system', systemRoutes)
router.use('/users', userRoutes)
router.use('/roles', roleRoutes)
router.use('/permissions', permissionRoutes)
router.use('/farms', farmRoutes)
router.use('/farm-areas', farmAreaRoutes)
router.use('/crop-categories', cropCategoryRoutes)
router.use('/crops', cropRoutes)
router.use('/planting-plans', plantingPlanRoutes)
router.use('/planting-batches', plantingBatchRoutes)

module.exports = router

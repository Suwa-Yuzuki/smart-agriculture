const express = require('express')

const authRoutes = require('./auth')
const systemRoutes = require('./system')
const userRoutes = require('./users')
const roleRoutes = require('./roles')
const permissionRoutes = require('./permissions')

const router = express.Router()

router.use('/auth', authRoutes)
router.use('/system', systemRoutes)
router.use('/users', userRoutes)
router.use('/roles', roleRoutes)
router.use('/permissions', permissionRoutes)

module.exports = router

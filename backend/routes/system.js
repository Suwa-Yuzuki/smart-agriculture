const express = require('express')
const asyncHandler = require('../utils/asyncHandler')
const systemController = require('../controllers/systemController')

const router = express.Router()

router.get('/public-config', asyncHandler(systemController.getPublicConfig))

module.exports = router

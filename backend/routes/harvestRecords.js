const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const harvestRecordController = require('../controllers/harvestRecordController')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('harvest:view'),
  asyncHandler(harvestRecordController.listRecords),
)

router.post(
  '/',
  requirePermission('harvest:manage'),
  asyncHandler(harvestRecordController.createRecord),
)

router.get(
  '/:id(\\d+)',
  requirePermission('harvest:view'),
  asyncHandler(harvestRecordController.getRecord),
)

router.put(
  '/:id(\\d+)',
  requirePermission('harvest:manage'),
  asyncHandler(harvestRecordController.updateRecord),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('harvest:manage'),
  asyncHandler(harvestRecordController.deleteRecord),
)

module.exports = router

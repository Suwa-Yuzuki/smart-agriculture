const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmingRecordController = require('../controllers/farmingRecordController')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farming:view'),
  asyncHandler(farmingRecordController.listRecords),
)

router.post(
  '/',
  requirePermission('farming:manage'),
  asyncHandler(farmingRecordController.createRecord),
)

// 固定子路径需在 /:id 之前注册
router.get(
  '/template-suggestions',
  requirePermission('farming:view'),
  asyncHandler(farmingRecordController.templateSuggestions),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farming:view'),
  asyncHandler(farmingRecordController.getRecord),
)

router.put(
  '/:id(\\d+)',
  requirePermission('farming:manage'),
  asyncHandler(farmingRecordController.updateRecord),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('farming:manage'),
  asyncHandler(farmingRecordController.deleteRecord),
)

module.exports = router

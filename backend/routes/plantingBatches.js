const express = require('express')
const authenticate = require('../middleware/auth')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const plantingBatchController = require('../controllers/plantingBatchController')
const farmingRecordController = require('../controllers/farmingRecordController')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('batch:view'),
  asyncHandler(plantingBatchController.listBatches),
)

router.post(
  '/',
  requirePermission('batch:manage'),
  asyncHandler(plantingBatchController.createBatch),
)

router.get(
  '/:id(\\d+)/trace',
  requirePermission('batch:view'),
  asyncHandler(plantingBatchController.traceBatch),
)

// P1：按文档B模板为批次幂等生成 planned 农事记录
router.post(
  '/:id(\\d+)/plan-records',
  requirePermission('farming:manage'),
  asyncHandler(farmingRecordController.generatePlanRecords),
)

router.get(
  '/:id(\\d+)',
  requirePermission('batch:view'),
  asyncHandler(plantingBatchController.getBatch),
)

router.put(
  '/:id(\\d+)',
  requirePermission('batch:manage'),
  asyncHandler(plantingBatchController.updateBatch),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('batch:manage'),
  asyncHandler(plantingBatchController.deleteBatch),
)

module.exports = router

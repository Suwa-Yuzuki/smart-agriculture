const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const plantingBatchController = require('../controllers/plantingBatchController')
const { idParamRule } = require('../middleware/rules')
const {
  plantingBatchCreateRules,
  plantingBatchUpdateRules,
  plantingBatchListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('planting-batch:view'),
  plantingBatchListQueryRules(),
  validate,
  asyncHandler(plantingBatchController.listBatches),
)

router.post(
  '/',
  requirePermission('planting-batch:create'),
  ...plantingBatchCreateRules(),
  validate,
  asyncHandler(plantingBatchController.createBatch),
)

router.get(
  '/:id(\\d+)/trace',
  requirePermission('planting-batch:view'),
  idParamRule(),
  validate,
  asyncHandler(plantingBatchController.traceBatch),
)

router.get(
  '/:id(\\d+)',
  requirePermission('planting-batch:view'),
  idParamRule(),
  validate,
  asyncHandler(plantingBatchController.getBatch),
)

router.put(
  '/:id(\\d+)',
  requirePermission('planting-batch:update'),
  idParamRule(),
  ...plantingBatchUpdateRules(),
  validate,
  asyncHandler(plantingBatchController.updateBatch),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('planting-batch:delete'),
  idParamRule(),
  validate,
  asyncHandler(plantingBatchController.deleteBatch),
)

module.exports = router

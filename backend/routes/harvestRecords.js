const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const harvestRecordController = require('../controllers/harvestRecordController')
const { idParamRule } = require('../middleware/rules')
const {
  harvestRecordCreateRules,
  harvestRecordUpdateRules,
  harvestRecordListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('harvest-record:view'),
  harvestRecordListQueryRules(),
  validate,
  asyncHandler(harvestRecordController.listRecords),
)

router.post(
  '/',
  requirePermission('harvest-record:create'),
  ...harvestRecordCreateRules(),
  validate,
  asyncHandler(harvestRecordController.createRecord),
)

router.get(
  '/:id(\\d+)',
  requirePermission('harvest-record:view'),
  idParamRule(),
  validate,
  asyncHandler(harvestRecordController.getRecord),
)

router.put(
  '/:id(\\d+)',
  requirePermission('harvest-record:update'),
  idParamRule(),
  ...harvestRecordUpdateRules(),
  validate,
  asyncHandler(harvestRecordController.updateRecord),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('harvest-record:delete'),
  idParamRule(),
  validate,
  asyncHandler(harvestRecordController.deleteRecord),
)

module.exports = router

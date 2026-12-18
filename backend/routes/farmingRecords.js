const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmingRecordController = require('../controllers/farmingRecordController')
const { idParamRule } = require('../middleware/rules')
const {
  farmingRecordCreateRules,
  farmingRecordUpdateRules,
  farmingRecordListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farming-record:view'),
  farmingRecordListQueryRules(),
  validate,
  asyncHandler(farmingRecordController.listRecords),
)

router.post(
  '/',
  requirePermission('farming-record:create'),
  ...farmingRecordCreateRules(),
  validate,
  asyncHandler(farmingRecordController.createRecord),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farming-record:view'),
  idParamRule(),
  validate,
  asyncHandler(farmingRecordController.getRecord),
)

router.put(
  '/:id(\\d+)',
  requirePermission('farming-record:update'),
  idParamRule(),
  ...farmingRecordUpdateRules(),
  validate,
  asyncHandler(farmingRecordController.updateRecord),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('farming-record:delete'),
  idParamRule(),
  validate,
  asyncHandler(farmingRecordController.deleteRecord),
)

module.exports = router

const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const operationLogController = require('../controllers/operationLogController')
const { operationLogListQueryRules } = require('../middleware/operationLogRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requireAdminPortal,
  requirePermission('log:view'),
  operationLogListQueryRules(),
  validate,
  asyncHandler(operationLogController.listOperationLogs),
)

module.exports = router

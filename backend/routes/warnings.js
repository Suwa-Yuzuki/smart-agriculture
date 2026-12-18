const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const warningController = require('../controllers/warningController')
const { idParamRule } = require('../middleware/rules')
const {
  warningListQueryRules,
  warningHandleRules,
} = require('../middleware/warningRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('warning:view'),
  warningListQueryRules(),
  validate,
  asyncHandler(warningController.listWarnings),
)

router.get(
  '/:id(\\d+)',
  requirePermission('warning:view'),
  idParamRule(),
  validate,
  asyncHandler(warningController.getWarning),
)

router.post(
  '/:id(\\d+)/handle',
  requirePermission('warning:handle'),
  idParamRule(),
  ...warningHandleRules(),
  validate,
  asyncHandler(warningController.handleWarning),
)

module.exports = router

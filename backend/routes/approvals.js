const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission, requireAdminPortal } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const approvalController = require('../controllers/approvalController')
const { idParamRule } = require('../middleware/rules')
const {
  approvalListQueryRulesV2,
  approvalReviewRulesV2,
} = require('../middleware/farmRulesV2')

const router = express.Router()

router.use(authenticate)
router.use(requireAdminPortal)

router.get(
  '/',
  requirePermission('approval:view'),
  ...approvalListQueryRulesV2(),
  validate,
  asyncHandler(approvalController.listApprovals),
)

router.get(
  '/:id(\\d+)',
  requirePermission('approval:view'),
  idParamRule(),
  validate,
  asyncHandler(approvalController.getApprovalDetail),
)

router.post(
  '/:id(\\d+)/review',
  requirePermission('approval:review'),
  idParamRule(),
  ...approvalReviewRulesV2(),
  validate,
  asyncHandler(approvalController.reviewApproval),
)

module.exports = router

const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const plantingPlanController = require('../controllers/plantingPlanController')
const { idParamRule } = require('../middleware/rules')
const {
  plantingPlanCreateRules,
  plantingPlanUpdateRules,
  plantingPlanListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('planting-plan:view'),
  plantingPlanListQueryRules(),
  validate,
  asyncHandler(plantingPlanController.listPlans),
)

router.post(
  '/',
  requirePermission('planting-plan:create'),
  ...plantingPlanCreateRules(),
  validate,
  asyncHandler(plantingPlanController.createPlan),
)

router.get(
  '/:id(\\d+)',
  requirePermission('planting-plan:view'),
  idParamRule(),
  validate,
  asyncHandler(plantingPlanController.getPlan),
)

router.put(
  '/:id(\\d+)',
  requirePermission('planting-plan:update'),
  idParamRule(),
  ...plantingPlanUpdateRules(),
  validate,
  asyncHandler(plantingPlanController.updatePlan),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('planting-plan:delete'),
  idParamRule(),
  validate,
  asyncHandler(plantingPlanController.deletePlan),
)

module.exports = router

const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmAreaController = require('../controllers/farmAreaController')
const { idParamRule } = require('../middleware/rules')
const {
  farmAreaCreateRules,
  farmAreaUpdateRules,
  farmAreaListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farm-area:view'),
  farmAreaListQueryRules(),
  validate,
  asyncHandler(farmAreaController.listFarmAreas),
)

router.post(
  '/',
  requirePermission('farm-area:create'),
  ...farmAreaCreateRules(),
  validate,
  asyncHandler(farmAreaController.createFarmArea),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farm-area:view'),
  idParamRule(),
  validate,
  asyncHandler(farmAreaController.getFarmArea),
)

router.put(
  '/:id(\\d+)',
  requirePermission('farm-area:update'),
  idParamRule(),
  ...farmAreaUpdateRules(),
  validate,
  asyncHandler(farmAreaController.updateFarmArea),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('farm-area:delete'),
  idParamRule(),
  validate,
  asyncHandler(farmAreaController.deleteFarmArea),
)

module.exports = router

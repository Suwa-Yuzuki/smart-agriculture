const express = require('express')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const { requirePermission } = require('../middleware/permission')
const asyncHandler = require('../utils/asyncHandler')
const farmController = require('../controllers/farmController')
const { idParamRule } = require('../middleware/rules')
const {
  farmCreateRules,
  farmUpdateRules,
  farmListQueryRules,
} = require('../middleware/businessRules')

const router = express.Router()

router.use(authenticate)

router.get(
  '/',
  requirePermission('farm:view'),
  farmListQueryRules(),
  validate,
  asyncHandler(farmController.listFarms),
)

router.post(
  '/',
  requirePermission('farm:create'),
  ...farmCreateRules(),
  validate,
  asyncHandler(farmController.createFarm),
)

router.get(
  '/:id(\\d+)',
  requirePermission('farm:view'),
  idParamRule(),
  validate,
  asyncHandler(farmController.getFarm),
)

router.put(
  '/:id(\\d+)',
  requirePermission('farm:update'),
  idParamRule(),
  ...farmUpdateRules(),
  validate,
  asyncHandler(farmController.updateFarm),
)

router.delete(
  '/:id(\\d+)',
  requirePermission('farm:delete'),
  idParamRule(),
  validate,
  asyncHandler(farmController.deleteFarm),
)

module.exports = router

const plantingPlanService = require('../services/plantingPlanService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listPlans(req, res) {
  const data = await plantingPlanService.listPlans(req.query)
  sendSuccess(res, data)
}

async function getPlan(req, res) {
  const plan = await plantingPlanService.getPlan(req.params.id)
  sendSuccess(res, { plan })
}

async function createPlan(req, res) {
  const plan = await plantingPlanService.createPlan(req.body, req.user.user.id)
  await operationLogService.logRequest(req, {
    module: '种植管理',
    action: '新增种植计划',
    targetType: 'planting_plan',
    targetId: plan.id,
    detail: `新增种植计划 ${plan.name}`,
    result: 'success',
  })
  sendSuccess(res, { plan })
}

async function updatePlan(req, res) {
  const plan = await plantingPlanService.updatePlan(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '种植管理',
    action: '编辑种植计划',
    targetType: 'planting_plan',
    targetId: plan.id,
    detail: `编辑种植计划 ${plan.name}`,
    result: 'success',
  })
  sendSuccess(res, { plan })
}

async function deletePlan(req, res) {
  const deleted = await plantingPlanService.deletePlan(req.params.id)
  await operationLogService.logRequest(req, {
    module: '种植管理',
    action: '删除种植计划',
    targetType: 'planting_plan',
    targetId: deleted.id,
    detail: `删除种植计划 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listPlans,
  getPlan,
  createPlan,
  updatePlan,
  deletePlan,
}

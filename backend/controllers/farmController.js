const farmService = require('../services/farmService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listFarms(req, res) {
  const data = await farmService.listFarms(req.user, req.query)
  sendSuccess(res, data)
}

async function createFarm(req, res) {
  const farm = await farmService.createFarm(req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '创建农场申请',
    targetType: 'farm',
    targetId: farm.id,
    detail: `创建农场申请「${farm.name}」，负责人ID：${farm.ownerUserId}`,
    result: 'success',
  })
  sendSuccess(res, farm)
}

async function getFarm(req, res) {
  const farm = await farmService.getFarmDetail(req.params.id, req.user)
  sendSuccess(res, farm)
}

async function updateFarm(req, res) {
  const farm = await farmService.updateFarm(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '修改农场',
    targetType: 'farm',
    targetId: farm.id,
    detail: `修改农场「${farm.name}」，最新版本状态：${farm.latestVersionStatus || '无'}`,
    result: 'success',
  })
  sendSuccess(res, farm)
}

async function updateFarmStatus(req, res) {
  const farm = await farmService.updateFarmStatus(req.params.id, req.body.status, req.user)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: farm.status === 'active' ? '启用农场' : '停用农场',
    targetType: 'farm',
    targetId: farm.id,
    detail: `${farm.status === 'active' ? '启用' : '停用'}农场「${farm.name}」`,
    result: 'success',
  })
  sendSuccess(res, farm)
}

async function submitFarm(req, res) {
  const farm = await farmService.submitFarm(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '提交农场申请',
    targetType: 'farm',
    targetId: farm.id,
    detail: `提交农场「${farm.name}」申请，审批ID：${farm.approvalId}`,
    result: 'success',
  })
  sendSuccess(res, farm)
}

async function getAvailableArea(req, res) {
  const data = await farmService.getAvailableArea(req.params.id, req.user)
  sendSuccess(res, data)
}

module.exports = {
  listFarms,
  createFarm,
  getFarm,
  updateFarm,
  updateFarmStatus,
  submitFarm,
  getAvailableArea,
}

const farmService = require('../services/farmService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listFarms(req, res) {
  const data = await farmService.listFarms(req.query)
  sendSuccess(res, data)
}

async function getFarm(req, res) {
  const data = await farmService.getFarmDetail(req.params.id)
  sendSuccess(res, data)
}

async function createFarm(req, res) {
  const farm = await farmService.createFarm(req.body)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '新增农场',
    targetType: 'farm',
    targetId: farm.id,
    detail: `新增农场 ${farm.name}`,
    result: 'success',
  })
  sendSuccess(res, { farm })
}

async function updateFarm(req, res) {
  const farm = await farmService.updateFarm(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '编辑农场',
    targetType: 'farm',
    targetId: farm.id,
    detail: `编辑农场 ${farm.name}`,
    result: 'success',
  })
  sendSuccess(res, { farm })
}

async function deleteFarm(req, res) {
  const deleted = await farmService.deleteFarm(req.params.id)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '删除农场',
    targetType: 'farm',
    targetId: deleted.id,
    detail: `删除农场 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listFarms,
  getFarm,
  createFarm,
  updateFarm,
  deleteFarm,
}

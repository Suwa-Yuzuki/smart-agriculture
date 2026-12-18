const farmAreaService = require('../services/farmAreaService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listFarmAreas(req, res) {
  const data = await farmAreaService.listFarmAreas(req.query)
  sendSuccess(res, data)
}

async function getFarmArea(req, res) {
  const area = await farmAreaService.getFarmArea(req.params.id)
  sendSuccess(res, { area })
}

async function createFarmArea(req, res) {
  const area = await farmAreaService.createFarmArea(req.body)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '新增区域',
    targetType: 'farm_area',
    targetId: area.id,
    detail: `新增区域 ${area.name}`,
    result: 'success',
  })
  sendSuccess(res, { area })
}

async function updateFarmArea(req, res) {
  const area = await farmAreaService.updateFarmArea(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '编辑区域',
    targetType: 'farm_area',
    targetId: area.id,
    detail: `编辑区域 ${area.name}`,
    result: 'success',
  })
  sendSuccess(res, { area })
}

async function deleteFarmArea(req, res) {
  const deleted = await farmAreaService.deleteFarmArea(req.params.id)
  await operationLogService.logRequest(req, {
    module: '农场管理',
    action: '删除区域',
    targetType: 'farm_area',
    targetId: deleted.id,
    detail: `删除区域 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listFarmAreas,
  getFarmArea,
  createFarmArea,
  updateFarmArea,
  deleteFarmArea,
}

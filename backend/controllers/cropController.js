const cropService = require('../services/cropService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listCrops(req, res) {
  const data = await cropService.listCrops(req.query)
  sendSuccess(res, data)
}

async function getCrop(req, res) {
  const crop = await cropService.getCrop(req.params.id)
  sendSuccess(res, { crop })
}

async function createCrop(req, res) {
  const crop = await cropService.createCrop(req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '新增作物',
    targetType: 'crop',
    targetId: crop.id,
    detail: `新增作物 ${crop.name}`,
    result: 'success',
  })
  sendSuccess(res, { crop })
}

async function updateCrop(req, res) {
  const crop = await cropService.updateCrop(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '编辑作物',
    targetType: 'crop',
    targetId: crop.id,
    detail: `编辑作物 ${crop.name}`,
    result: 'success',
  })
  sendSuccess(res, { crop })
}

async function deleteCrop(req, res) {
  const deleted = await cropService.deleteCrop(req.params.id)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '删除作物',
    targetType: 'crop',
    targetId: deleted.id,
    detail: `删除作物 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listCrops,
  getCrop,
  createCrop,
  updateCrop,
  deleteCrop,
}

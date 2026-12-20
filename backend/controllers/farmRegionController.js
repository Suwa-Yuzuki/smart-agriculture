const regionService = require('../services/regionService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listRegions(req, res) {
  const data = await regionService.listRegions(req.user, req.query)
  sendSuccess(res, data)
}

async function getRegion(req, res) {
  const region = await regionService.getRegionDetail(req.params.id, req.user)
  sendSuccess(res, region)
}

async function createRegion(req, res) {
  const region = await regionService.createRegion(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '区域管理',
    action: '新增区域',
    targetType: 'farm_region',
    targetId: region.id,
    detail: `农场ID ${region.farmId} 新增区域「${region.displayName}」，面积 ${region.area} 亩，种植方式 ${region.plantingMethod}`,
    result: 'success',
  })
  sendSuccess(res, region)
}

async function updateRegion(req, res) {
  const region = await regionService.updateRegion(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '区域管理',
    action: '编辑区域',
    targetType: 'farm_region',
    targetId: region.id,
    detail: `编辑区域「${region.displayName}」，面积 ${region.area} 亩，种植方式 ${region.plantingMethod}`,
    result: 'success',
  })
  sendSuccess(res, region)
}

async function deleteRegion(req, res) {
  const result = await regionService.deleteRegion(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '区域管理',
    action: '删除区域',
    targetType: 'farm_region',
    targetId: result.id,
    detail: `删除区域「${result.displayName}」（农场ID ${result.farmId}），释放面积后剩余 ${result.remainingArea} 亩`,
    result: 'success',
  })
  sendSuccess(res, result)
}

module.exports = {
  listRegions,
  getRegion,
  createRegion,
  updateRegion,
  deleteRegion,
}

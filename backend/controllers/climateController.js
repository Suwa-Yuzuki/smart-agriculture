const climateService = require('../services/climateService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listClimateLocations(req, res) {
  const data = await climateService.listClimateLocations(req.query, req.user)
  sendSuccess(res, data)
}

async function getClimateLocation(req, res) {
  const data = await climateService.getClimateLocation(req.params.id, req.user)
  sendSuccess(res, data)
}

async function createClimateLocation(req, res) {
  const location = await climateService.createClimateLocation(req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '气候场景',
    action: '新增气候场景',
    targetType: 'climate_location',
    targetId: location.id,
    detail: `新增自定义气候场景 ${location.name}（四季 ${location.seasonCount} 行、灾害 ${location.hazardCount} 行）`,
    result: 'success',
  })
  sendSuccess(res, location)
}

async function updateClimateLocation(req, res) {
  const location = await climateService.updateClimateLocation(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '气候场景',
    action: '编辑气候场景',
    targetType: 'climate_location',
    targetId: location.id,
    detail: `编辑气候场景 ${location.name}（四季 ${location.seasonCount} 行、灾害 ${location.hazardCount} 行）`,
    result: 'success',
  })
  sendSuccess(res, location)
}

async function updateClimateLocationStatus(req, res) {
  const location = await climateService.updateClimateLocationStatus(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '气候场景',
    action: '更新气候场景状态',
    targetType: 'climate_location',
    targetId: location.id,
    detail: `气候场景 ${location.name} 状态更新为 ${location.status}`,
    result: 'success',
  })
  sendSuccess(res, location)
}

async function deleteClimateLocation(req, res) {
  const deleted = await climateService.deleteClimateLocation(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '气候场景',
    action: '删除气候场景',
    targetType: 'climate_location',
    targetId: deleted.id,
    detail: `删除自定义气候场景 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listClimateLocations,
  getClimateLocation,
  createClimateLocation,
  updateClimateLocation,
  updateClimateLocationStatus,
  deleteClimateLocation,
}

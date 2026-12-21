const farmConfigService = require('../services/farmConfigService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listVersions(req, res) {
  const data = await farmConfigService.listVersions(req.user, req.query)
  sendSuccess(res, data)
}

async function createVersion(req, res) {
  const version = await farmConfigService.createVersion(req.body.farmId, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: '创建配置版本',
    targetType: 'farm_config_version',
    targetId: version.id,
    detail: `农场ID ${version.farmId} 创建配置版本 v${version.versionNo}，状态 ${version.status}（${version.source}）`,
    result: 'success',
  })
  sendSuccess(res, version)
}

async function getVersionDetail(req, res) {
  const version = await farmConfigService.getVersionDetail(req.params.id, req.user)
  sendSuccess(res, version)
}

async function saveMetrics(req, res) {
  const version = await farmConfigService.saveMetrics(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: '保存阈值',
    targetType: 'farm_config_version',
    targetId: version.id,
    detail: `保存配置版本 v${version.versionNo} 阈值，状态 ${version.status}${version.adminDirect ? '（管理员直接生效）' : ''}`,
    result: 'success',
  })
  sendSuccess(res, version)
}

async function resetMetrics(req, res) {
  const version = await farmConfigService.resetMetrics(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: '重置阈值',
    targetType: 'farm_config_version',
    targetId: version.id,
    detail: `重置配置版本 v${version.versionNo} 阈值为作物A条件，状态 ${version.status}`,
    result: 'success',
  })
  sendSuccess(res, version)
}

async function addDetector(req, res) {
  const detector = await farmConfigService.addDetector(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: '新增侦测器',
    targetType: 'simulation_detector',
    targetId: detector.id,
    detail: `配置版本ID ${detector.configVersionId} 新增侦测器「${detector.detectorCode}」（${detector.metricKey}）`,
    result: 'success',
  })
  sendSuccess(res, detector)
}

// 兼容两种调用方式：/detectors/:detectorId 与 /detectors（请求体或查询串带 id/detectorId）。
function resolveDetectorId(req) {
  return (
    req.params.detectorId ??
    req.body?.detectorId ??
    req.body?.id ??
    req.query?.detectorId ??
    req.query?.id
  )
}

async function updateDetector(req, res) {
  const detector = await farmConfigService.updateDetector(
    req.params.id,
    resolveDetectorId(req),
    req.body,
    req.user,
  )
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: '编辑侦测器',
    targetType: 'simulation_detector',
    targetId: detector.id,
    detail: `编辑侦测器「${detector.detectorCode}」，状态 ${detector.status}`,
    result: 'success',
  })
  sendSuccess(res, detector)
}

async function deleteDetector(req, res) {
  const detector = await farmConfigService.deleteDetector(
    req.params.id,
    resolveDetectorId(req),
    req.user,
  )
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: '删除侦测器',
    targetType: 'simulation_detector',
    targetId: detector.id,
    detail: `删除侦测器「${detector.detectorCode}」（配置版本ID ${detector.configVersionId}）`,
    result: 'success',
  })
  sendSuccess(res, detector)
}

async function submitVersion(req, res) {
  const version = await farmConfigService.submitVersion(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '配置版本',
    action: version.adminDirect ? '管理员直接通过配置版本' : '提交配置版本',
    targetType: 'farm_config_version',
    targetId: version.id,
    detail: `提交配置版本 v${version.versionNo}，状态 ${version.status}${version.approvalId ? `，审批ID：${version.approvalId}` : ''}`,
    result: 'success',
  })
  sendSuccess(res, version)
}

async function deleteVersion(req, res) {
  const result = await farmConfigService.deleteCurrentConfig(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '唯一配置',
    action: '删除唯一配置',
    targetType: 'farm_config_version',
    targetId: result.configVersionId,
    detail: `删除唯一配置 #${result.configVersionId}；系统不会自动生成新配置`,
    result: 'success',
  })
  sendSuccess(res, result)
}

module.exports = {
  listVersions,
  createVersion,
  getVersionDetail,
  saveMetrics,
  resetMetrics,
  addDetector,
  updateDetector,
  deleteDetector,
  submitVersion,
  deleteVersion,
}

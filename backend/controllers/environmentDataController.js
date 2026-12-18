const environmentDataService = require('../services/environmentDataService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listEnvironmentData(req, res) {
  sendSuccess(res, await environmentDataService.listEnvironmentData(req.query))
}

async function getLatestEnvironmentData(req, res) {
  sendSuccess(
    res,
    await environmentDataService.getLatestEnvironmentData(req.query),
  )
}

async function getEnvironmentTrend(req, res) {
  sendSuccess(res, await environmentDataService.getEnvironmentTrend(req.query))
}

async function getEnvironmentData(req, res) {
  sendSuccess(res, {
    data: await environmentDataService.getEnvironmentData(req.params.id),
  })
}

async function cleanupEnvironmentData(req, res) {
  const result = await environmentDataService.cleanupEnvironmentData(req.body)
  await operationLogService.logRequest(req, {
    module: '环境监测',
    action: '清理环境数据',
    targetType: 'environment_data',
    detail: `按条件清理环境数据：删除 ${result.deletedCount} 条，跳过 ${result.skippedCount} 条`,
    result: 'success',
  })
  sendSuccess(res, result)
}

module.exports = {
  listEnvironmentData,
  getLatestEnvironmentData,
  getEnvironmentTrend,
  getEnvironmentData,
  cleanupEnvironmentData,
}

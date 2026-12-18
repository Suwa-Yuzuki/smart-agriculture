const configService = require('../services/configService')
const operationLogService = require('../services/operationLogService')
const environmentScheduler = require('../jobs/environmentScheduler')
const logger = require('../utils/logger')
const { sendSuccess } = require('../utils/response')

async function getPublicConfig(_req, res) {
  const data = await configService.getPublicConfig()
  sendSuccess(res, data)
}

async function getSystemConfigs(_req, res) {
  sendSuccess(res, await configService.getSystemConfigs())
}

async function updateSystemConfigs(req, res) {
  const data = await configService.updateSystemConfigs(
    req.body,
    req.user.user.id,
  )
  try {
    await environmentScheduler.reload()
  } catch (error) {
    logger.error(`系统配置已保存，但通知环境模拟调度器失败：${error.message}`)
  }

  const changedFields = []
  if (req.body.platformName !== undefined) changedFields.push('平台名称')
  if (req.body.simulationEnabled !== undefined) changedFields.push('模拟任务开关')
  if (req.body.samplingIntervalSeconds !== undefined) changedFields.push('采样周期')
  await operationLogService.logRequest(req, {
    module: '系统配置',
    action: '修改系统配置',
    targetType: 'system_config',
    detail: `修改系统配置：${changedFields.join('、') || '无'}`,
    result: 'success',
  })
  sendSuccess(res, data)
}

module.exports = {
  getPublicConfig,
  getSystemConfigs,
  updateSystemConfigs,
}

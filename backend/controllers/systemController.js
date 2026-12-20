const configService = require('../services/configService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function getPublicConfig(_req, res) {
  const data = await configService.getPublicConfig()
  sendSuccess(res, data)
}

async function getSystemConfigs(_req, res) {
  sendSuccess(res, await configService.getSystemConfigs())
}

async function updateSystemConfigs(req, res) {
  const data = await configService.updateSystemConfigs(req.body, req.user.user.id)
  const changedFields = [
    ['platformName', '平台名称'],
    ['warningReminderHours', '预警催办时限'],
    ['envWarningConsecutiveDays', '阈值连续越限天数'],
    ['yieldFluctuationPct', '产量浮动区间'],
    ['unhandledLossMinPct', '最小减产比例'],
    ['unhandledLossMaxPct', '最大减产比例'],
    ['autoHandlingProbabilityPct', '自动处理概率'],
    ['singleActiveBatchEnforced', '单活动批次约束'],
    ['genericVarietyTerms', '品种泛化词集合'],
  ]
    .filter(([field]) => req.body[field] !== undefined)
    .map(([, label]) => label)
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

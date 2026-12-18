const thresholdService = require('../services/thresholdService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listThresholds(req, res) {
  sendSuccess(res, await thresholdService.listThresholds(req.query))
}

async function createThreshold(req, res) {
  const threshold = await thresholdService.createThreshold(
    req.body,
    req.user.user.id,
  )
  await operationLogService.logRequest(req, {
    module: '环境阈值',
    action: '新增阈值配置',
    targetType: 'environment_threshold',
    targetId: threshold.id,
    detail: `新增阈值 ${threshold.metric} 下限=${threshold.lowerLimit ?? '空'} 上限=${threshold.upperLimit ?? '空'}`,
    result: 'success',
  })
  sendSuccess(res, { threshold })
}

async function updateThreshold(req, res) {
  const threshold = await thresholdService.updateThreshold(
    req.params.id,
    req.body,
  )
  await operationLogService.logRequest(req, {
    module: '环境阈值',
    action: '编辑阈值配置',
    targetType: 'environment_threshold',
    targetId: threshold.id,
    detail: `编辑阈值 ${threshold.metric} 下限=${threshold.lowerLimit ?? '空'} 上限=${threshold.upperLimit ?? '空'}`,
    result: 'success',
  })
  sendSuccess(res, { threshold })
}

async function updateThresholdStatus(req, res) {
  const threshold = await thresholdService.updateThresholdStatus(
    req.params.id,
    req.body.enabled,
  )
  await operationLogService.logRequest(req, {
    module: '环境阈值',
    action: threshold.enabled ? '启用阈值配置' : '停用阈值配置',
    targetType: 'environment_threshold',
    targetId: threshold.id,
    detail: `${threshold.enabled ? '启用' : '停用'}阈值 ${threshold.metric} 下限=${threshold.lowerLimit ?? '空'} 上限=${threshold.upperLimit ?? '空'}`,
    result: 'success',
  })
  sendSuccess(res, { threshold })
}

async function deleteThreshold(req, res) {
  const deleted = await thresholdService.deleteThreshold(req.params.id)
  await operationLogService.logRequest(req, {
    module: '环境阈值',
    action: '删除阈值配置',
    targetType: 'environment_threshold',
    targetId: deleted.id,
    detail: `删除阈值 ${deleted.metric} 农场ID=${deleted.farmId} 区域ID=${deleted.areaId ?? '农场级'}；历史预警阈值快照保留`,
    result: 'success',
  })
  sendSuccess(res, null)
}

async function getEffectiveThresholds(req, res) {
  sendSuccess(
    res,
    await thresholdService.getEffectiveThresholds({
      farmId: req.query.farmId,
      areaId: req.query.areaId ?? null,
    }),
  )
}

module.exports = {
  listThresholds,
  createThreshold,
  updateThreshold,
  updateThresholdStatus,
  deleteThreshold,
  getEffectiveThresholds,
}

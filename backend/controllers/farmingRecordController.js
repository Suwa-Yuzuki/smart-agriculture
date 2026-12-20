const farmingService = require('../services/farmingService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listRecords(req, res) {
  const data = await farmingService.listRecords(req.query, req.user)
  sendSuccess(res, data)
}

async function getRecord(req, res) {
  const record = await farmingService.getRecord(req.params.id, req.user)
  sendSuccess(res, record)
}

async function createRecord(req, res) {
  const record = await farmingService.createRecord(req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '农事记录',
    action: '新增农事记录',
    targetType: 'farming_record',
    targetId: record.id,
    detail: `新增农事记录：批次 ${record.batchNo || record.batchId}，${record.operationTypeLabel}，日期 ${record.operationDate}，来源 ${record.sourceType}${record.sourceTemplateId ? `（模板 ${record.sourceTemplateId}）` : ''}，作业人 ${record.operatorCount} 人`,
    result: 'success',
  })
  sendSuccess(res, record)
}

async function updateRecord(req, res) {
  const record = await farmingService.updateRecord(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '农事记录',
    action: '编辑农事记录',
    targetType: 'farming_record',
    targetId: record.id,
    detail: `编辑农事记录 #${record.id}：批次 ${record.batchNo || record.batchId}，${record.operationTypeLabel}，日期 ${record.operationDate}，状态 ${record.status}`,
    result: 'success',
  })
  sendSuccess(res, record)
}

async function deleteRecord(req, res) {
  const deleted = await farmingService.deleteRecord(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '农事记录',
    action: '删除农事记录',
    targetType: 'farming_record',
    targetId: deleted.id,
    detail: `删除农事记录 #${deleted.id}（批次 ${deleted.batchId}，${deleted.operationType}，${deleted.operationDate}）`,
    result: 'success',
  })
  sendSuccess(res, null)
}

async function templateSuggestions(req, res) {
  const data = await farmingService.templateSuggestions(req.query, req.user)
  sendSuccess(res, data)
}

async function generatePlanRecords(req, res) {
  const result = await farmingService.generatePlanRecords(req.params.id, req.user, req.body || {})
  await operationLogService.logRequest(req, {
    module: '农事记录',
    action: '按模板生成计划农事',
    targetType: 'planting_batch',
    targetId: result.batchId,
    detail: `批次 ${result.batchId} 按 B 模板生成计划农事：新增 ${result.createdCount} 条，跳过已存在 ${result.skippedCount} 条`,
    result: 'success',
  })
  sendSuccess(res, result)
}

module.exports = {
  listRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
  templateSuggestions,
  generatePlanRecords,
}

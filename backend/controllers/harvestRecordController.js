const harvestService = require('../services/harvestService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listRecords(req, res) {
  const data = await harvestService.listRecords(req.query, req.user)
  sendSuccess(res, data)
}

async function getRecord(req, res) {
  const record = await harvestService.getRecord(req.params.id, req.user)
  sendSuccess(res, record)
}

async function createRecord(req, res) {
  const record = await harvestService.createRecord(req.body, req.user)
  const resolution = req.body?.conflictResolution ?? req.body?.resolution ?? null
  await operationLogService.logRequest(req, {
    module: '采收记录',
    action: '新增采收记录',
    targetType: 'harvest_record',
    targetId: record.id,
    detail: `新增采收记录：批次 ${record.batchNo || record.batchId}，日期 ${record.harvestDate}，面积 ${record.harvestArea}，产量 ${record.yield}，来源 ${record.source}${resolution ? `，冲突策略 ${resolution}` : ''}`,
    result: 'success',
  })
  sendSuccess(res, record)
}

async function updateRecord(req, res) {
  const record = await harvestService.updateRecord(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '采收记录',
    action: '编辑采收记录',
    targetType: 'harvest_record',
    targetId: record.id,
    detail: `编辑采收记录 #${record.id}：批次 ${record.batchNo || record.batchId}，日期 ${record.harvestDate}，面积 ${record.harvestArea}，产量 ${record.yield}`,
    result: 'success',
  })
  sendSuccess(res, record)
}

async function deleteRecord(req, res) {
  const deleted = await harvestService.deleteRecord(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '采收记录',
    action: '删除采收记录',
    targetType: 'harvest_record',
    targetId: deleted.id,
    detail: `删除人工采收记录 #${deleted.id}（批次 ${deleted.batchId}，日期 ${deleted.harvestDate}，产量 ${deleted.yield}）`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
}

const harvestRecordService = require('../services/harvestRecordService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listRecords(req, res) {
  const data = await harvestRecordService.listRecords(req.query)
  sendSuccess(res, data)
}

async function getRecord(req, res) {
  const record = await harvestRecordService.getRecord(req.params.id)
  sendSuccess(res, { record })
}

async function createRecord(req, res) {
  const record = await harvestRecordService.createRecord(
    req.body,
    req.user.user.id,
  )
  await operationLogService.logRequest(req, {
    module: '农事与采收',
    action: '新增采收记录',
    targetType: 'harvest_record',
    targetId: record.id,
    detail: `新增采收记录 ${record.harvestDate} ${record.yield}kg`,
    result: 'success',
  })
  sendSuccess(res, { record })
}

async function updateRecord(req, res) {
  const record = await harvestRecordService.updateRecord(
    req.params.id,
    req.body,
  )
  await operationLogService.logRequest(req, {
    module: '农事与采收',
    action: '编辑采收记录',
    targetType: 'harvest_record',
    targetId: record.id,
    detail: `编辑采收记录 ${record.harvestDate} ${record.yield}kg`,
    result: 'success',
  })
  sendSuccess(res, { record })
}

async function deleteRecord(req, res) {
  const deleted = await harvestRecordService.deleteRecord(req.params.id)
  await operationLogService.logRequest(req, {
    module: '农事与采收',
    action: '删除采收记录',
    targetType: 'harvest_record',
    targetId: deleted.id,
    detail: `删除采收记录 ${deleted.harvestDate}`,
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

const farmingRecordService = require('../services/farmingRecordService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listRecords(req, res) {
  const data = await farmingRecordService.listRecords(req.query)
  sendSuccess(res, data)
}

async function getRecord(req, res) {
  const record = await farmingRecordService.getRecord(req.params.id)
  sendSuccess(res, { record })
}

async function createRecord(req, res) {
  const record = await farmingRecordService.createRecord(
    req.body,
    req.user.user.id,
  )
  await operationLogService.logRequest(req, {
    module: '农事与采收',
    action: '新增农事记录',
    targetType: 'farming_record',
    targetId: record.id,
    detail: `新增农事记录 ${record.type} ${record.content}`,
    result: 'success',
  })
  sendSuccess(res, { record })
}

async function updateRecord(req, res) {
  const record = await farmingRecordService.updateRecord(
    req.params.id,
    req.body,
  )
  await operationLogService.logRequest(req, {
    module: '农事与采收',
    action: '编辑农事记录',
    targetType: 'farming_record',
    targetId: record.id,
    detail: `编辑农事记录 ${record.type} ${record.content}`,
    result: 'success',
  })
  sendSuccess(res, { record })
}

async function deleteRecord(req, res) {
  const deleted = await farmingRecordService.deleteRecord(req.params.id)
  await operationLogService.logRequest(req, {
    module: '农事与采收',
    action: '删除农事记录',
    targetType: 'farming_record',
    targetId: deleted.id,
    detail: `删除农事记录 ${deleted.type} ${deleted.content}`,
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

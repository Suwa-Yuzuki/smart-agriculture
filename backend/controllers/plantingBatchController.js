const plantingBatchService = require('../services/plantingBatchService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listBatches(req, res) {
  const data = await plantingBatchService.listBatches(req.query)
  sendSuccess(res, data)
}

async function getBatch(req, res) {
  const batch = await plantingBatchService.getBatch(req.params.id)
  sendSuccess(res, { batch })
}

async function createBatch(req, res) {
  const batch = await plantingBatchService.createBatch(req.body, req.user.user.id)
  await operationLogService.logRequest(req, {
    module: '种植管理',
    action: '新增种植批次',
    targetType: 'planting_batch',
    targetId: batch.id,
    detail: `新增种植批次 ${batch.batchNo} ${batch.name}`,
    result: 'success',
  })
  sendSuccess(res, { batch })
}

async function updateBatch(req, res) {
  const batch = await plantingBatchService.updateBatch(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '种植管理',
    action: '编辑种植批次',
    targetType: 'planting_batch',
    targetId: batch.id,
    detail: `编辑种植批次 ${batch.batchNo} ${batch.name}`,
    result: 'success',
  })
  sendSuccess(res, { batch })
}

async function deleteBatch(req, res) {
  const deleted = await plantingBatchService.deleteBatch(req.params.id)
  await operationLogService.logRequest(req, {
    module: '种植管理',
    action: '删除种植批次',
    targetType: 'planting_batch',
    targetId: deleted.id,
    detail: `删除种植批次 ${deleted.batchNo} ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

async function traceBatch(req, res) {
  const data = await plantingBatchService.traceBatch(req.params.id)
  sendSuccess(res, data)
}

module.exports = {
  listBatches,
  getBatch,
  createBatch,
  updateBatch,
  deleteBatch,
  traceBatch,
}

const batchService = require('../services/batchService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listBatches(req, res) {
  const data = await batchService.listBatches(req.query, req.user)
  sendSuccess(res, data)
}

async function getBatch(req, res) {
  const batch = await batchService.getBatch(req.params.id, req.user)
  sendSuccess(res, batch)
}

async function createBatch(req, res) {
  const batch = await batchService.createBatch(req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '种植批次',
    action: '新增种植批次',
    targetType: 'planting_batch',
    targetId: batch.id,
    detail: `新增种植批次 ${batch.batchNo} ${batch.batchName}（农场 ${batch.farmName || batch.farmId}，区域 ${batch.regionDisplayName || batch.regionId}，作物 ${batch.cropName || batch.cropId}）`,
    result: 'success',
  })
  sendSuccess(res, batch)
}

async function updateBatch(req, res) {
  const batch = await batchService.updateBatch(req.params.id, req.body, req.user)
  await operationLogService.logRequest(req, {
    module: '种植批次',
    action: '编辑种植批次',
    targetType: 'planting_batch',
    targetId: batch.id,
    detail: `编辑种植批次 ${batch.batchNo} ${batch.batchName}`,
    result: 'success',
  })
  sendSuccess(res, batch)
}

async function deleteBatch(req, res) {
  const deleted = await batchService.deleteBatch(req.params.id, req.user)
  await operationLogService.logRequest(req, {
    module: '种植批次',
    action: '删除种植批次',
    targetType: 'planting_batch',
    targetId: deleted.id,
    detail: `删除种植批次 ${deleted.batchNo} ${deleted.batchName}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

async function traceBatch(req, res) {
  const data = await batchService.traceBatch(req.params.id, req.user)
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

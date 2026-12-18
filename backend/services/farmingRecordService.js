const { Op } = require('sequelize')
const {
  Crop,
  Farm,
  FarmArea,
  FarmingRecord,
  PlantingBatch,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const { normalizeOptionalString, normalizeRequiredString } = require('../utils/validators')
const { parseDateTime } = require('../utils/datetime')
const { serializeFarmingRecord } = require('../utils/serializers')

const FARMING_TYPES = ['sowing', 'fertilizing', 'irrigation', 'weeding', 'other']

const recordIncludes = [
  {
    model: PlantingBatch,
    as: 'batch',
    attributes: ['id', 'batchNo', 'name', 'cropId', 'farmId', 'areaId'],
    include: [
      { model: Crop, as: 'crop', attributes: ['id', 'name'] },
      { model: Farm, as: 'farm', attributes: ['id', 'name'] },
      { model: FarmArea, as: 'farmArea', attributes: ['id', 'name'] },
    ],
  },
]

function parseId(value, label) {
  const number = parseNullableNumber(value, label)
  if (number === null || !Number.isInteger(number) || number <= 0) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return number
}

function parseOperationTime(value) {
  const date = parseDateTime(value)
  if (!date) throw new AppError(40001, '作业时间格式不正确', 400)
  return date
}

function normalizeType(value, fallback) {
  const type = value === undefined ? fallback : value
  if (!FARMING_TYPES.includes(type)) {
    throw new AppError(40001, '农事类型值不正确', 400)
  }
  return type
}

async function ensureBatchExists(batchId) {
  const batch = await PlantingBatch.findByPk(batchId, { attributes: ['id'] })
  if (!batch) throw new AppError(40001, '种植批次不存在', 400)
  return batch
}

async function loadRecordEntity(id) {
  const record = await FarmingRecord.findByPk(id, { include: recordIncludes })
  if (!record) throw new AppError(40401, '农事记录不存在', 404)
  return record
}

async function listRecords(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.batchId) where.batchId = query.batchId
  if (query.type) where.type = query.type

  const startTime = query.startTime
    ? parseDateTime(query.startTime, { endOfDay: false })
    : null
  const endTime = query.endTime
    ? parseDateTime(query.endTime, { endOfDay: true })
    : null
  if (query.startTime && !startTime) {
    throw new AppError(40001, '作业开始时间格式不正确', 400)
  }
  if (query.endTime && !endTime) {
    throw new AppError(40001, '作业结束时间格式不正确', 400)
  }
  if (startTime && endTime && endTime < startTime) {
    throw new AppError(40001, '作业开始时间不能晚于结束时间', 400)
  }
  if (startTime || endTime) {
    where.operationTime = {}
    if (startTime) where.operationTime[Op.gte] = startTime
    if (endTime) where.operationTime[Op.lte] = endTime
  }

  const result = await FarmingRecord.findAndCountAll({
    where,
    include: recordIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['operationTime', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: result.rows.map(serializeFarmingRecord),
    total: result.count,
    page,
    pageSize,
  }
}

async function getRecord(id) {
  return serializeFarmingRecord(await loadRecordEntity(id))
}

async function createRecord(payload, createdBy) {
  const batchId = parseId(payload.batchId, '种植批次')
  await ensureBatchExists(batchId)
  const type = normalizeType(payload.type)
  const operationTime = parseOperationTime(payload.operationTime)
  const operatorName = normalizeRequiredString(payload.operatorName)
  const content = normalizeRequiredString(payload.content)
  if (!operatorName) throw new AppError(40001, '作业人不能为空', 400)
  if (!content) throw new AppError(40001, '作业内容不能为空', 400)

  const record = await FarmingRecord.create({
    batchId,
    type,
    operationTime,
    operatorName,
    content,
    material: normalizeOptionalString(payload.material),
    dosage: normalizeOptionalString(payload.dosage),
    remark: normalizeOptionalString(payload.remark),
    createdBy: createdBy || null,
  })
  return serializeFarmingRecord(await loadRecordEntity(record.id))
}

async function updateRecord(id, payload) {
  const record = await loadRecordEntity(id)
  const updates = {}

  if (payload.batchId !== undefined) {
    const batchId = parseId(payload.batchId, '种植批次')
    await ensureBatchExists(batchId)
    updates.batchId = batchId
  }
  if (payload.type !== undefined) {
    updates.type = normalizeType(payload.type)
  }
  if (payload.operationTime !== undefined) {
    updates.operationTime = parseOperationTime(payload.operationTime)
  }
  if (payload.operatorName !== undefined) {
    const operatorName = normalizeRequiredString(payload.operatorName)
    if (!operatorName) throw new AppError(40001, '作业人不能为空', 400)
    updates.operatorName = operatorName
  }
  if (payload.content !== undefined) {
    const content = normalizeRequiredString(payload.content)
    if (!content) throw new AppError(40001, '作业内容不能为空', 400)
    updates.content = content
  }
  if (payload.material !== undefined) {
    updates.material = normalizeOptionalString(payload.material)
  }
  if (payload.dosage !== undefined) {
    updates.dosage = normalizeOptionalString(payload.dosage)
  }
  if (payload.remark !== undefined) {
    updates.remark = normalizeOptionalString(payload.remark)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  await record.update(updates)
  return serializeFarmingRecord(await loadRecordEntity(record.id))
}

async function deleteRecord(id) {
  const record = await loadRecordEntity(id)
  const result = {
    id: record.id,
    batchId: record.batchId,
    type: record.type,
    content: record.content,
  }
  await record.destroy()
  return result
}

module.exports = {
  listRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
}

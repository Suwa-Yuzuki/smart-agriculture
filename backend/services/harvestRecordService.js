const { Op } = require('sequelize')
const {
  Crop,
  Farm,
  FarmArea,
  HarvestRecord,
  PlantingBatch,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const {
  isDateOnlyString,
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeHarvestRecord } = require('../utils/serializers')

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

function parseDateOnly(value, label) {
  if (!isDateOnlyString(value)) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return value
}

function parseNonNegativeNumber(value, label) {
  const number = parseNullableNumber(value, label)
  if (number === null) return 0
  if (number < 0) throw new AppError(40001, `${label}不能小于 0`, 400)
  return number
}

async function ensureBatch(batchId) {
  const batch = await PlantingBatch.findByPk(batchId, {
    attributes: ['id', 'batchNo', 'name', 'plantingDate'],
  })
  if (!batch) throw new AppError(40001, '种植批次不存在', 400)
  return batch
}

function validateHarvestDate(harvestDate, batch) {
  if (harvestDate < batch.plantingDate) {
    throw new AppError(40001, '采收日期不能早于批次种植日期', 400)
  }
}

async function loadRecordEntity(id) {
  const record = await HarvestRecord.findByPk(id, { include: recordIncludes })
  if (!record) throw new AppError(40401, '采收记录不存在', 404)
  return record
}

async function listRecords(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.batchId) where.batchId = query.batchId

  const startDate = query.startDate
    ? parseDateOnly(query.startDate, '采收开始日期')
    : null
  const endDate = query.endDate ? parseDateOnly(query.endDate, '采收结束日期') : null
  if (startDate && endDate && endDate < startDate) {
    throw new AppError(40001, '采收开始日期不能晚于结束日期', 400)
  }
  if (startDate && endDate) {
    where.harvestDate = { [Op.between]: [startDate, endDate] }
  } else if (startDate) {
    where.harvestDate = { [Op.gte]: startDate }
  } else if (endDate) {
    where.harvestDate = { [Op.lte]: endDate }
  }

  const result = await HarvestRecord.findAndCountAll({
    where,
    include: recordIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['harvestDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: result.rows.map(serializeHarvestRecord),
    total: result.count,
    page,
    pageSize,
  }
}

async function getRecord(id) {
  return serializeHarvestRecord(await loadRecordEntity(id))
}

async function createRecord(payload, createdBy) {
  const batchId = parseId(payload.batchId, '种植批次')
  const batch = await ensureBatch(batchId)
  const harvestDate = parseDateOnly(payload.harvestDate, '采收日期')
  validateHarvestDate(harvestDate, batch)
  const operatorName = normalizeRequiredString(payload.operatorName)
  if (!operatorName) throw new AppError(40001, '采收人不能为空', 400)

  const record = await HarvestRecord.create({
    batchId,
    harvestDate,
    harvestArea: parseNonNegativeNumber(payload.harvestArea, '采收面积'),
    yield: parseNonNegativeNumber(payload.yield, '产量'),
    operatorName,
    remark: normalizeOptionalString(payload.remark),
    createdBy: createdBy || null,
  })
  return serializeHarvestRecord(await loadRecordEntity(record.id))
}

async function updateRecord(id, payload) {
  const record = await loadRecordEntity(id)
  const updates = {}

  if (payload.batchId !== undefined) {
    updates.batchId = parseId(payload.batchId, '种植批次')
  }
  if (payload.harvestDate !== undefined) {
    updates.harvestDate = parseDateOnly(payload.harvestDate, '采收日期')
  }
  if (payload.harvestArea !== undefined) {
    updates.harvestArea = parseNonNegativeNumber(payload.harvestArea, '采收面积')
  }
  if (payload.yield !== undefined) {
    updates.yield = parseNonNegativeNumber(payload.yield, '产量')
  }
  if (payload.operatorName !== undefined) {
    const operatorName = normalizeRequiredString(payload.operatorName)
    if (!operatorName) throw new AppError(40001, '采收人不能为空', 400)
    updates.operatorName = operatorName
  }
  if (payload.remark !== undefined) {
    updates.remark = normalizeOptionalString(payload.remark)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const batchId = updates.batchId !== undefined ? updates.batchId : record.batchId
  const harvestDate =
    updates.harvestDate !== undefined ? updates.harvestDate : record.harvestDate
  const batch = await ensureBatch(batchId)
  validateHarvestDate(harvestDate, batch)

  await record.update(updates)
  return serializeHarvestRecord(await loadRecordEntity(record.id))
}

async function deleteRecord(id) {
  const record = await loadRecordEntity(id)
  const result = {
    id: record.id,
    batchId: record.batchId,
    harvestDate: record.harvestDate,
    yield: parseNullableNumber(record.yield, '产量') || 0,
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

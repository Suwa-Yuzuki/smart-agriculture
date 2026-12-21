const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  Crop,
  Farm,
  FarmArea,
  PlantingBatch,
  FarmingRecord,
  HarvestRecord,
} = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber, parsePositiveNumber } = require('../utils/numbers')
const {
  isDateOnlyString,
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { getDateKeyInTimeZone } = require('../utils/datetime')
const { serializePlantingBatch } = require('../utils/serializers')

const BATCH_STATUSES = ['planned', 'growing', 'harvestable', 'harvested']

const batchIncludes = [
  { model: Crop, as: 'crop', attributes: ['id', 'name'] },
  { model: Farm, as: 'farm', attributes: ['id', 'name', 'status'] },
  { model: FarmArea, as: 'farmArea', attributes: ['id', 'name', 'farmId', 'status'] },
]

const BATCH_REFERENCES = [
  { table: 'farming_records', column: 'batch_id', label: '农事记录' },
  { table: 'harvest_records', column: 'batch_id', label: '采收记录' },
]

function parseId(value, label) {
  const number = parseNullableNumber(value, label)
  if (number === null || !Number.isInteger(number) || number <= 0) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return number
}

function parseNullableId(value, label) {
  if (value === null || value === undefined || value === '') return null
  return parseId(value, label)
}

function parseDateOnly(value, label) {
  if (!isDateOnlyString(value)) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return value
}

function normalizeBatchStatus(value, fallback) {
  const status = value === undefined ? fallback : value
  if (!BATCH_STATUSES.includes(status)) {
    throw new AppError(40001, '批次状态值不正确', 400)
  }
  return status
}

function validateHarvestDate(plantingDate, expectedHarvestDate) {
  if (expectedHarvestDate && expectedHarvestDate < plantingDate) {
    throw new AppError(40001, '预计采收日期不能早于种植日期', 400)
  }
}

async function validateReferences(cropId, farmId, areaId) {
  const crop = await Crop.findByPk(cropId)
  if (!crop) throw new AppError(40001, '作物不存在', 400)
  const farm = await Farm.findByPk(farmId)
  if (!farm) throw new AppError(40001, '农场不存在', 400)
  if (areaId !== null) {
    const area = await FarmArea.findByPk(areaId)
    if (!area) throw new AppError(40001, '区域不存在', 400)
    if (Number(area.farmId) !== Number(farmId)) {
      throw new AppError(40001, '所选区域不属于所选农场', 400)
    }
  }
}

async function loadBatchEntity(id) {
  const batch = await PlantingBatch.findByPk(id, { include: batchIncludes })
  if (!batch) throw new AppError(40401, '种植批次不存在', 404)
  return batch
}

async function getBatchSummaryMap(batchIds) {
  const map = new Map()
  for (const id of batchIds) {
    map.set(String(id), {
      farmingRecordCount: 0,
      harvestRecordCount: 0,
      harvestAreaTotal: 0,
      harvestYieldTotal: 0,
      averageYield: null,
    })
  }
  if (batchIds.length === 0) return map

  const ids = batchIds.map((id) => Number(id))
  const [farmingRows, harvestRows] = await Promise.all([
    sequelize.query(
      `SELECT batch_id, COUNT(*) AS total
         FROM farming_records
        WHERE batch_id IN (:ids)
        GROUP BY batch_id`,
      { replacements: { ids }, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT batch_id, COUNT(*) AS total,
              COALESCE(SUM(harvest_area), 0) AS area_total,
              COALESCE(SUM(yield), 0) AS yield_total
         FROM harvest_records
        WHERE batch_id IN (:ids)
        GROUP BY batch_id`,
      { replacements: { ids }, type: QueryTypes.SELECT },
    ),
  ])

  for (const row of farmingRows) {
    const summary = map.get(String(row.batch_id))
    if (summary) summary.farmingRecordCount = Number(row.total)
  }
  for (const row of harvestRows) {
    const summary = map.get(String(row.batch_id))
    if (!summary) continue
    const harvestArea = Number(row.area_total || 0)
    const harvestYield = Number(row.yield_total || 0)
    summary.harvestRecordCount = Number(row.total)
    summary.harvestAreaTotal = harvestArea
    summary.harvestYieldTotal = harvestYield
    summary.averageYield =
      harvestArea > 0 ? Number((harvestYield / harvestArea).toFixed(2)) : null
  }
  return map
}

async function serializeBatches(batches) {
  const summaries = await getBatchSummaryMap(batches.map((batch) => batch.id))
  return batches.map((batch) =>
    serializePlantingBatch({
      ...(batch.toJSON ? batch.toJSON() : batch),
      ...(summaries.get(String(batch.id)) || {}),
    }),
  )
}

async function listBatches(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  const keyword = normalizeOptionalString(query.keyword || query.name)
  if (keyword) {
    where[Op.or] = [
      { batchNo: { [Op.like]: `%${keyword}%` } },
      { name: { [Op.like]: `%${keyword}%` } },
    ]
  }
  if (query.cropId) where.cropId = query.cropId
  if (query.farmId) where.farmId = query.farmId
  if (query.status) where.status = query.status

  const startDate = query.startDate
    ? parseDateOnly(query.startDate, '种植开始日期')
    : null
  const endDate = query.endDate ? parseDateOnly(query.endDate, '种植结束日期') : null
  if (startDate && endDate && endDate < startDate) {
    throw new AppError(40001, '种植开始日期不能晚于种植结束日期', 400)
  }
  if (startDate && endDate) {
    where.plantingDate = { [Op.between]: [startDate, endDate] }
  } else if (startDate) {
    where.plantingDate = { [Op.gte]: startDate }
  } else if (endDate) {
    where.plantingDate = { [Op.lte]: endDate }
  }

  const result = await PlantingBatch.findAndCountAll({
    where,
    include: batchIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['plantingDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: await serializeBatches(result.rows),
    total: result.count,
    page,
    pageSize,
  }
}

async function getBatch(id) {
  const batch = await loadBatchEntity(id)
  const [serialized] = await serializeBatches([batch])
  return serialized
}

function getBatchNumberPattern() {
  const dateKey = getDateKeyInTimeZone()
  return {
    dateKey,
    prefix: `PB${dateKey}-`,
    pattern: new RegExp(`^PB${dateKey}-(\\d+)$`),
  }
}

async function generateNextBatchNo() {
  const { prefix, pattern } = getBatchNumberPattern()
  const batches = await PlantingBatch.findAll({
    where: { batchNo: { [Op.like]: `${prefix}%` } },
    attributes: ['batchNo'],
  })
  let maxSequence = 0
  for (const batch of batches) {
    const match = pattern.exec(batch.batchNo)
    if (match) {
      maxSequence = Math.max(maxSequence, Number(match[1]))
    }
  }
  return `${prefix}${String(maxSequence + 1).padStart(3, '0')}`
}

async function createBatch(payload, createdBy) {
  const name = normalizeRequiredString(payload.name)
  if (!name) throw new AppError(40001, '批次名称不能为空', 400)
  const cropId = parseId(payload.cropId, '作物')
  const farmId = parseId(payload.farmId, '农场')
  const areaId = parseNullableId(payload.areaId, '区域')
  const plantingDate = parseDateOnly(payload.plantingDate, '种植日期')
  const area = parsePositiveNumber(payload.area, '种植面积')
  const expectedHarvestDate = payload.expectedHarvestDate
    ? parseDateOnly(payload.expectedHarvestDate, '预计采收日期')
    : null
  const status = normalizeBatchStatus(payload.status, 'planned')

  validateHarvestDate(plantingDate, expectedHarvestDate)
  await validateReferences(cropId, farmId, areaId)

  const data = {
    name,
    cropId,
    farmId,
    areaId,
    plantingDate,
    area,
    expectedHarvestDate,
    status,
    managerName: normalizeOptionalString(payload.managerName),
    remark: normalizeOptionalString(payload.remark),
    createdBy: createdBy || null,
  }
  const manualBatchNo = normalizeOptionalString(payload.batchNo)

  if (manualBatchNo) {
    const duplicate = await PlantingBatch.findOne({
      where: { batchNo: manualBatchNo },
    })
    if (duplicate) throw new AppError(40901, '批次编号已存在', 409)
    try {
      const batch = await PlantingBatch.create({ ...data, batchNo: manualBatchNo })
      return await getBatch(batch.id)
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        throw new AppError(40901, '批次编号已存在', 409)
      }
      throw error
    }
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const batchNo = await generateNextBatchNo()
    try {
      const batch = await PlantingBatch.create({ ...data, batchNo })
      return await getBatch(batch.id)
    } catch (error) {
      if (error.name !== 'SequelizeUniqueConstraintError') throw error
    }
  }
  throw new AppError(40901, '批次编号生成冲突，请重试', 409)
}

async function updateBatch(id, payload) {
  const batch = await loadBatchEntity(id)
  const updates = {}

  if (payload.batchNo !== undefined) {
    const batchNo = normalizeOptionalString(payload.batchNo)
    if (batchNo && batchNo !== batch.batchNo) {
      const duplicate = await PlantingBatch.findOne({
        where: {
          id: { [Op.ne]: batch.id },
          batchNo,
        },
      })
      if (duplicate) throw new AppError(40901, '批次编号已存在', 409)
      updates.batchNo = batchNo
    }
  }
  if (payload.name !== undefined) {
    const name = normalizeRequiredString(payload.name)
    if (!name) throw new AppError(40001, '批次名称不能为空', 400)
    updates.name = name
  }
  if (payload.cropId !== undefined) {
    updates.cropId = parseId(payload.cropId, '作物')
  }
  if (payload.farmId !== undefined) {
    updates.farmId = parseId(payload.farmId, '农场')
  }
  if (payload.areaId !== undefined) {
    updates.areaId = parseNullableId(payload.areaId, '区域')
  }
  if (payload.plantingDate !== undefined) {
    updates.plantingDate = parseDateOnly(payload.plantingDate, '种植日期')
  }
  if (payload.area !== undefined) {
    updates.area = parsePositiveNumber(payload.area, '种植面积')
  }
  if (payload.expectedHarvestDate !== undefined) {
    updates.expectedHarvestDate = payload.expectedHarvestDate
      ? parseDateOnly(payload.expectedHarvestDate, '预计采收日期')
      : null
  }
  if (payload.status !== undefined) {
    updates.status = normalizeBatchStatus(payload.status)
  }
  if (payload.managerName !== undefined) {
    updates.managerName = normalizeOptionalString(payload.managerName)
  }
  if (payload.remark !== undefined) {
    updates.remark = normalizeOptionalString(payload.remark)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const merged = {
    cropId: updates.cropId !== undefined ? updates.cropId : batch.cropId,
    farmId: updates.farmId !== undefined ? updates.farmId : batch.farmId,
    areaId: updates.areaId !== undefined ? updates.areaId : batch.areaId,
    plantingDate:
      updates.plantingDate !== undefined ? updates.plantingDate : batch.plantingDate,
    expectedHarvestDate:
      updates.expectedHarvestDate !== undefined
        ? updates.expectedHarvestDate
        : batch.expectedHarvestDate,
  }
  validateHarvestDate(merged.plantingDate, merged.expectedHarvestDate)
  await validateReferences(merged.cropId, merged.farmId, merged.areaId)

  try {
    await batch.update(updates)
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '批次编号已存在', 409)
    }
    throw error
  }
  return getBatch(batch.id)
}

async function deleteBatch(id) {
  const batch = await loadBatchEntity(id)
  const references = await findReferenceSources(batch.id, BATCH_REFERENCES)
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该批次存在以下关联记录：${references.join('、')}，不能删除。`,
      409,
    )
  }

  const result = { id: batch.id, batchNo: batch.batchNo, name: batch.name }
  await batch.destroy()
  return result
}

async function traceBatch(id) {
  const batch = await loadBatchEntity(id)
  const [farmingRecords, harvestRecords] = await Promise.all([
    FarmingRecord.findAll({ where: { batchId: batch.id } }),
    HarvestRecord.findAll({ where: { batchId: batch.id } }),
  ])
  const summaryMap = await getBatchSummaryMap([batch.id])
  const summary = summaryMap.get(String(batch.id))
  const [serializedBatch] = await serializeBatches([batch])

  const timeline = [
    ...farmingRecords.map((record) => ({
      source: 'farming',
      id: record.id,
      time: record.operationTime,
      type: record.type,
      operatorName: record.operatorName,
      content: record.content,
      material: record.material,
      dosage: record.dosage,
      remark: record.remark,
      sortTime: new Date(record.operationTime).getTime(),
    })),
    ...harvestRecords.map((record) => ({
      source: 'harvest',
      id: record.id,
      time: record.harvestDate,
      operatorName: record.operatorName,
      harvestArea: parseNullableNumber(record.harvestArea, '采收面积') || 0,
      yield: parseNullableNumber(record.yield, '产量') || 0,
      remark: record.remark,
      sortTime: Date.parse(`${record.harvestDate}T00:00:00+08:00`),
    })),
  ]

  timeline.sort((first, second) => {
    if (second.sortTime !== first.sortTime) return second.sortTime - first.sortTime
    if (first.source !== second.source) {
      return first.source === 'farming' ? -1 : 1
    }
    return Number(second.id) - Number(first.id)
  })
  for (const item of timeline) delete item.sortTime

  return {
    batch: serializedBatch,
    summary,
    timeline,
  }
}

module.exports = {
  listBatches,
  getBatch,
  createBatch,
  updateBatch,
  deleteBatch,
  traceBatch,
}

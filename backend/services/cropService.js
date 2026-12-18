const { Op } = require('sequelize')
const { Crop, CropCategory } = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const {
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeCrop } = require('../utils/serializers')

const CROP_REFERENCES = [
  { table: 'planting_plans', column: 'crop_id', label: '种植计划' },
  { table: 'planting_batches', column: 'crop_id', label: '种植批次' },
]

const cropCategoryInclude = {
  model: CropCategory,
  as: 'category',
  attributes: ['id', 'name'],
}

const RANGE_FIELDS = [
  ['suitableTempMin', 'suitableTempMax', '适宜温度'],
  ['suitableHumidityMin', 'suitableHumidityMax', '适宜湿度'],
  ['suitableLightMin', 'suitableLightMax', '适宜光照'],
]

async function getCropEntity(id) {
  const crop = await Crop.findByPk(id, { include: [cropCategoryInclude] })
  if (!crop) throw new AppError(40401, '作物不存在', 404)
  return crop
}

async function loadCategoryOrThrow(categoryId) {
  const category = await CropCategory.findByPk(categoryId)
  if (!category) {
    throw new AppError(40001, '所属作物分类不存在', 400)
  }
  return category
}

function validateRanges(values) {
  for (const [minField, maxField, label] of RANGE_FIELDS) {
    const min = values[minField]
    const max = values[maxField]
    if (min !== null && min !== undefined && max !== null && max !== undefined) {
      if (!(Number(min) < Number(max))) {
        throw new AppError(40001, `${label}下限必须小于上限`, 400)
      }
    }
  }
}

function parseGrowthCycle(value) {
  const number = parseNullableNumber(value, '生长周期')
  if (number === null) return null
  if (!Number.isInteger(number) || number < 1 || number > 36500) {
    throw new AppError(40001, '生长周期格式不正确', 400)
  }
  return number
}

async function listCrops(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  const keyword = normalizeOptionalString(query.keyword || query.name)
  if (keyword) {
    where[Op.or] = [
      { name: { [Op.like]: `%${keyword}%` } },
      { variety: { [Op.like]: `%${keyword}%` } },
    ]
  }
  if (query.categoryId) where.categoryId = query.categoryId
  if (query.status) where.status = query.status

  const result = await Crop.findAndCountAll({
    where,
    include: [cropCategoryInclude],
    distinct: true,
    limit,
    offset,
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  })

  return {
    list: result.rows.map(serializeCrop),
    total: result.count,
    page,
    pageSize,
  }
}

async function getCrop(id) {
  return serializeCrop(await getCropEntity(id))
}

async function createCrop(payload) {
  const categoryId = Number(payload.categoryId)
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new AppError(40001, '所属作物分类不存在', 400)
  }
  await loadCategoryOrThrow(categoryId)

  const name = normalizeRequiredString(payload.name)
  if (!name) throw new AppError(40001, '作物名称不能为空', 400)

  const data = {
    categoryId,
    name,
    variety: normalizeOptionalString(payload.variety),
    growthCycleDays: parseGrowthCycle(payload.growthCycleDays),
    suitableTempMin: parseNullableNumber(payload.suitableTempMin, '适宜温度下限'),
    suitableTempMax: parseNullableNumber(payload.suitableTempMax, '适宜温度上限'),
    suitableHumidityMin: parseNullableNumber(payload.suitableHumidityMin, '适宜湿度下限'),
    suitableHumidityMax: parseNullableNumber(payload.suitableHumidityMax, '适宜湿度上限'),
    suitableLightMin: parseNullableNumber(payload.suitableLightMin, '适宜光照下限'),
    suitableLightMax: parseNullableNumber(payload.suitableLightMax, '适宜光照上限'),
    requirements: normalizeOptionalString(payload.requirements),
    status: payload.status || 'active',
  }
  validateRanges(data)

  const crop = await Crop.create(data)
  return serializeCrop(await getCropEntity(crop.id))
}

async function updateCrop(id, payload) {
  const crop = await Crop.findByPk(id)
  if (!crop) throw new AppError(40401, '作物不存在', 404)
  const updates = {}

  if (payload.categoryId !== undefined) {
    const categoryId = Number(payload.categoryId)
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      throw new AppError(40001, '所属作物分类不存在', 400)
    }
    await loadCategoryOrThrow(categoryId)
    updates.categoryId = categoryId
  }
  if (payload.name !== undefined) {
    const name = normalizeRequiredString(payload.name)
    if (!name) throw new AppError(40001, '作物名称不能为空', 400)
    updates.name = name
  }
  if (payload.variety !== undefined) {
    updates.variety = normalizeOptionalString(payload.variety)
  }
  if (payload.growthCycleDays !== undefined) {
    updates.growthCycleDays = parseGrowthCycle(payload.growthCycleDays)
  }
  for (const [minField, maxField] of RANGE_FIELDS) {
    if (payload[minField] !== undefined) {
      updates[minField] = parseNullableNumber(payload[minField], minField)
    }
    if (payload[maxField] !== undefined) {
      updates[maxField] = parseNullableNumber(payload[maxField], maxField)
    }
  }
  if (payload.requirements !== undefined) {
    updates.requirements = normalizeOptionalString(payload.requirements)
  }
  if (payload.status !== undefined) {
    if (!['active', 'disabled'].includes(payload.status)) {
      throw new AppError(40001, '状态值不正确', 400)
    }
    updates.status = payload.status
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const merged = { ...crop.toJSON(), ...updates }
  validateRanges(merged)

  await crop.update(updates)
  return serializeCrop(await getCropEntity(crop.id))
}

async function deleteCrop(id) {
  const crop = await Crop.findByPk(id)
  if (!crop) throw new AppError(40401, '作物不存在', 404)
  const references = await findReferenceSources(crop.id, CROP_REFERENCES)
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该作物已被以下数据引用：${references.join('、')}，不能删除，可改为停用。`,
      409,
    )
  }

  const result = { id: crop.id, name: crop.name }
  await crop.destroy()
  return result
}

module.exports = {
  listCrops,
  getCrop,
  createCrop,
  updateCrop,
  deleteCrop,
}

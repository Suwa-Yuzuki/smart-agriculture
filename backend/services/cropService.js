const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  CropCategory,
  Crop,
  CropCondition,
  CropPlantingMethod,
  CropOperationTemplate,
  ClimateLocation,
  FarmingRecord,
} = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const { normalizeOptionalString } = require('../utils/validators')
const {
  parseId,
  parseEnumValue,
  parseStatus,
  toNumberOrNull,
  round2,
  iso,
  optionalText,
  requiredText,
  parseBooleanFlag,
} = require('./productionHelpers')

const MANUAL_REFERENCE_VERSION = 'manual:v2.0'

const CONDITION_DEFS = [
  { key: 'temperature', label: '温度', unit: '℃', numeric: true, sortOrder: 1 },
  { key: 'humidity', label: '湿度', unit: '%', numeric: true, sortOrder: 2 },
  { key: 'light', label: '光照', unit: 'lx', numeric: true, sortOrder: 3 },
  { key: 'water', label: '水分', unit: null, numeric: false, sortOrder: 4 },
  { key: 'soil', label: '土壤', unit: null, numeric: false, sortOrder: 5 },
  { key: 'nutrient', label: '养分', unit: null, numeric: false, sortOrder: 6 },
  { key: 'oxygen', label: '氧气', unit: '%', numeric: true, sortOrder: 7 },
  { key: 'co2', label: '二氧化碳', unit: 'ppm', numeric: true, sortOrder: 8 },
  { key: 'pressure', label: '气压', unit: 'kPa', numeric: true, sortOrder: 9 },
  { key: 'ph', label: 'pH', unit: null, numeric: true, sortOrder: 10 },
  { key: 'wind_speed', label: '风速', unit: 'm/s', numeric: true, sortOrder: 11 },
  { key: 'rainfall', label: '降雨量', unit: 'mm', numeric: true, sortOrder: 12 },
]
const CONDITION_MAP = Object.fromEntries(CONDITION_DEFS.map((def) => [def.key, def]))

const PLANTING_METHOD_LABELS = {
  open_field: '露天种植',
  protected_cultivation: '设施栽培',
  climate_controlled: '人工气候干预种植',
  hydroponics: '水培',
  aeroponics: '气雾栽培',
  substrate: '基质栽培',
}
const PLANTING_METHOD_CODES = Object.keys(PLANTING_METHOD_LABELS)
const OPERATION_TYPE_LABELS = {
  sowing: '播种/定植',
  fertilizing: '施肥',
  irrigation: '灌溉',
  weeding: '除草',
}
const OPERATION_TYPES = Object.keys(OPERATION_TYPE_LABELS)
const METHOD_SCOPES = ['general', 'city']

function normalizeReferenceVersion(value) {
  const text = normalizeOptionalString(value)
  if (!text) return MANUAL_REFERENCE_VERSION
  if (text.length > 20) {
    throw new AppError(40001, '参考版本不能超过 20 个字符', 400)
  }
  return text
}

function parseSortNo(value, fallback = 0) {
  if (value === undefined) return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0 || number > 4294967295) {
    throw new AppError(40001, '排序号必须为非负整数', 400)
  }
  return number
}

function serializeCategory(category, cropCount) {
  if (!category) return null
  const plain = category.toJSON ? category.toJSON() : category
  const result = {
    id: plain.id,
    name: plain.name,
    description: plain.description,
    sortNo: Number(plain.sortNo || 0),
    status: plain.status,
    referenceVersion: plain.referenceVersion,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
  if (cropCount !== undefined) result.cropCount = Number(cropCount || 0)
  return result
}

function serializeCondition(row) {
  const plain = row.toJSON ? row.toJSON() : row
  const def = CONDITION_MAP[plain.conditionKey]
  return {
    id: plain.id,
    cropId: plain.cropId,
    conditionKey: plain.conditionKey,
    label: plain.label,
    rawValue: plain.rawValue,
    minValue: toNumberOrNull(plain.minValue),
    maxValue: toNumberOrNull(plain.maxValue),
    unit: plain.unit,
    sortOrder: Number(plain.sortOrder || 0),
    numeric: Boolean(def?.numeric),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeMethod(row, climateLocationName) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    cropId: plain.cropId,
    methodCode: plain.methodCode,
    methodLabel: PLANTING_METHOD_LABELS[plain.methodCode] || plain.methodCode,
    scope: plain.scope,
    climateLocationId: plain.climateLocationId ?? null,
    climateLocationName: climateLocationName || null,
    rank: Number(plain.rank || 0),
    isRecommended: Boolean(plain.isRecommended),
    createdAt: iso(plain.createdAt),
  }
}

function serializeTemplate(row) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    cropId: plain.cropId,
    operationType: plain.operationType,
    operationTypeLabel: OPERATION_TYPE_LABELS[plain.operationType] || plain.operationType,
    dayOffset: Number(plain.dayOffset || 0),
    sequenceNo: Number(plain.sequenceNo || 0),
    content: plain.content,
    material: plain.material,
    amountPerMu: toNumberOrNull(plain.amountPerMu),
    amountUnit: plain.amountUnit,
    referenceVersion: plain.referenceVersion,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeCrop(crop, categoryName) {
  if (!crop) return null
  const plain = crop.toJSON ? crop.toJSON() : crop
  return {
    id: plain.id,
    categoryId: plain.categoryId,
    categoryName: categoryName || null,
    name: plain.name,
    variety: plain.variety,
    growthCycleDays: plain.growthCycleDays === null || plain.growthCycleDays === undefined
      ? null
      : Number(plain.growthCycleDays),
    yieldMean: toNumberOrNull(plain.yieldMean),
    yieldMin: toNumberOrNull(plain.yieldMin),
    yieldMax: toNumberOrNull(plain.yieldMax),
    requirements: plain.requirements,
    status: plain.status,
    referenceVersion: plain.referenceVersion,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function emptyPage(page, pageSize) {
  return { list: [], total: 0, page, pageSize }
}

/* ------------------------------------------------------------------ */
/* 作物分类                                                            */
/* ------------------------------------------------------------------ */

async function getCropCountsByCategory() {
  const rows = await sequelize.query(
    'SELECT category_id, COUNT(*) AS total FROM crops GROUP BY category_id',
    { type: QueryTypes.SELECT },
  )
  return new Map(rows.map((row) => [String(row.category_id), Number(row.total)]))
}

async function listCropCategories(query = {}) {
  const where = {}
  const keyword = normalizeOptionalString(query.keyword)
  if (keyword) {
    if (keyword.length > 50) throw new AppError(40001, '搜索关键字不能超过 50 个字符', 400)
    where.name = { [Op.like]: `%${keyword}%` }
  }
  if (query.status !== undefined && query.status !== '') {
    where.status = parseEnumValue(query.status, ['active', 'disabled'], '状态')
  }

  const order = [
    ['sortNo', 'ASC'],
    ['id', 'ASC'],
  ]
  const counts = await getCropCountsByCategory()
  const paginated = query.page !== undefined || query.pageSize !== undefined
  if (!paginated) {
    const categories = await CropCategory.findAll({ where, order })
    return {
      list: categories.map((category) => serializeCategory(category, counts.get(String(category.id)) || 0)),
      total: categories.length,
    }
  }

  const { page, pageSize, offset, limit } = parsePagination(query)
  const result = await CropCategory.findAndCountAll({ where, order, limit, offset })
  return {
    list: result.rows.map((category) => serializeCategory(category, counts.get(String(category.id)) || 0)),
    total: result.count,
    page,
    pageSize,
  }
}

async function loadCategoryOrThrow(id) {
  const categoryId = parseId(id, '作物分类')
  const category = await CropCategory.findByPk(categoryId)
  if (!category) throw new AppError(40401, '作物分类不存在', 404)
  return category
}

async function buildCategoryData(payload, { requireName }) {
  const data = {}
  if (payload.name !== undefined || requireName) {
    data.name = requiredText(payload.name, '分类名称', 50)
  }
  if (payload.description !== undefined) {
    data.description = optionalText(payload.description, '分类说明', 255)
  }
  if (payload.sortNo !== undefined) {
    data.sortNo = parseSortNo(payload.sortNo)
  }
  if (payload.status !== undefined) {
    data.status = parseStatus(payload.status)
  }
  if (payload.referenceVersion !== undefined) {
    data.referenceVersion = normalizeReferenceVersion(payload.referenceVersion)
  }
  return data
}

async function createCropCategory(payload = {}) {
  const data = await buildCategoryData(payload, { requireName: true })
  data.description = data.description ?? null
  data.sortNo = data.sortNo ?? 0
  data.status = data.status ?? 'active'
  data.referenceVersion = data.referenceVersion ?? MANUAL_REFERENCE_VERSION

  const duplicate = await CropCategory.findOne({ where: { name: data.name } })
  if (duplicate) throw new AppError(40901, '作物分类名称已存在', 409)

  try {
    const category = await CropCategory.create(data)
    return serializeCategory(category, 0)
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '作物分类名称已存在', 409)
    }
    throw error
  }
}

async function updateCropCategory(id, payload = {}) {
  const category = await loadCategoryOrThrow(id)
  const recognized = ['name', 'description', 'sortNo', 'status', 'referenceVersion']
  if (!recognized.some((key) => payload[key] !== undefined)) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }
  const data = await buildCategoryData(payload, { requireName: false })
  data.referenceVersion = data.referenceVersion ?? MANUAL_REFERENCE_VERSION

  if (data.name && data.name !== category.name) {
    const duplicate = await CropCategory.findOne({
      where: { name: data.name, id: { [Op.ne]: category.id } },
    })
    if (duplicate) throw new AppError(40901, '作物分类名称已存在', 409)
  }

  try {
    await category.update(data)
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '作物分类名称已存在', 409)
    }
    throw error
  }
  const cropCount = await Crop.count({ where: { categoryId: category.id } })
  return serializeCategory(category, cropCount)
}

async function deleteCropCategory(id) {
  const category = await loadCategoryOrThrow(id)
  const references = await findReferenceSources(category.id, [
    { table: 'crops', column: 'category_id', label: '作物档案' },
  ])
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该作物分类已被以下数据引用：${references.join('、')}，不能删除，可改为停用。`,
      409,
    )
  }
  const result = { id: category.id, name: category.name }
  await category.destroy()
  return result
}

/* ------------------------------------------------------------------ */
/* 作物档案                                                            */
/* ------------------------------------------------------------------ */

async function listCrops(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.categoryId !== undefined && query.categoryId !== '') {
    where.categoryId = parseId(query.categoryId, '作物分类')
  }
  const keyword = normalizeOptionalString(query.keyword)
  if (keyword) {
    if (keyword.length > 50) throw new AppError(40001, '搜索关键字不能超过 50 个字符', 400)
    where[Op.or] = [
      { name: { [Op.like]: `%${keyword}%` } },
      { variety: { [Op.like]: `%${keyword}%` } },
    ]
  }
  if (query.status !== undefined && query.status !== '') {
    where.status = parseEnumValue(query.status, ['active', 'disabled'], '状态')
  }

  const result = await Crop.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  const categoryIds = [...new Set(result.rows.map((row) => row.categoryId).filter(Boolean))]
  const categories = categoryIds.length
    ? await CropCategory.findAll({ where: { id: { [Op.in]: categoryIds } }, attributes: ['id', 'name'] })
    : []
  const categoryMap = new Map(categories.map((category) => [String(category.id), category.name]))
  return {
    list: result.rows.map((crop) => serializeCrop(crop, categoryMap.get(String(crop.categoryId)))),
    total: result.count,
    page,
    pageSize,
  }
}

async function loadCropOrThrow(id) {
  const cropId = parseId(id, '作物')
  const crop = await Crop.findByPk(cropId)
  if (!crop) throw new AppError(40401, '作物不存在', 404)
  return crop
}

async function loadConditions(cropId) {
  const rows = await CropCondition.findAll({
    where: { cropId },
    order: [
      ['sortOrder', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  return rows.map(serializeCondition)
}

async function loadMethods(cropId) {
  const rows = await CropPlantingMethod.findAll({
    where: { cropId },
    order: [
      ['rank', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  const locationIds = [...new Set(rows.map((row) => row.climateLocationId).filter(Boolean))]
  const locations = locationIds.length
    ? await ClimateLocation.findAll({ where: { id: { [Op.in]: locationIds } }, attributes: ['id', 'name'] })
    : []
  const locationMap = new Map(locations.map((location) => [String(location.id), location.name]))
  return rows.map((row) => serializeMethod(row, locationMap.get(String(row.climateLocationId))))
}

async function getCrop(id) {
  const crop = await loadCropOrThrow(id)
  const [category, conditions, methods] = await Promise.all([
    CropCategory.findByPk(crop.categoryId),
    loadConditions(crop.id),
    loadMethods(crop.id),
  ])
  return {
    ...serializeCrop(crop, category?.name || null),
    category: category
      ? { id: category.id, name: category.name, status: category.status }
      : null,
    conditions,
    plantingMethods: methods,
  }
}

async function listCropOperationTemplates(cropId, query = {}) {
  const crop = await loadCropOrThrow(cropId)
  const where = { cropId: crop.id }
  if (query.operationType !== undefined && query.operationType !== '') {
    where.operationType = parseEnumValue(query.operationType, OPERATION_TYPES, '农事类型')
  }
  const rows = await CropOperationTemplate.findAll({
    where,
    order: [
      ['dayOffset', 'ASC'],
      ['sequenceNo', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  return {
    list: rows.map(serializeTemplate),
    total: rows.length,
  }
}

/* -------------------------- 适种条件与方式 -------------------------- */

function normalizeConditionItems(input) {
  if (input === undefined) return null
  let items
  if (Array.isArray(input)) {
    items = input
  } else if (input && typeof input === 'object') {
    items = Object.keys(input).map((key) => {
      const value = input[key]
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return { conditionKey: key, ...value }
      }
      return { conditionKey: key, rawValue: value }
    })
  } else {
    throw new AppError(40001, '适种条件格式不正确', 400)
  }

  const seen = new Set()
  return items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new AppError(40001, '适种条件格式不正确', 400)
    }
    const key = item.conditionKey !== undefined ? item.conditionKey : item.key
    const def = CONDITION_MAP[key]
    if (!def) throw new AppError(40001, `适种条件键值不正确：${key}`, 400)
    if (seen.has(key)) throw new AppError(40001, `适种条件重复：${def.label}`, 400)
    seen.add(key)

    const fields = {}
    if (item.label !== undefined) {
      fields.label = requiredText(item.label, `${def.label}名称`, 30)
    }
    if (item.unit !== undefined) {
      fields.unit = optionalText(item.unit, `${def.label}单位`, 20)
    }
    if (item.minValue !== undefined) {
      const value = parseNullableNumber(item.minValue, `${def.label}下限`)
      if (value !== null) {
        if (!def.numeric) {
          throw new AppError(40001, `${def.label}为文字型条件，不支持设置数值下限`, 400)
        }
        fields.minValue = round2(value)
      } else if (def.numeric) {
        fields.minValue = null
      }
    }
    if (item.maxValue !== undefined) {
      const value = parseNullableNumber(item.maxValue, `${def.label}上限`)
      if (value !== null) {
        if (!def.numeric) {
          throw new AppError(40001, `${def.label}为文字型条件，不支持设置数值上限`, 400)
        }
        fields.maxValue = round2(value)
      } else if (def.numeric) {
        fields.maxValue = null
      }
    }
    if (item.rawValue !== undefined) {
      fields.rawValue = optionalText(item.rawValue, `${def.label}原始值`, 255)
    }
    return { conditionKey: key, fields }
  })
}

function validateConditionRange(def, minValue, maxValue) {
  if (minValue !== null && minValue !== undefined && maxValue !== null && maxValue !== undefined) {
    if (!(Number(minValue) < Number(maxValue))) {
      throw new AppError(40001, `${def.label}下限必须小于上限`, 400)
    }
  }
}

function defaultConditionRow(cropId, def) {
  return {
    cropId,
    conditionKey: def.key,
    label: def.label,
    rawValue: null,
    minValue: null,
    maxValue: null,
    unit: def.unit,
    sortOrder: def.sortOrder,
  }
}

async function ensureConditionRows(cropId, transaction) {
  const existing = await CropCondition.findAll({ where: { cropId }, transaction })
  const map = new Map(existing.map((row) => [row.conditionKey, row]))
  for (const def of CONDITION_DEFS) {
    if (map.has(def.key)) continue
    const row = await CropCondition.create(defaultConditionRow(cropId, def), { transaction })
    map.set(def.key, row)
  }
  return map
}

async function applyConditionUpdates(cropId, normalizedItems, { transaction, ensureRows = true } = {}) {
  let rowMap = await ensureConditionRows(cropId, transaction)
  if (!ensureRows) {
    rowMap = new Map(
      (await CropCondition.findAll({ where: { cropId }, transaction })).map((row) => [row.conditionKey, row]),
    )
  }
  for (const { conditionKey, fields } of normalizedItems) {
    const def = CONDITION_MAP[conditionKey]
    const row = rowMap.get(conditionKey)
    const updates = { ...fields }
    if (def.numeric) {
      // 显式传入 null 表示清空该边界，不能用 ?? 回退到旧值后再校验
      const nextMin = Object.prototype.hasOwnProperty.call(updates, 'minValue')
        ? updates.minValue
        : toNumberOrNull(row.minValue)
      const nextMax = Object.prototype.hasOwnProperty.call(updates, 'maxValue')
        ? updates.maxValue
        : toNumberOrNull(row.maxValue)
      validateConditionRange(def, nextMin, nextMax)
    } else {
      delete updates.minValue
      delete updates.maxValue
    }
    if (Object.keys(updates).length > 0) {
      await row.update(updates, { transaction })
    }
  }
}

async function createCrop(payload = {}) {
  const categoryId = parseId(payload.categoryId, '所属作物分类')
  const category = await CropCategory.findByPk(categoryId)
  if (!category) throw new AppError(40001, '所属作物分类不存在', 400)

  const name = requiredText(payload.name, '作物名称', 100)
  const variety = optionalText(payload.variety, '品种/类型', 100)
  const growthCycleDays = parseId(payload.growthCycleDays, '生长周期')
  if (growthCycleDays > 36500) throw new AppError(40001, '生长周期格式不正确', 400)

  function parseYield(value, label, required) {
    if (value === undefined || value === null || value === '') {
      if (required) throw new AppError(40001, `${label}不能为空`, 400)
      return null
    }
    const number = parseNullableNumber(value, label)
    if (number < 0) throw new AppError(40001, `${label}不能小于 0`, 400)
    return round2(number)
  }

  const yieldMean = parseYield(payload.yieldMean, '预计亩产均值', true)
  let yieldMin = parseYield(payload.yieldMin, '预计亩产最低值', false)
  let yieldMax = parseYield(payload.yieldMax, '预计亩产最高值', false)
  if (yieldMin !== null && yieldMax !== null && yieldMin > yieldMax) {
    throw new AppError(40001, '预计亩产最低值不能大于最高值', 400)
  }
  const requirements = optionalText(payload.requirements, '种植要求', 5000)
  const status = parseStatus(payload.status)
  const referenceVersion = normalizeReferenceVersion(payload.referenceVersion)

  const normalizedConditions = normalizeConditionItems(payload.conditions)
  const conditionItems = normalizedConditions || []
  for (const item of conditionItems) {
    if (CONDITION_MAP[item.conditionKey].numeric) {
      validateConditionRange(CONDITION_MAP[item.conditionKey], item.fields.minValue, item.fields.maxValue)
    }
  }
  const normalizedMethods = await normalizeMethods(payload.plantingMethods)

  let crop
  try {
    crop = await sequelize.transaction(async (transaction) => {
      const row = await Crop.create(
        {
          categoryId,
          name,
          variety,
          growthCycleDays,
          yieldMean,
          yieldMin,
          yieldMax,
          requirements,
          status,
          referenceVersion,
        },
        { transaction },
      )
      const byKey = new Map(conditionItems.map((item) => [item.conditionKey, item.fields]))
      const rows = CONDITION_DEFS.map((def) => ({
        ...defaultConditionRow(row.id, def),
        ...(byKey.get(def.key) || {}),
      }))
      await CropCondition.bulkCreate(rows, { transaction })
      if (normalizedMethods) {
        await CropPlantingMethod.bulkCreate(
          normalizedMethods.map((method) => ({ ...method, cropId: row.id })),
          { transaction },
        )
      }
      return row
    })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '作物档案已存在或数据重复', 409)
    }
    throw error
  }
  return getCrop(crop.id)
}

async function normalizeMethods(input, { transaction } = {}) {
  if (input === undefined) return null
  if (!Array.isArray(input)) throw new AppError(40001, '种植方式推荐格式不正确', 400)
  const seen = new Set()
  const normalized = input.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new AppError(40001, '种植方式推荐格式不正确', 400)
    }
    const methodCode = parseEnumValue(item.methodCode, PLANTING_METHOD_CODES, '种植方式')
    const hasLocation = item.climateLocationId !== undefined && item.climateLocationId !== null && item.climateLocationId !== ''
    const scope = parseEnumValue(
      item.scope,
      METHOD_SCOPES,
      '种植方式适用范围',
      hasLocation ? 'city' : 'general',
    )
    let climateLocationId = null
    if (scope === 'city') {
      climateLocationId = parseId(item.climateLocationId, '气候场景')
    } else if (hasLocation) {
      throw new AppError(40001, '通用种植方式推荐不能指定气候场景', 400)
    }
    const key = `${methodCode}:${scope}:${climateLocationId || 0}`
    if (seen.has(key)) throw new AppError(40001, '种植方式推荐存在重复记录', 400)
    seen.add(key)
    const rank = item.rank === undefined ? 0 : Number(item.rank)
    if (!Number.isInteger(rank) || rank < 0 || rank > 65535) {
      throw new AppError(40001, '种植方式推荐排序必须为非负整数', 400)
    }
    const isRecommended = item.isRecommended === undefined
      ? true
      : parseBooleanFlag(item.isRecommended, '是否推荐')
    return { methodCode, scope, climateLocationId, rank, isRecommended }
  })

  const locationIds = [...new Set(normalized.map((item) => item.climateLocationId).filter(Boolean))]
  if (locationIds.length > 0) {
    const locations = await ClimateLocation.findAll({
      where: { id: { [Op.in]: locationIds } },
      attributes: ['id', 'isBuiltin'],
      transaction,
    })
    const map = new Map(locations.map((location) => [String(location.id), location]))
    for (const item of normalized) {
      if (!item.climateLocationId) continue
      const location = map.get(String(item.climateLocationId))
      if (!location) throw new AppError(40001, '种植方式推荐引用的气候场景不存在', 400)
      if (!location.isBuiltin) {
        throw new AppError(40001, '城市推荐只能引用内置城市气候场景', 400)
      }
    }
  }
  return normalized
}

async function updateCrop(id, payload = {}) {
  const crop = await loadCropOrThrow(id)
  const recognized = [
    'categoryId',
    'name',
    'variety',
    'growthCycleDays',
    'yieldMean',
    'yieldMin',
    'yieldMax',
    'requirements',
    'status',
    'referenceVersion',
    'conditions',
    'plantingMethods',
  ]
  if (!recognized.some((key) => payload[key] !== undefined)) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const updates = {}
  if (payload.categoryId !== undefined) {
    const categoryId = parseId(payload.categoryId, '所属作物分类')
    const category = await CropCategory.findByPk(categoryId)
    if (!category) throw new AppError(40001, '所属作物分类不存在', 400)
    updates.categoryId = categoryId
  }
  if (payload.name !== undefined) {
    updates.name = requiredText(payload.name, '作物名称', 100)
  }
  if (payload.variety !== undefined) {
    updates.variety = optionalText(payload.variety, '品种/类型', 100)
  }
  if (payload.growthCycleDays !== undefined) {
    const days = parseId(payload.growthCycleDays, '生长周期')
    if (days > 36500) throw new AppError(40001, '生长周期格式不正确', 400)
    updates.growthCycleDays = days
  }

  function parseYield(value, label, required) {
    if (value === undefined || value === null || value === '') {
      if (required) throw new AppError(40001, `${label}不能为空`, 400)
      return null
    }
    const number = parseNullableNumber(value, label)
    if (number < 0) throw new AppError(40001, `${label}不能小于 0`, 400)
    return round2(number)
  }

  if (payload.yieldMean !== undefined) {
    updates.yieldMean = parseYield(payload.yieldMean, '预计亩产均值', true)
  }
  if (payload.yieldMin !== undefined) {
    updates.yieldMin = parseYield(payload.yieldMin, '预计亩产最低值', false)
  }
  if (payload.yieldMax !== undefined) {
    updates.yieldMax = parseYield(payload.yieldMax, '预计亩产最高值', false)
  }
  const mergedYieldMin = updates.yieldMin !== undefined ? updates.yieldMin : toNumberOrNull(crop.yieldMin)
  const mergedYieldMax = updates.yieldMax !== undefined ? updates.yieldMax : toNumberOrNull(crop.yieldMax)
  if (mergedYieldMin !== null && mergedYieldMax !== null && mergedYieldMin > mergedYieldMax) {
    throw new AppError(40001, '预计亩产最低值不能大于最高值', 400)
  }
  if (payload.requirements !== undefined) {
    updates.requirements = optionalText(payload.requirements, '种植要求', 5000)
  }
  if (payload.status !== undefined) {
    updates.status = parseStatus(payload.status)
  }
  updates.referenceVersion = normalizeReferenceVersion(payload.referenceVersion)

  const normalizedConditions = normalizeConditionItems(payload.conditions)
  if (normalizedConditions) {
    for (const item of normalizedConditions) {
      if (CONDITION_MAP[item.conditionKey].numeric) {
        validateConditionRange(CONDITION_MAP[item.conditionKey], item.fields.minValue, item.fields.maxValue)
      }
    }
  }
  const normalizedMethods = await normalizeMethods(payload.plantingMethods)

  try {
    await sequelize.transaction(async (transaction) => {
      await crop.update(updates, { transaction })
      if (normalizedConditions) {
        await applyConditionUpdates(crop.id, normalizedConditions, { transaction })
      }
      if (normalizedMethods) {
        await CropPlantingMethod.destroy({ where: { cropId: crop.id }, transaction })
        if (normalizedMethods.length > 0) {
          await CropPlantingMethod.bulkCreate(
            normalizedMethods.map((method) => ({ ...method, cropId: crop.id })),
            { transaction },
          )
        }
      }
    })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '作物档案已存在或数据重复', 409)
    }
    throw error
  }
  return getCrop(crop.id)
}

async function updateCropConditions(id, payload = {}) {
  const crop = await loadCropOrThrow(id)
  const input = payload.conditions !== undefined ? payload.conditions : payload
  const normalized = normalizeConditionItems(input)
  if (!normalized || normalized.length === 0) {
    throw new AppError(40001, '请提供需要更新的适种条件', 400)
  }
  const referenceVersion = normalizeReferenceVersion(payload.referenceVersion)
  await sequelize.transaction(async (transaction) => {
    await applyConditionUpdates(crop.id, normalized, { transaction })
    await crop.update({ referenceVersion }, { transaction })
  })
  return {
    cropId: crop.id,
    referenceVersion,
    conditions: await loadConditions(crop.id),
  }
}

async function resetCropConditions(id) {
  const crop = await loadCropOrThrow(id)
  const referenceVersion = normalizeReferenceVersion(null)
  await sequelize.transaction(async (transaction) => {
    const rowMap = await ensureConditionRows(crop.id, transaction)
    for (const def of CONDITION_DEFS) {
      const row = rowMap.get(def.key)
      await row.update({ rawValue: null, minValue: null, maxValue: null }, { transaction })
    }
    await crop.update({ referenceVersion }, { transaction })
  })
  return {
    cropId: crop.id,
    referenceVersion,
    conditions: await loadConditions(crop.id),
  }
}

async function deleteCrop(id) {
  const crop = await loadCropOrThrow(id)
  const references = await findReferenceSources(crop.id, [
    { table: 'farm_regions', column: 'crop_id', label: '农场区域' },
    { table: 'farm_config_regions', column: 'crop_id', label: '配置版本区域快照' },
    { table: 'planting_batches', column: 'crop_id', label: '种植批次' },
  ])
  const templates = await CropOperationTemplate.findAll({
    where: { cropId: crop.id },
    attributes: ['id'],
  })
  if (templates.length > 0) {
    const used = await FarmingRecord.count({
      where: { sourceTemplateId: { [Op.in]: templates.map((template) => template.id) } },
    })
    if (used > 0) references.push('农事记录（来源模板）')
  }
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该作物已被以下数据引用：${references.join('、')}，不能删除，可改为停用。`,
      409,
    )
  }
  const result = { id: crop.id, name: crop.name }
  await sequelize.transaction(async (transaction) => {
    await CropCondition.destroy({ where: { cropId: crop.id }, transaction })
    await CropPlantingMethod.destroy({ where: { cropId: crop.id }, transaction })
    await CropOperationTemplate.destroy({ where: { cropId: crop.id }, transaction })
    await crop.destroy({ transaction })
  })
  return result
}

module.exports = {
  CONDITION_DEFS,
  PLANTING_METHOD_LABELS,
  OPERATION_TYPE_LABELS,
  OPERATION_TYPES,
  listCropCategories,
  createCropCategory,
  updateCropCategory,
  deleteCropCategory,
  listCrops,
  getCrop,
  createCrop,
  updateCrop,
  deleteCrop,
  listCropOperationTemplates,
  updateCropConditions,
  resetCropConditions,
}

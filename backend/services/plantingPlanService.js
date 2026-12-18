const { Op } = require('sequelize')
const { Crop, Farm, FarmArea, PlantingPlan } = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber, parsePositiveNumber } = require('../utils/numbers')
const {
  isDateOnlyString,
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializePlantingPlan } = require('../utils/serializers')

const PLAN_STATUSES = ['planned', 'in_progress', 'completed', 'cancelled']

const planIncludes = [
  { model: Crop, as: 'crop', attributes: ['id', 'name'] },
  { model: Farm, as: 'farm', attributes: ['id', 'name', 'status'] },
  { model: FarmArea, as: 'farmArea', attributes: ['id', 'name', 'farmId', 'status'] },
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

function normalizePlanStatus(value, fallback) {
  const status = value === undefined ? fallback : value
  if (!PLAN_STATUSES.includes(status)) {
    throw new AppError(40001, '计划状态值不正确', 400)
  }
  return status
}

function validateDateRange(startDate, endDate) {
  if (endDate < startDate) {
    throw new AppError(40001, '计划开始日期不能晚于结束日期', 400)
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

async function loadPlanEntity(id) {
  const plan = await PlantingPlan.findByPk(id, { include: planIncludes })
  if (!plan) throw new AppError(40401, '种植计划不存在', 404)
  return plan
}

async function listPlans(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  const keyword = normalizeOptionalString(query.keyword || query.name)
  if (keyword) where.name = { [Op.like]: `%${keyword}%` }
  if (query.cropId) where.cropId = query.cropId
  if (query.farmId) where.farmId = query.farmId
  if (query.status) where.status = query.status

  const result = await PlantingPlan.findAndCountAll({
    where,
    include: planIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['startDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })

  return {
    list: result.rows.map(serializePlantingPlan),
    total: result.count,
    page,
    pageSize,
  }
}

async function getPlan(id) {
  return serializePlantingPlan(await loadPlanEntity(id))
}

async function createPlan(payload, createdBy) {
  const name = normalizeRequiredString(payload.name)
  if (!name) throw new AppError(40001, '计划名称不能为空', 400)
  const cropId = parseId(payload.cropId, '作物')
  const farmId = parseId(payload.farmId, '农场')
  const areaId = parseNullableId(payload.areaId, '区域')
  const plannedArea = parsePositiveNumber(payload.plannedArea, '计划面积')
  const startDate = parseDateOnly(payload.startDate, '计划开始日期')
  const endDate = parseDateOnly(payload.endDate, '计划结束日期')
  const status = normalizePlanStatus(payload.status, 'planned')

  validateDateRange(startDate, endDate)
  await validateReferences(cropId, farmId, areaId)

  const plan = await PlantingPlan.create({
    name,
    cropId,
    farmId,
    areaId,
    plannedArea,
    startDate,
    endDate,
    managerName: normalizeOptionalString(payload.managerName),
    status,
    remark: normalizeOptionalString(payload.remark),
    createdBy: createdBy || null,
  })
  return serializePlantingPlan(await loadPlanEntity(plan.id))
}

async function updatePlan(id, payload) {
  const plan = await loadPlanEntity(id)
  const updates = {}

  if (payload.name !== undefined) {
    const name = normalizeRequiredString(payload.name)
    if (!name) throw new AppError(40001, '计划名称不能为空', 400)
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
  if (payload.plannedArea !== undefined) {
    updates.plannedArea = parsePositiveNumber(payload.plannedArea, '计划面积')
  }
  if (payload.startDate !== undefined) {
    updates.startDate = parseDateOnly(payload.startDate, '计划开始日期')
  }
  if (payload.endDate !== undefined) {
    updates.endDate = parseDateOnly(payload.endDate, '计划结束日期')
  }
  if (payload.managerName !== undefined) {
    updates.managerName = normalizeOptionalString(payload.managerName)
  }
  if (payload.status !== undefined) {
    updates.status = normalizePlanStatus(payload.status)
  }
  if (payload.remark !== undefined) {
    updates.remark = normalizeOptionalString(payload.remark)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const merged = {
    cropId: updates.cropId !== undefined ? updates.cropId : plan.cropId,
    farmId: updates.farmId !== undefined ? updates.farmId : plan.farmId,
    areaId: updates.areaId !== undefined ? updates.areaId : plan.areaId,
    startDate: updates.startDate !== undefined ? updates.startDate : plan.startDate,
    endDate: updates.endDate !== undefined ? updates.endDate : plan.endDate,
  }
  validateDateRange(merged.startDate, merged.endDate)
  await validateReferences(merged.cropId, merged.farmId, merged.areaId)

  await plan.update(updates)
  return serializePlantingPlan(await loadPlanEntity(plan.id))
}

async function deletePlan(id) {
  const plan = await loadPlanEntity(id)
  const result = { id: plan.id, name: plan.name }
  await plan.destroy()
  return result
}

module.exports = {
  listPlans,
  getPlan,
  createPlan,
  updatePlan,
  deletePlan,
}

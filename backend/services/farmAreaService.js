const { Op } = require('sequelize')
const { Farm, FarmArea } = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePositiveNumber } = require('../utils/numbers')
const {
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeFarmArea } = require('../utils/serializers')

const AREA_REFERENCES = [
  { table: 'devices', column: 'area_id', label: '设备' },
  { table: 'environment_thresholds', column: 'area_id', label: '环境阈值' },
  { table: 'planting_plans', column: 'area_id', label: '种植计划' },
  { table: 'planting_batches', column: 'area_id', label: '种植批次' },
  { table: 'environment_data', column: 'area_id', label: '环境数据' },
  { table: 'warning_records', column: 'area_id', label: '预警记录' },
]

const farmInclude = {
  model: Farm,
  as: 'farm',
  attributes: ['id', 'name', 'status'],
}

function normalizeStatus(status) {
  if (status === undefined) return undefined
  if (!['active', 'disabled'].includes(status)) {
    throw new AppError(40001, '状态值不正确', 400)
  }
  return status
}

function normalizeRequiredText(value, label) {
  const text = normalizeRequiredString(value)
  if (!text) throw new AppError(40001, `${label}不能为空`, 400)
  return text
}

async function findFarmOrThrow(id) {
  const farm = await Farm.findByPk(id)
  if (!farm) throw new AppError(40001, '所属农场不存在', 400)
  return farm
}

async function findAreaOrThrow(id) {
  const area = await FarmArea.findByPk(id)
  if (!area) throw new AppError(40401, '区域不存在', 404)
  return area
}

async function getFarmAreaEntity(id) {
  const area = await FarmArea.findByPk(id, { include: [farmInclude] })
  if (!area) throw new AppError(40401, '区域不存在', 404)
  return area
}

async function listFarmAreas(query = {}) {
  const where = {}
  if (query.farmId) where.farmId = query.farmId
  if (query.status) where.status = query.status

  const areas = await FarmArea.findAll({
    where,
    include: [farmInclude],
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  return { list: areas.map(serializeFarmArea) }
}

async function getFarmArea(id) {
  return serializeFarmArea(await getFarmAreaEntity(id))
}

async function createFarmArea(payload) {
  const farmId = Number(payload.farmId)
  await findFarmOrThrow(farmId)
  const name = normalizeRequiredText(payload.name, '区域名称')
  const area = parsePositiveNumber(payload.area, '区域面积')

  const duplicate = await FarmArea.findOne({ where: { farmId, name } })
  if (duplicate) {
    throw new AppError(40901, '同一农场下已存在同名区域', 409)
  }

  const created = await FarmArea.create({
    farmId,
    name,
    area,
    location: normalizeOptionalString(payload.location),
    description: normalizeOptionalString(payload.description),
    status: payload.status || 'active',
  })

  return serializeFarmArea(await getFarmAreaEntity(created.id))
}

async function updateFarmArea(id, payload) {
  const area = await findAreaOrThrow(id)
  const updates = {}

  if (payload.farmId !== undefined) {
    const farmId = Number(payload.farmId)
    await findFarmOrThrow(farmId)
    updates.farmId = farmId
  }
  if (payload.name !== undefined) {
    updates.name = normalizeRequiredText(payload.name, '区域名称')
  }
  if (payload.area !== undefined) {
    updates.area = parsePositiveNumber(payload.area, '区域面积')
  }
  if (payload.location !== undefined) {
    updates.location = normalizeOptionalString(payload.location)
  }
  if (payload.description !== undefined) {
    updates.description = normalizeOptionalString(payload.description)
  }
  if (payload.status !== undefined) {
    updates.status = normalizeStatus(payload.status)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const targetFarmId = updates.farmId !== undefined ? updates.farmId : area.farmId
  const targetName = updates.name !== undefined ? updates.name : area.name
  const duplicate = await FarmArea.findOne({
    where: {
      farmId: targetFarmId,
      name: targetName,
      id: { [Op.ne]: area.id },
    },
  })
  if (duplicate) {
    throw new AppError(40901, '同一农场下已存在同名区域', 409)
  }

  await area.update(updates)
  return serializeFarmArea(await getFarmAreaEntity(area.id))
}

async function deleteFarmArea(id) {
  const area = await findAreaOrThrow(id)
  const references = await findReferenceSources(area.id, AREA_REFERENCES)
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该区域已被以下数据引用：${references.join('、')}，不能删除，可改为停用。`,
      409,
    )
  }

  const result = { id: area.id, name: area.name }
  await area.destroy()
  return result
}

module.exports = {
  listFarmAreas,
  getFarmArea,
  createFarmArea,
  updateFarmArea,
  deleteFarmArea,
}

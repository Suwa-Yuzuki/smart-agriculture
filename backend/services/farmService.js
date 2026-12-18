const { Op } = require('sequelize')
const { Farm, FarmArea } = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { parsePositiveNumber } = require('../utils/numbers')
const {
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeFarm, serializeFarmArea } = require('../utils/serializers')

const FARM_REFERENCES = [
  { table: 'farm_areas', column: 'farm_id', label: '农场区域' },
  { table: 'devices', column: 'farm_id', label: '设备' },
  { table: 'environment_thresholds', column: 'farm_id', label: '环境阈值' },
  { table: 'planting_plans', column: 'farm_id', label: '种植计划' },
  { table: 'planting_batches', column: 'farm_id', label: '种植批次' },
  { table: 'environment_data', column: 'farm_id', label: '环境数据' },
  { table: 'warning_records', column: 'farm_id', label: '预警记录' },
]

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

function normalizeFarmPayload(payload, { requireCore = false } = {}) {
  const updates = {}

  if (payload.name !== undefined) {
    updates.name = normalizeRequiredText(payload.name, '农场名称')
  } else if (requireCore) {
    throw new AppError(40001, '农场名称不能为空', 400)
  }

  if (payload.location !== undefined) {
    updates.location = normalizeRequiredText(payload.location, '农场位置')
  } else if (requireCore) {
    throw new AppError(40001, '农场位置不能为空', 400)
  }

  if (payload.area !== undefined) {
    updates.area = parsePositiveNumber(payload.area, '农场面积')
  } else if (requireCore) {
    throw new AppError(40001, '农场面积不能为空', 400)
  }

  if (payload.managerName !== undefined) {
    updates.managerName = normalizeOptionalString(payload.managerName)
  }
  if (payload.contact !== undefined) {
    updates.contact = normalizeOptionalString(payload.contact)
  }
  if (payload.description !== undefined) {
    updates.description = normalizeOptionalString(payload.description)
  }
  if (payload.status !== undefined) {
    updates.status = normalizeStatus(payload.status)
  }

  return updates
}

async function findFarmOrThrow(id) {
  const farm = await Farm.findByPk(id)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  return farm
}

async function listFarms(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  const keyword = normalizeOptionalString(query.keyword || query.name)
  if (keyword) where.name = { [Op.like]: `%${keyword}%` }
  if (query.status) where.status = query.status

  const result = await Farm.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  })

  return {
    list: result.rows.map(serializeFarm),
    total: result.count,
    page,
    pageSize,
  }
}

async function getFarmDetail(id) {
  const farm = await findFarmOrThrow(id)
  const areas = await FarmArea.findAll({
    where: { farmId: farm.id },
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  const areaList = areas.map(serializeFarmArea)
  const activeAreas = areaList.filter((area) => area.status === 'active').length
  const totalArea = areaList.reduce((sum, area) => sum + Number(area.area || 0), 0)

  return {
    farm: serializeFarm(farm),
    areas: areaList,
    areaSummary: {
      totalAreas: areaList.length,
      activeAreas,
      disabledAreas: areaList.length - activeAreas,
      totalArea: Number(totalArea.toFixed(2)),
    },
  }
}

async function createFarm(payload) {
  const data = normalizeFarmPayload(payload, { requireCore: true })
  const duplicate = await Farm.findOne({ where: { name: data.name } })
  if (duplicate) throw new AppError(40901, '农场名称已存在', 409)

  const farm = await Farm.create({
    ...data,
    status: data.status || 'active',
  })
  return serializeFarm(farm)
}

async function updateFarm(id, payload) {
  const farm = await findFarmOrThrow(id)
  const updates = normalizeFarmPayload(payload)
  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  if (updates.name) {
    const duplicate = await Farm.findOne({
      where: {
        id: { [Op.ne]: farm.id },
        name: updates.name,
      },
    })
    if (duplicate) throw new AppError(40901, '农场名称已存在', 409)
  }

  await farm.update(updates)
  return serializeFarm(farm)
}

async function deleteFarm(id) {
  const farm = await findFarmOrThrow(id)
  const references = await findReferenceSources(farm.id, FARM_REFERENCES)
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该农场已被以下数据引用：${references.join('、')}，不能删除，可改为停用。`,
      409,
    )
  }

  const result = { id: farm.id, name: farm.name }
  await farm.destroy()
  return result
}

module.exports = {
  listFarms,
  getFarmDetail,
  createFarm,
  updateFarm,
  deleteFarm,
}

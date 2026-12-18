const { Op } = require('sequelize')
const {
  sequelize,
  EnvironmentThreshold,
  Farm,
  FarmArea,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const { normalizeOptionalString } = require('../utils/validators')
const { serializeEnvironmentThreshold } = require('../utils/serializers')
const { METRICS } = require('../utils/metrics')

const LIMIT_MAX = 99999999.99

const thresholdIncludes = [
  { model: Farm, as: 'farm', attributes: ['id', 'name'] },
  { model: FarmArea, as: 'farmArea', attributes: ['id', 'name', 'farmId'] },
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

function normalizeMetric(value) {
  if (!METRICS.includes(value)) {
    throw new AppError(40001, '指标值不正确', 400)
  }
  return value
}

function normalizeBoolean(value, fallback) {
  if (value === undefined) return fallback
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw new AppError(40001, '启用状态必须为布尔值', 400)
}

function parseLimit(value, label) {
  const number = parseNullableNumber(value, label)
  if (number === null) return null
  if (number < -LIMIT_MAX || number > LIMIT_MAX) {
    throw new AppError(40001, `${label}超出允许范围`, 400)
  }
  return number
}

function validateLimits(lowerLimit, upperLimit) {
  if (lowerLimit === null && upperLimit === null) {
    throw new AppError(40001, '阈值上下限至少填写一侧', 400)
  }
  if (
    lowerLimit !== null &&
    upperLimit !== null &&
    Number(lowerLimit) >= Number(upperLimit)
  ) {
    throw new AppError(40001, '阈值下限必须小于上限', 400)
  }
}

async function loadFarmForWrite(farmId, transaction) {
  const farm = await Farm.findByPk(farmId, {
    attributes: ['id'],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  })
  if (!farm) throw new AppError(40001, '农场不存在', 400)
  return farm
}

async function validateReferences(farmId, areaId, transaction) {
  await loadFarmForWrite(farmId, transaction)
  if (areaId !== null) {
    const area = await FarmArea.findByPk(areaId, {
      attributes: ['id', 'farmId'],
      transaction,
    })
    if (!area) throw new AppError(40001, '区域不存在', 400)
    if (Number(area.farmId) !== Number(farmId)) {
      throw new AppError(40001, '所选区域不属于所选农场', 400)
    }
  }
}

function buildEnabledScopeWhere(farmId, areaId, metric, excludeId) {
  const where = {
    farmId,
    metric,
    enabled: true,
  }
  where.areaId = areaId === null ? { [Op.is]: null } : areaId
  if (excludeId) where.id = { [Op.ne]: excludeId }
  return where
}

async function ensureEnabledUnique(
  { farmId, areaId, metric, excludeId },
  transaction,
) {
  const existing = await EnvironmentThreshold.findOne({
    where: buildEnabledScopeWhere(farmId, areaId, metric, excludeId),
    transaction,
  })
  if (existing) {
    throw new AppError(
      40901,
      '同一目标与指标已存在启用中的阈值配置，请先停用或修改原配置',
      409,
    )
  }
}

async function loadThresholdEntity(id, options = {}) {
  const threshold = await EnvironmentThreshold.findByPk(id, {
    include: thresholdIncludes,
    ...options,
  })
  if (!threshold) throw new AppError(40401, '阈值配置不存在', 404)
  return threshold
}

async function getThreshold(id) {
  return serializeEnvironmentThreshold(await loadThresholdEntity(id))
}

async function listThresholds(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.farmId) where.farmId = query.farmId
  if (query.areaId) where.areaId = query.areaId
  if (query.metric) where.metric = query.metric
  if (query.enabled !== undefined) where.enabled = query.enabled

  const result = await EnvironmentThreshold.findAndCountAll({
    where,
    include: thresholdIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['updatedAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: result.rows.map(serializeEnvironmentThreshold),
    total: result.count,
    page,
    pageSize,
  }
}

async function createThreshold(payload, createdBy) {
  const farmId = parseId(payload.farmId, '农场')
  const areaId = parseNullableId(payload.areaId, '区域')
  const metric = normalizeMetric(payload.metric)
  const lowerLimit = parseLimit(payload.lowerLimit, '下限')
  const upperLimit = parseLimit(payload.upperLimit, '上限')
  const enabled = normalizeBoolean(payload.enabled, true)
  validateLimits(lowerLimit, upperLimit)

  const thresholdId = await sequelize.transaction(async (transaction) => {
    await validateReferences(farmId, areaId, transaction)
    if (enabled) {
      await ensureEnabledUnique({ farmId, areaId, metric }, transaction)
    }
    const threshold = await EnvironmentThreshold.create(
      {
        farmId,
        areaId,
        metric,
        lowerLimit,
        upperLimit,
        enabled,
        remark: normalizeOptionalString(payload.remark),
        createdBy: createdBy || null,
      },
      { transaction },
    )
    return threshold.id
  })
  return getThreshold(thresholdId)
}

async function updateThreshold(id, payload) {
  await sequelize.transaction(async (transaction) => {
    const threshold = await EnvironmentThreshold.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!threshold) throw new AppError(40401, '阈值配置不存在', 404)

    const updates = {}
    if (payload.farmId !== undefined) {
      updates.farmId = parseId(payload.farmId, '农场')
    }
    if (payload.areaId !== undefined) {
      updates.areaId = parseNullableId(payload.areaId, '区域')
    }
    if (payload.metric !== undefined) {
      updates.metric = normalizeMetric(payload.metric)
    }
    if (payload.lowerLimit !== undefined) {
      updates.lowerLimit = parseLimit(payload.lowerLimit, '下限')
    }
    if (payload.upperLimit !== undefined) {
      updates.upperLimit = parseLimit(payload.upperLimit, '上限')
    }
    if (payload.enabled !== undefined) {
      updates.enabled = normalizeBoolean(payload.enabled)
    }
    if (payload.remark !== undefined) {
      updates.remark = normalizeOptionalString(payload.remark)
    }
    if (Object.keys(updates).length === 0) {
      throw new AppError(40001, '请提供需要修改的字段', 400)
    }

    const farmId = updates.farmId !== undefined ? updates.farmId : threshold.farmId
    const areaId = updates.areaId !== undefined ? updates.areaId : threshold.areaId
    const metric = updates.metric !== undefined ? updates.metric : threshold.metric
    const lowerLimit =
      updates.lowerLimit !== undefined ? updates.lowerLimit : threshold.lowerLimit
    const upperLimit =
      updates.upperLimit !== undefined ? updates.upperLimit : threshold.upperLimit
    const enabled =
      updates.enabled !== undefined ? updates.enabled : Boolean(threshold.enabled)

    validateLimits(lowerLimit, upperLimit)
    await validateReferences(farmId, areaId, transaction)
    if (enabled) {
      await ensureEnabledUnique({ farmId, areaId, metric, excludeId: threshold.id }, transaction)
    }
    await threshold.update(updates, { transaction })
  })
  return getThreshold(id)
}

async function updateThresholdStatus(id, enabled) {
  const normalizedEnabled = normalizeBoolean(enabled)
  await sequelize.transaction(async (transaction) => {
    const threshold = await EnvironmentThreshold.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!threshold) throw new AppError(40401, '阈值配置不存在', 404)
    if (normalizedEnabled) {
      await loadFarmForWrite(threshold.farmId, transaction)
      await ensureEnabledUnique(
        {
          farmId: threshold.farmId,
          areaId: threshold.areaId,
          metric: threshold.metric,
          excludeId: threshold.id,
        },
        transaction,
      )
    }
    await threshold.update({ enabled: normalizedEnabled }, { transaction })
  })
  return getThreshold(id)
}

async function deleteThreshold(id) {
  const threshold = await loadThresholdEntity(id)
  const result = {
    id: threshold.id,
    farmId: threshold.farmId,
    areaId: threshold.areaId,
    metric: threshold.metric,
  }
  await threshold.destroy()
  return result
}

async function findEffectiveThreshold(farmId, areaId, metric, options = {}) {
  const { transaction, lock, withAssociations = false } = options
  const queryOptions = {
    where: {
      farmId,
      metric,
      enabled: true,
    },
    order: [
      ['updatedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction,
  }
  if (withAssociations) queryOptions.include = thresholdIncludes
  if (lock && transaction) queryOptions.lock = transaction.LOCK.UPDATE

  if (areaId !== null && areaId !== undefined) {
    const areaThreshold = await EnvironmentThreshold.findOne({
      ...queryOptions,
      where: { ...queryOptions.where, areaId },
    })
    if (areaThreshold) {
      return { threshold: areaThreshold, scope: 'area' }
    }
  }
  const farmThreshold = await EnvironmentThreshold.findOne({
    ...queryOptions,
    where: { ...queryOptions.where, areaId: { [Op.is]: null } },
  })
  if (farmThreshold) {
    return { threshold: farmThreshold, scope: 'farm' }
  }
  return null
}

async function getEffectiveThresholdForDevice(device, options = {}) {
  return findEffectiveThreshold(
    device.farmId,
    device.areaId,
    device.type,
    options,
  )
}

async function getEffectiveThresholds({ farmId, areaId }) {
  const farm = await Farm.findByPk(farmId, { attributes: ['id'] })
  if (!farm) throw new AppError(40001, '农场不存在', 400)
  if (areaId !== null && areaId !== undefined) {
    const area = await FarmArea.findByPk(areaId, { attributes: ['id', 'farmId'] })
    if (!area) throw new AppError(40001, '区域不存在', 400)
    if (Number(area.farmId) !== Number(farmId)) {
      throw new AppError(40001, '所选区域不属于所选农场', 400)
    }
  }

  const list = []
  for (const metric of METRICS) {
    const effective = await findEffectiveThreshold(farmId, areaId ?? null, metric, {
      withAssociations: true,
    })
    if (!effective) continue
    list.push({
      ...serializeEnvironmentThreshold(effective.threshold),
      scope: effective.scope,
    })
  }
  return { farmId, areaId: areaId ?? null, list }
}

module.exports = {
  listThresholds,
  createThreshold,
  updateThreshold,
  updateThresholdStatus,
  deleteThreshold,
  getEffectiveThresholds,
  findEffectiveThreshold,
  getEffectiveThresholdForDevice,
}

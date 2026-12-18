const { Op } = require('sequelize')
const {
  sequelize,
  WarningRecord,
  Device,
  Farm,
  FarmArea,
  EnvironmentData,
  User,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseOptionalTimeRange } = require('../utils/timeRange')
const { normalizeRequiredString } = require('../utils/validators')
const { toZonedIsoString } = require('../utils/datetime')
const { serializeWarningRecord } = require('../utils/serializers')
const { METRIC_UNITS } = require('../utils/metrics')

const warningListIncludes = [
  { model: Farm, as: 'farm', attributes: ['id', 'name'] },
  { model: FarmArea, as: 'farmArea', attributes: ['id', 'name'] },
  {
    model: Device,
    as: 'device',
    attributes: ['id', 'deviceNo', 'name', 'farmId', 'areaId'],
    include: [
      { model: Farm, as: 'farm', attributes: ['id', 'name'] },
      { model: FarmArea, as: 'farmArea', attributes: ['id', 'name'] },
    ],
  },
  {
    model: User,
    as: 'handler',
    attributes: ['id', 'username', 'realName'],
  },
]

const warningDetailIncludes = [
  ...warningListIncludes,
  { model: EnvironmentData, as: 'sourceData' },
]

function buildWarningWhere(query = {}) {
  const where = {}
  if (query.status) where.status = query.status
  if (query.metric) where.metric = query.metric
  if (query.direction) where.direction = query.direction
  if (query.farmId) where.farmId = query.farmId
  if (query.areaId) where.areaId = query.areaId
  if (query.deviceId) where.deviceId = query.deviceId
  const { start, end } = parseOptionalTimeRange(query)
  if (start || end) {
    where.triggeredAt = {}
    if (start) where.triggeredAt[Op.gte] = start
    if (end) where.triggeredAt[Op.lt] = end
  }
  return where
}

async function listWarnings(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = buildWarningWhere(query)
  const result = await WarningRecord.findAndCountAll({
    where,
    include: warningListIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['triggeredAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: result.rows.map(serializeWarningRecord),
    total: result.count,
    page,
    pageSize,
  }
}

async function getWarningEntity(id, options = {}) {
  const warning = await WarningRecord.findByPk(id, {
    include: warningDetailIncludes,
    ...options,
  })
  if (!warning) throw new AppError(40401, '预警记录不存在', 404)
  return warning
}

async function getWarning(id) {
  return serializeWarningRecord(await getWarningEntity(id))
}

function determineWarningDirection(threshold, value) {
  if (
    threshold.upperLimit !== null &&
    threshold.upperLimit !== undefined &&
    Number(value) > Number(threshold.upperLimit)
  ) {
    return 'high'
  }
  if (
    threshold.lowerLimit !== null &&
    threshold.lowerLimit !== undefined &&
    Number(value) < Number(threshold.lowerLimit)
  ) {
    return 'low'
  }
  return null
}

async function processThresholdViolation({
  device,
  envData,
  threshold,
  value,
  collectTime,
  transaction,
}) {
  const direction = determineWarningDirection(threshold, value)
  if (!direction) return null

  const targetAreaId = threshold.areaId ?? null
  const where = {
    status: 'pending',
    farmId: device.farmId,
    metric: device.type,
    direction,
  }
  where.areaId =
    targetAreaId === null ? { [Op.is]: null } : targetAreaId

  const existing = await WarningRecord.findOne({
    where,
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  })
  if (existing) {
    const triggerCount = Number(existing.triggerCount || 0) + 1
    await existing.update(
      {
        latestValue: value,
        latestTriggeredAt: collectTime,
        triggerCount,
      },
      { transaction },
    )
    return {
      action: 'update',
      warning: existing,
      event: {
        type: 'warning:update',
        payload: {
          id: existing.id,
          latestValue: Number(value),
          latestTriggeredAt: toZonedIsoString(collectTime),
          triggerCount,
        },
      },
    }
  }

  const warning = await WarningRecord.create(
    {
      farmId: device.farmId,
      areaId: targetAreaId,
      deviceId: device.id,
      envDataId: envData.id,
      thresholdId: threshold.id,
      metric: device.type,
      direction,
      triggerValue: value,
      latestValue: value,
      lowerLimitSnapshot: threshold.lowerLimit,
      upperLimitSnapshot: threshold.upperLimit,
      triggeredAt: collectTime,
      latestTriggeredAt: collectTime,
      triggerCount: 1,
      status: 'pending',
    },
    { transaction },
  )
  return {
    action: 'new',
    warning,
    event: {
      type: 'warning:new',
      payload: {
        id: warning.id,
        farmId: warning.farmId,
        areaId: warning.areaId,
        deviceId: warning.deviceId,
        deviceNo: device.deviceNo,
        farmName: null,
        areaName: null,
        metric: warning.metric,
        unit: METRIC_UNITS[warning.metric] || '',
        direction: warning.direction,
        triggerValue: Number(warning.triggerValue),
        latestValue: Number(warning.latestValue),
        lowerLimit: warning.lowerLimitSnapshot,
        upperLimit: warning.upperLimitSnapshot,
        triggeredAt: toZonedIsoString(warning.triggeredAt),
        triggerCount: warning.triggerCount,
        status: warning.status,
        sourceEnvDataId: warning.envDataId,
      },
    },
  }
}

async function handleWarning(id, handleNote, userId) {
  const note = normalizeRequiredString(handleNote)
  if (!note) throw new AppError(40001, '处理说明不能为空', 400)
  if (note.length > 500) {
    throw new AppError(40001, '处理说明不能超过 500 个字符', 400)
  }

  const handledAt = new Date()
  await sequelize.transaction(async (transaction) => {
    const warning = await WarningRecord.findByPk(id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!warning) throw new AppError(40401, '预警记录不存在', 404)
    if (warning.status !== 'pending') {
      throw new AppError(40901, '该预警已处理，不能重复处理', 409)
    }
    await warning.update(
      {
        status: 'handled',
        handledBy: userId,
        handledAt,
        handleNote: note,
      },
      { transaction },
    )
  })

  const warning = await getWarning(id)
  return {
    id: warning.id,
    status: warning.status,
    handledBy: warning.handledBy,
    handledAt: warning.handledAt,
    handleNote: warning.handleNote,
    triggerCount: warning.triggerCount,
    warning,
  }
}

module.exports = {
  listWarnings,
  getWarning,
  getWarningEntity,
  determineWarningDirection,
  processThresholdViolation,
  handleWarning,
}

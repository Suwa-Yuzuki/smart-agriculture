const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  EnvironmentData,
  Device,
  Farm,
  FarmArea,
  WarningRecord,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const {
  parseOptionalTimeRange,
  resolveTimeRange,
} = require('../utils/timeRange')
const {
  toDatabaseDateTime,
  toZonedIsoString,
} = require('../utils/datetime')
const { serializeEnvironmentData } = require('../utils/serializers')
const { METRICS, METRIC_UNITS } = require('../utils/metrics')

const environmentIncludes = [
  { model: Device, as: 'device', attributes: ['id', 'deviceNo', 'name'] },
  { model: Farm, as: 'farm', attributes: ['id', 'name'] },
  { model: FarmArea, as: 'farmArea', attributes: ['id', 'name'] },
]

function addTimeCondition(where, query) {
  const { start, end } = parseOptionalTimeRange(query)
  if (start || end) {
    where.collectTime = {}
    if (start) where.collectTime[Op.gte] = start
    if (end) where.collectTime[Op.lt] = end
  }
}

function buildEnvironmentWhere(query = {}) {
  const where = {}
  if (query.farmId) where.farmId = query.farmId
  if (query.areaId) where.areaId = query.areaId
  if (query.deviceId) where.deviceId = query.deviceId
  if (query.metric) where.metric = query.metric
  addTimeCondition(where, query)
  return where
}

function metricMeta(metric) {
  return METRIC_UNITS[metric] || ''
}

async function listEnvironmentData(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = buildEnvironmentWhere(query)
  const result = await EnvironmentData.findAndCountAll({
    where,
    include: environmentIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['collectTime', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: result.rows.map(serializeEnvironmentData),
    total: result.count,
    page,
    pageSize,
  }
}

async function getEnvironmentData(id) {
  const data = await EnvironmentData.findByPk(id, {
    include: environmentIncludes,
  })
  if (!data) throw new AppError(40401, '环境数据不存在', 404)
  return serializeEnvironmentData(data)
}

async function getLatestEnvironmentData(query = {}) {
  const where = {}
  if (query.farmId) where.farmId = query.farmId
  if (query.areaId) where.areaId = query.areaId
  if (query.deviceId) where.deviceId = query.deviceId

  const list = []
  for (const metric of METRICS) {
    const sample = await EnvironmentData.findOne({
      where: { ...where, metric },
      include: environmentIncludes,
      order: [
        ['collectTime', 'DESC'],
        ['id', 'DESC'],
      ],
    })
    if (sample) {
      list.push(serializeEnvironmentData(sample))
    } else {
      list.push({
        id: null,
        deviceId: null,
        deviceNo: null,
        deviceName: null,
        farmId: query.farmId || null,
        farmName: null,
        areaId: query.areaId || null,
        areaName: null,
        metric,
        value: null,
        unit: metricMeta(metric),
        collectTime: null,
        simulated: true,
      })
    }
  }
  return { list }
}

async function getEnvironmentTrend(query = {}) {
  const metric = query.metric
  if (!METRICS.includes(metric)) {
    throw new AppError(40001, '指标值不正确', 400)
  }
  const granularity = query.granularity || 'hour'
  if (!['hour', 'day'].includes(granularity)) {
    throw new AppError(40001, '聚合粒度值不正确', 400)
  }
  const { start, end } = resolveTimeRange(query, {
    defaultHours: 24,
    maxDays: 366,
  })

  const conditions = [
    'metric = :metric',
    'collect_time >= :start',
    'collect_time < :end',
  ]
  const replacements = {
    metric,
    start: toDatabaseDateTime(start),
    end: toDatabaseDateTime(end),
  }
  if (query.farmId) {
    conditions.push('farm_id = :farmId')
    replacements.farmId = query.farmId
  }
  if (query.areaId) {
    conditions.push('area_id = :areaId')
    replacements.areaId = query.areaId
  }
  if (query.deviceId) {
    conditions.push('device_id = :deviceId')
    replacements.deviceId = query.deviceId
  }

  const format = granularity === 'hour' ? '%Y-%m-%d %H:00:00' : '%Y-%m-%d'
  const rows = await sequelize.query(
    `SELECT DATE_FORMAT(collect_time, '${format}') AS bucket,
            ROUND(AVG(value), 2) AS avg_value,
            COUNT(*) AS sample_count,
            MIN(value) AS min_value,
            MAX(value) AS max_value
       FROM environment_data
      WHERE ${conditions.join(' AND ')}
      GROUP BY DATE_FORMAT(collect_time, '${format}')
      ORDER BY bucket ASC`,
    {
      replacements,
      type: QueryTypes.SELECT,
    },
  )

  return {
    metric,
    unit: metricMeta(metric),
    granularity,
    startTime: toZonedIsoString(start),
    endTime: toZonedIsoString(end),
    list: rows.map((row) => {
      const bucket =
        granularity === 'hour'
          ? `${String(row.bucket).replace(' ', 'T')}+08:00`
          : `${row.bucket}T00:00:00+08:00`
      return {
        bucket,
        avgValue: Number(row.avg_value),
        sampleCount: Number(row.sample_count),
        minValue: Number(row.min_value),
        maxValue: Number(row.max_value),
      }
    }),
  }
}

async function getReferencedIds(where, transaction) {
  const rows = await EnvironmentData.findAll({
    where,
    attributes: ['id'],
    include: [
      {
        model: WarningRecord,
        as: 'warnings',
        attributes: [],
        required: true,
      },
    ],
    group: ['EnvironmentData.id'],
    raw: true,
    transaction,
  })
  return rows.map((row) => row.id)
}

async function cleanupEnvironmentData(payload = {}) {
  const hasCondition = [
    'farmId',
    'areaId',
    'deviceId',
    'metric',
    'startTime',
    'endTime',
    'startDate',
    'endDate',
  ].some(
    (field) =>
      payload[field] !== undefined &&
      payload[field] !== null &&
      payload[field] !== '',
  )
  if (!hasCondition) {
    throw new AppError(40001, '清理环境数据必须提供至少一个筛选条件', 400)
  }
  const where = buildEnvironmentWhere(payload)

  return sequelize.transaction(async (transaction) => {
    const referencedIds = await getReferencedIds(where, transaction)
    const deleteWhere = referencedIds.length
      ? {
          [Op.and]: [
            where,
            { id: { [Op.notIn]: referencedIds.map((id) => Number(id)) } },
          ],
        }
      : where
    const deletedCount = await EnvironmentData.destroy({
      where: deleteWhere,
      transaction,
    })
    return {
      deletedCount,
      skippedCount: referencedIds.length,
    }
  })
}

module.exports = {
  listEnvironmentData,
  getEnvironmentData,
  getLatestEnvironmentData,
  getEnvironmentTrend,
  cleanupEnvironmentData,
}

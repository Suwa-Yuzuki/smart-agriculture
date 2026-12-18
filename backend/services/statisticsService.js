const { QueryTypes } = require('sequelize')
const { sequelize } = require('../models')
const AppError = require('../utils/AppError')
const {
  resolveDateRange,
  resolveTimeRange,
} = require('../utils/timeRange')
const {
  toDatabaseDateTime,
  toZonedIsoString,
} = require('../utils/datetime')
const { METRIC_UNITS } = require('../utils/metrics')
const environmentDataService = require('./environmentDataService')

function toNumber(value, fallback = 0) {
  if (value === null || value === undefined) return fallback
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function toAverage(value) {
  if (value === null || value === undefined) return null
  return toNumber(value, null)
}

function bucketToIso(bucket, granularity) {
  if (granularity === 'hour') {
    return `${String(bucket).replace(' ', 'T')}+08:00`
  }
  return `${bucket}T00:00:00+08:00`
}

function buildWarningConditions(query, start, end) {
  const conditions = ['triggered_at >= :start', 'triggered_at < :end']
  const replacements = {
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
  if (query.metric) {
    conditions.push('metric = :metric')
    replacements.metric = query.metric
  }
  if (query.direction) {
    conditions.push('direction = :direction')
    replacements.direction = query.direction
  }
  if (query.status) {
    conditions.push('status = :status')
    replacements.status = query.status
  }
  return { conditions, replacements }
}

async function getEnvironmentStatistics(query = {}) {
  return environmentDataService.getEnvironmentTrend(query)
}

async function getWarningStatistics(query = {}) {
  const { start, end } = resolveTimeRange(query, {
    defaultHours: 7 * 24,
    maxDays: 366,
  })
  const granularity = query.granularity || 'day'
  if (!['hour', 'day'].includes(granularity)) {
    throw new AppError(40001, '聚合粒度值不正确', 400)
  }
  const { conditions, replacements } = buildWarningConditions(query, start, end)
  const whereSql = conditions.join(' AND ')
  const format = granularity === 'hour' ? '%Y-%m-%d %H:00:00' : '%Y-%m-%d'
  const queryOptions = {
    replacements,
    type: QueryTypes.SELECT,
  }

  const [
    summaryRows,
    metricRows,
    directionRows,
    statusRows,
    trendRows,
  ] = await Promise.all([
    sequelize.query(
      `SELECT COUNT(*) AS warning_count,
              COALESCE(SUM(trigger_count), 0) AS total_trigger_count,
              COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count,
              COALESCE(SUM(CASE WHEN status = 'handled' THEN 1 ELSE 0 END), 0) AS handled_count
         FROM warning_records
        WHERE ${whereSql}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT metric, COUNT(*) AS warning_count,
              COALESCE(SUM(trigger_count), 0) AS total_trigger_count
         FROM warning_records
        WHERE ${whereSql}
        GROUP BY metric
        ORDER BY warning_count DESC, metric ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT direction, COUNT(*) AS warning_count,
              COALESCE(SUM(trigger_count), 0) AS total_trigger_count
         FROM warning_records
        WHERE ${whereSql}
        GROUP BY direction
        ORDER BY warning_count DESC, direction ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT status, COUNT(*) AS warning_count,
              COALESCE(SUM(trigger_count), 0) AS total_trigger_count
         FROM warning_records
        WHERE ${whereSql}
        GROUP BY status
        ORDER BY status ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT DATE_FORMAT(triggered_at, '${format}') AS bucket,
              COUNT(*) AS warning_count,
              COALESCE(SUM(trigger_count), 0) AS total_trigger_count
         FROM warning_records
        WHERE ${whereSql}
        GROUP BY DATE_FORMAT(triggered_at, '${format}')
        ORDER BY bucket ASC`,
      queryOptions,
    ),
  ])

  const summary = summaryRows[0] || {}
  return {
    startTime: toZonedIsoString(start),
    endTime: toZonedIsoString(end),
    granularity,
    summary: {
      warningCount: toNumber(summary.warning_count),
      totalTriggerCount: toNumber(summary.total_trigger_count),
      pendingCount: toNumber(summary.pending_count),
      handledCount: toNumber(summary.handled_count),
    },
    byMetric: metricRows.map((row) => ({
      metric: row.metric,
      unit: METRIC_UNITS[row.metric] || '',
      warningCount: toNumber(row.warning_count),
      totalTriggerCount: toNumber(row.total_trigger_count),
    })),
    byDirection: directionRows.map((row) => ({
      direction: row.direction,
      warningCount: toNumber(row.warning_count),
      totalTriggerCount: toNumber(row.total_trigger_count),
    })),
    byStatus: statusRows.map((row) => ({
      status: row.status,
      warningCount: toNumber(row.warning_count),
      totalTriggerCount: toNumber(row.total_trigger_count),
    })),
    trend: trendRows.map((row) => ({
      bucket: bucketToIso(row.bucket, granularity),
      warningCount: toNumber(row.warning_count),
      totalTriggerCount: toNumber(row.total_trigger_count),
    })),
  }
}

function buildPlantingConditions(query, startDate, endDate) {
  const conditions = ['b.planting_date BETWEEN :startDate AND :endDate']
  const replacements = { startDate, endDate }
  if (query.cropId) {
    conditions.push('b.crop_id = :cropId')
    replacements.cropId = query.cropId
  }
  if (query.farmId) {
    conditions.push('b.farm_id = :farmId')
    replacements.farmId = query.farmId
  }
  return { conditions, replacements }
}

async function getPlantingAreaStatistics(query = {}) {
  const { startDate, endDate } = resolveDateRange(query, {
    defaultDays: 90,
    maxDays: 366,
  })
  const { conditions, replacements } = buildPlantingConditions(
    query,
    startDate,
    endDate,
  )
  const whereSql = conditions.join(' AND ')
  const joinSql = `
    FROM planting_batches b
    JOIN crops c ON c.id = b.crop_id
    JOIN farms f ON f.id = b.farm_id
  `
  const queryOptions = { replacements, type: QueryTypes.SELECT }
  const [summaryRows, cropRows, farmRows, detailRows] = await Promise.all([
    sequelize.query(
      `SELECT ROUND(COALESCE(SUM(b.area), 0), 2) AS total_area,
              COUNT(*) AS batch_count
         FROM planting_batches b
        WHERE ${whereSql}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT c.id AS crop_id, c.name AS crop_name,
              ROUND(COALESCE(SUM(b.area), 0), 2) AS total_area,
              COUNT(*) AS batch_count
       ${joinSql}
        WHERE ${whereSql}
        GROUP BY c.id, c.name
        ORDER BY total_area DESC, c.id ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT f.id AS farm_id, f.name AS farm_name,
              ROUND(COALESCE(SUM(b.area), 0), 2) AS total_area,
              COUNT(*) AS batch_count
       ${joinSql}
        WHERE ${whereSql}
        GROUP BY f.id, f.name
        ORDER BY total_area DESC, f.id ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT c.id AS crop_id, c.name AS crop_name,
              f.id AS farm_id, f.name AS farm_name,
              ROUND(COALESCE(SUM(b.area), 0), 2) AS total_area,
              COUNT(*) AS batch_count
       ${joinSql}
        WHERE ${whereSql}
        GROUP BY c.id, c.name, f.id, f.name
        ORDER BY total_area DESC, c.id ASC, f.id ASC`,
      queryOptions,
    ),
  ])
  const summary = summaryRows[0] || {}
  return {
    startDate,
    endDate,
    summary: {
      totalArea: toNumber(summary.total_area),
      batchCount: toNumber(summary.batch_count),
    },
    byCrop: cropRows.map((row) => ({
      cropId: row.crop_id,
      cropName: row.crop_name,
      totalArea: toNumber(row.total_area),
      batchCount: toNumber(row.batch_count),
    })),
    byFarm: farmRows.map((row) => ({
      farmId: row.farm_id,
      farmName: row.farm_name,
      totalArea: toNumber(row.total_area),
      batchCount: toNumber(row.batch_count),
    })),
    list: detailRows.map((row) => ({
      cropId: row.crop_id,
      cropName: row.crop_name,
      farmId: row.farm_id,
      farmName: row.farm_name,
      totalArea: toNumber(row.total_area),
      batchCount: toNumber(row.batch_count),
    })),
  }
}

async function getYieldStatistics(query = {}) {
  const { startDate, endDate } = resolveDateRange(query, {
    defaultDays: 90,
    maxDays: 366,
  })
  const conditions = ['h.harvest_date BETWEEN :startDate AND :endDate']
  const replacements = { startDate, endDate }
  if (query.cropId) {
    conditions.push('b.crop_id = :cropId')
    replacements.cropId = query.cropId
  }
  if (query.farmId) {
    conditions.push('b.farm_id = :farmId')
    replacements.farmId = query.farmId
  }
  const whereSql = conditions.join(' AND ')
  const joinSql = `
    FROM harvest_records h
    JOIN planting_batches b ON b.id = h.batch_id
    JOIN crops c ON c.id = b.crop_id
    JOIN farms f ON f.id = b.farm_id
  `
  const queryOptions = { replacements, type: QueryTypes.SELECT }
  const [summaryRows, cropRows, farmRows, detailRows] = await Promise.all([
    sequelize.query(
      `SELECT ROUND(COALESCE(SUM(h.yield), 0), 2) AS total_yield,
              ROUND(COALESCE(SUM(h.harvest_area), 0), 2) AS total_harvest_area,
              CASE WHEN COALESCE(SUM(h.harvest_area), 0) > 0
                   THEN ROUND(SUM(h.yield) / SUM(h.harvest_area), 2)
                   ELSE NULL END AS average_yield
       ${joinSql}
        WHERE ${whereSql}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT c.id AS crop_id, c.name AS crop_name,
              ROUND(COALESCE(SUM(h.yield), 0), 2) AS total_yield,
              ROUND(COALESCE(SUM(h.harvest_area), 0), 2) AS total_harvest_area,
              CASE WHEN COALESCE(SUM(h.harvest_area), 0) > 0
                   THEN ROUND(SUM(h.yield) / SUM(h.harvest_area), 2)
                   ELSE NULL END AS average_yield
       ${joinSql}
        WHERE ${whereSql}
        GROUP BY c.id, c.name
        ORDER BY total_yield DESC, c.id ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT f.id AS farm_id, f.name AS farm_name,
              ROUND(COALESCE(SUM(h.yield), 0), 2) AS total_yield,
              ROUND(COALESCE(SUM(h.harvest_area), 0), 2) AS total_harvest_area,
              CASE WHEN COALESCE(SUM(h.harvest_area), 0) > 0
                   THEN ROUND(SUM(h.yield) / SUM(h.harvest_area), 2)
                   ELSE NULL END AS average_yield
       ${joinSql}
        WHERE ${whereSql}
        GROUP BY f.id, f.name
        ORDER BY total_yield DESC, f.id ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT c.id AS crop_id, c.name AS crop_name,
              f.id AS farm_id, f.name AS farm_name,
              ROUND(COALESCE(SUM(h.yield), 0), 2) AS total_yield,
              ROUND(COALESCE(SUM(h.harvest_area), 0), 2) AS total_harvest_area,
              CASE WHEN COALESCE(SUM(h.harvest_area), 0) > 0
                   THEN ROUND(SUM(h.yield) / SUM(h.harvest_area), 2)
                   ELSE NULL END AS average_yield
       ${joinSql}
        WHERE ${whereSql}
        GROUP BY c.id, c.name, f.id, f.name
        ORDER BY total_yield DESC, c.id ASC, f.id ASC`,
      queryOptions,
    ),
  ])
  const summary = summaryRows[0] || {}
  return {
    startDate,
    endDate,
    summary: {
      totalYield: toNumber(summary.total_yield),
      totalHarvestArea: toNumber(summary.total_harvest_area),
      averageYield: toAverage(summary.average_yield),
    },
    byCrop: cropRows.map((row) => ({
      cropId: row.crop_id,
      cropName: row.crop_name,
      totalYield: toNumber(row.total_yield),
      totalHarvestArea: toNumber(row.total_harvest_area),
      averageYield: toAverage(row.average_yield),
    })),
    byFarm: farmRows.map((row) => ({
      farmId: row.farm_id,
      farmName: row.farm_name,
      totalYield: toNumber(row.total_yield),
      totalHarvestArea: toNumber(row.total_harvest_area),
      averageYield: toAverage(row.average_yield),
    })),
    list: detailRows.map((row) => ({
      cropId: row.crop_id,
      cropName: row.crop_name,
      farmId: row.farm_id,
      farmName: row.farm_name,
      totalYield: toNumber(row.total_yield),
      totalHarvestArea: toNumber(row.total_harvest_area),
      averageYield: toAverage(row.average_yield),
    })),
  }
}

module.exports = {
  getEnvironmentStatistics,
  getWarningStatistics,
  getPlantingAreaStatistics,
  getYieldStatistics,
}

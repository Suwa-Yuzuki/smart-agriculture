// 2.0 环境观测只读查询服务。
// 数据来源：environment_observations（只由时间引擎写入，本服务不提供任何写入口）。
// 为兼容模型文件的并行改造，这里直接使用参数化原生 SQL 读取设计表，字段名使用 snake_case。
const { QueryTypes } = require('sequelize')
const { sequelize } = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { isAdmin, userId: getUserId } = require('./scopeService')
const { isDateOnlyString } = require('../utils/validators')
const { shiftDateString, getTodayDateString } = require('../utils/timeRange')

const METRIC_KEYS = [
  'temperature',
  'humidity',
  'light',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
  'rainfall',
]

const METRIC_UNITS = Object.freeze({
  temperature: '℃',
  humidity: '%',
  light: 'lx',
  oxygen: '%',
  co2: 'ppm',
  pressure: 'kPa',
  ph: '',
  wind_speed: 'm/s',
  rainfall: 'mm',
})

const GROUP_BY_VALUES = ['day', 'week', 'month', 'season']

const MAX_OBSERVATION_RANGE_DAYS = 3660
const TREND_DEFAULT_DAYS = 90
const TREND_MAX_DAYS = 366

const OBSERVATION_SELECT = `
  SELECT o.id,
         o.run_id,
         o.farm_id,
         f.owner_user_id,
         f.name AS farm_name,
         o.region_id,
         r.display_name AS region_name,
         r.planting_method,
         r.crop_id,
         c.name AS crop_name,
         c.variety AS crop_variety,
         DATE_FORMAT(o.sim_date, '%Y-%m-%d') AS sim_date,
         o.metric_key,
         o.value,
         o.unit,
         o.source_type,
         o.climate_location_id,
         DATE_FORMAT(o.created_at, '%Y-%m-%dT%H:%i:%s+08:00') AS created_at,
         (
           SELECT JSON_OBJECT(
                    'lowerValue', m.lower_value,
                    'upperValue', m.upper_value,
                    'unit', m.unit,
                    'source', m.source,
                    'alertEnabled', m.alert_enabled,
                    'rawValue', m.raw_value
                  )
             FROM simulation_runs trun
             JOIN farm_config_regions fcr
               ON fcr.config_version_id = trun.config_version_id
              AND fcr.source_region_id = o.region_id
             JOIN simulation_config_metrics m
               ON m.config_region_id = fcr.id
              AND m.condition_key = o.metric_key
            WHERE trun.id = o.run_id
            ORDER BY fcr.id DESC, m.id DESC
            LIMIT 1
         ) AS threshold_snapshot,
         (
           SELECT JSON_OBJECT('id', b.id, 'batchNo', b.batch_no, 'batchName', b.batch_name)
             FROM planting_batches b
            WHERE b.region_id = o.region_id
              AND b.farm_id = o.farm_id
              AND b.planting_date <= o.sim_date
              AND b.expected_harvest_date >= o.sim_date
            ORDER BY CASE WHEN b.growth_status IN ('planned', 'growing', 'harvestable') THEN 0 ELSE 1 END,
                     b.planting_date DESC,
                     b.id DESC
            LIMIT 1
         ) AS matched_batch,
         EXISTS (
           SELECT 1
             FROM simulation_warnings w
            WHERE w.run_id = o.run_id
              AND w.farm_id = o.farm_id
              AND w.region_id = o.region_id
              AND w.warning_type = 'environment_threshold'
              AND w.metric = o.metric_key
              AND (w.warning_date = o.sim_date OR w.event_date = o.sim_date)
         ) AS warning_triggered
`

const OBSERVATION_FROM = `
  FROM environment_observations o
  JOIN farms f ON f.id = o.farm_id
  JOIN farm_regions r ON r.id = o.region_id AND r.farm_id = o.farm_id
  LEFT JOIN crops c ON c.id = r.crop_id
`

function requireUserId(user) {
  const id = Number(getUserId(user))
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new AppError(40101, '未登录或登录已失效，请重新登录', 401)
  }
  return id
}

function parsePositiveInt(value, label) {
  if (value === undefined || value === null || value === '') return null
  const text = String(value).trim()
  if (!/^\d+$/.test(text)) {
    throw new AppError(40001, `${label}必须为正整数`, 400)
  }
  const number = Number(text)
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new AppError(40001, `${label}必须为正整数`, 400)
  }
  return number
}

function normalizeMetricKey(value, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new AppError(40001, '指标不能为空', 400)
    return null
  }
  const metricKey = String(value).trim()
  if (!METRIC_KEYS.includes(metricKey)) {
    throw new AppError(40001, '指标值不正确', 400)
  }
  return metricKey
}

function normalizeSourceType(value) {
  if (value === undefined || value === null || value === '') return null
  const sourceType = String(value).trim()
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(sourceType)) {
    throw new AppError(40001, '数据来源不正确', 400)
  }
  return sourceType
}

function normalizeEnvironmentScope(value) {
  if (value === undefined || value === null || value === '') return null
  const scope = String(value).trim()
  if (!['external', 'facility'].includes(scope)) {
    throw new AppError(40001, '环境范围不正确', 400)
  }
  return scope
}

function normalizeGroupBy(value) {
  const groupBy = value === undefined || value === null || value === '' ? 'day' : String(value).trim()
  if (!GROUP_BY_VALUES.includes(groupBy)) {
    throw new AppError(40001, '日期粒度不正确', 400)
  }
  return groupBy
}

function daysBetween(startDate, endDate) {
  const toUtc = (value) => {
    const [year, month, day] = value.split('-').map(Number)
    return Date.UTC(year, month - 1, day)
  }
  return Math.round((toUtc(endDate) - toUtc(startDate)) / 86400000) + 1
}

function parseDateRange(query = {}, { maxDays = MAX_OBSERVATION_RANGE_DAYS, defaultDays = null } = {}) {
  const pick = (primary, fallback) => {
    if (primary !== undefined && primary !== null && primary !== '') return primary
    if (fallback !== undefined && fallback !== null && fallback !== '') return fallback
    return null
  }
  let startRaw = pick(query.startDate, query.start)
  let endRaw = pick(query.endDate, query.end)

  const normalize = (raw, label) => {
    if (raw === null) return null
    const text = String(raw).trim()
    if (!isDateOnlyString(text)) {
      throw new AppError(40001, `${label}格式不正确，应为YYYY-MM-DD`, 400)
    }
    return text
  }

  let startDate = normalize(startRaw, '开始日期')
  let endDate = normalize(endRaw, '结束日期')
  const today = getTodayDateString()

  if (defaultDays) {
    if (!startDate && !endDate) {
      endDate = today
      startDate = shiftDateString(today, -(defaultDays - 1))
    } else if (!endDate) {
      endDate = today
    } else if (!startDate) {
      startDate = shiftDateString(endDate, -(defaultDays - 1))
    }
  }

  if (startDate && endDate) {
    if (startDate > endDate) {
      throw new AppError(40001, '开始日期不能晚于结束日期', 400)
    }
    if (maxDays && daysBetween(startDate, endDate) > maxDays) {
      throw new AppError(40001, `日期范围不能超过 ${maxDays} 天`, 400)
    }
  }

  return {
    startDate,
    endDate,
    endExclusive: endDate ? shiftDateString(endDate, 1) : null,
  }
}

function buildBucketExpression(column, groupBy) {
  switch (groupBy) {
    case 'day':
      return `DATE_FORMAT(${column}, '%Y-%m-%d')`
    case 'week':
      return `DATE_FORMAT(DATE_SUB(${column}, INTERVAL WEEKDAY(${column}) DAY), '%Y-%m-%d')`
    case 'month':
      return `DATE_FORMAT(${column}, '%Y-%m')`
    case 'season':
      return `CASE
        WHEN MONTH(${column}) BETWEEN 3 AND 5 THEN CONCAT(YEAR(${column}), '-S1')
        WHEN MONTH(${column}) BETWEEN 6 AND 8 THEN CONCAT(YEAR(${column}), '-S2')
        WHEN MONTH(${column}) BETWEEN 9 AND 11 THEN CONCAT(YEAR(${column}), '-S3')
        WHEN MONTH(${column}) = 12 THEN CONCAT(YEAR(${column}), '-S4')
        ELSE CONCAT(YEAR(${column}) - 1, '-S4')
      END`
    default:
      throw new AppError(40001, '日期粒度不正确', 400)
  }
}

const SEASON_NAMES = ['春', '夏', '秋', '冬']

function bucketLabel(bucket, groupBy) {
  if (groupBy === 'season') {
    const match = /^(\d{4})-S([1-4])$/.exec(String(bucket))
    if (match) return `${match[1]}年${SEASON_NAMES[Number(match[2]) - 1]}季`
  }
  return String(bucket)
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function round2(value) {
  const number = toNumberOrNull(value)
  return number === null ? null : Math.round((number + Number.EPSILON) * 100) / 100
}

function toCount(value) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

async function assertFarmAccess(farmId, admin, currentUserId) {
  const rows = await sequelize.query(
    'SELECT f.id, f.owner_user_id FROM farms f WHERE f.id = :farmId LIMIT 1',
    { replacements: { farmId }, type: QueryTypes.SELECT },
  )
  if (!rows.length) throw new AppError(40401, '农场不存在', 404)
  if (!admin && Number(rows[0].owner_user_id) !== currentUserId) {
    throw new AppError(40301, '无权访问该农场', 403)
  }
}

async function assertRegionAccess(regionId, admin, currentUserId) {
  const rows = await sequelize.query(
    `SELECT r.id, f.owner_user_id
       FROM farm_regions r
       JOIN farms f ON f.id = r.farm_id
      WHERE r.id = :regionId
      LIMIT 1`,
    { replacements: { regionId }, type: QueryTypes.SELECT },
  )
  if (!rows.length) throw new AppError(40401, '区域不存在', 404)
  if (!admin && Number(rows[0].owner_user_id) !== currentUserId) {
    throw new AppError(40301, '无权访问该区域', 403)
  }
}

async function assertRunAccess(runId, admin, currentUserId) {
  const rows = await sequelize.query(
    `SELECT run.id, f.owner_user_id
       FROM simulation_runs run
       JOIN farms f ON f.id = run.farm_id
      WHERE run.id = :runId
      LIMIT 1`,
    { replacements: { runId }, type: QueryTypes.SELECT },
  )
  if (!rows.length) throw new AppError(40401, '模拟运行不存在', 404)
  if (!admin && Number(rows[0].owner_user_id) !== currentUserId) {
    throw new AppError(40301, '无权访问该模拟运行', 403)
  }
}

async function getBatchAccess(batchId, admin, currentUserId) {
  const rows = await sequelize.query(
    `SELECT b.id,
            b.farm_id,
            b.region_id,
            f.owner_user_id,
            DATE_FORMAT(b.planting_date, '%Y-%m-%d') AS planting_date,
            DATE_FORMAT(b.expected_harvest_date, '%Y-%m-%d') AS expected_harvest_date
       FROM planting_batches b
       JOIN farms f ON f.id = b.farm_id
      WHERE b.id = :batchId
      LIMIT 1`,
    { replacements: { batchId }, type: QueryTypes.SELECT },
  )
  if (!rows.length) throw new AppError(40401, '批次不存在', 404)
  if (!admin && Number(rows[0].owner_user_id) !== currentUserId) {
    throw new AppError(40301, '无权访问该批次', 403)
  }
  return rows[0]
}

// 解析公共筛选与数据范围。普通用户强制仅本人农场；直接传入他人农场/区域/运行/批次ID返回403。
async function resolveObservationFilters(query = {}, user, { metricRequired = false } = {}) {
  const admin = isAdmin(user)
  const currentUserId = requireUserId(user)
  const farmId = parsePositiveInt(query.farmId, '农场ID')
  const regionId = parsePositiveInt(query.regionId, '区域ID')
  const runId = parsePositiveInt(query.runId, '模拟运行ID')
  const batchId = parsePositiveInt(query.batchId, '批次ID')
  const metricKey = normalizeMetricKey(query.metricKey, { required: metricRequired })
  const sourceType = normalizeSourceType(query.sourceType)
  const environmentScope = normalizeEnvironmentScope(
    query.environmentScope ?? query.scope,
  )

  if (farmId) await assertFarmAccess(farmId, admin, currentUserId)
  if (regionId) await assertRegionAccess(regionId, admin, currentUserId)
  if (runId) await assertRunAccess(runId, admin, currentUserId)
  const batch = batchId ? await getBatchAccess(batchId, admin, currentUserId) : null

  return {
    admin,
    currentUserId,
    ownerUserId: admin ? null : currentUserId,
    farmId,
    regionId,
    runId,
    batchId,
    batch,
    metricKey,
    sourceType,
    environmentScope,
    filters: {
      userId: admin ? null : currentUserId,
      farmId,
      regionId,
      runId,
      batchId,
      metricKey,
      sourceType,
      environmentScope,
    },
  }
}

function buildObservationConditions(base, { farmAlias = 'f', observationAlias = 'o' } = {}) {
  const conditions = []
  const replacements = {}

  if (base.ownerUserId) {
    conditions.push(`${farmAlias}.owner_user_id = :ownerUserId`)
    replacements.ownerUserId = base.ownerUserId
  }
  if (base.farmId) {
    conditions.push(`${farmAlias}.id = :farmId`)
    replacements.farmId = base.farmId
  }
  if (base.batch) {
    // 批次筛选：通过批次的农场、区域与种植日期至预计采收日期范围定位观测（设计 5.2.6）。
    conditions.push(`${observationAlias}.farm_id = :batchFarmId`)
    replacements.batchFarmId = base.batch.farm_id
    conditions.push(`${observationAlias}.region_id = :batchRegionId`)
    replacements.batchRegionId = base.batch.region_id
    if (base.batch.planting_date) {
      conditions.push(`${observationAlias}.sim_date >= :batchPlantingDate`)
      replacements.batchPlantingDate = base.batch.planting_date
    }
    if (base.batch.expected_harvest_date) {
      conditions.push(`${observationAlias}.sim_date <= :batchExpectedHarvestDate`)
      replacements.batchExpectedHarvestDate = base.batch.expected_harvest_date
    }
  }
  if (base.regionId) {
    conditions.push(`${observationAlias}.region_id = :regionId`)
    replacements.regionId = base.regionId
  }
  if (base.runId) {
    conditions.push(`${observationAlias}.run_id = :runId`)
    replacements.runId = base.runId
  }
  if (base.metricKey) {
    conditions.push(`${observationAlias}.metric_key = :metricKey`)
    replacements.metricKey = base.metricKey
  }
  if (base.sourceType) {
    conditions.push(`${observationAlias}.source_type = :sourceType`)
    replacements.sourceType = base.sourceType
  }

  return { conditions, replacements }
}

function addDateConditions(conditions, replacements, range, column) {
  if (range.startDate) {
    conditions.push(`${column} >= :startDate`)
    replacements.startDate = range.startDate
  }
  if (range.endExclusive) {
    conditions.push(`${column} < :endExclusive`)
    replacements.endExclusive = range.endExclusive
  }
}

function whereSql(conditions) {
  return conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
}

function parseJsonValue(value) {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') return value
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch (_error) {
      return null
    }
  }
  return null
}

// 阈值快照来自观测所属运行 config_version_id 下该区域(source_region_id)的 simulation_config_metrics。
function normalizeThresholdSnapshot(value) {
  const snapshot = parseJsonValue(value)
  if (!snapshot) return null
  const lowerValue = toNumberOrNull(snapshot.lowerValue)
  const upperValue = toNumberOrNull(snapshot.upperValue)
  return {
    lowerValue,
    upperValue,
    // 同时给出 lower/upper 别名，便于前端按图表区间直接使用。
    lower: lowerValue,
    upper: upperValue,
    unit: snapshot.unit ?? null,
    source: snapshot.source ?? null,
    alertEnabled: snapshot.alertEnabled === true || Number(snapshot.alertEnabled) === 1,
    rawValue: snapshot.rawValue ?? null,
  }
}

function normalizeMatchedBatch(value) {
  const batch = parseJsonValue(value)
  if (!batch) return { batchId: null, batchNo: null, batchName: null }
  return {
    batchId: batch.id === null || batch.id === undefined ? null : Number(batch.id),
    batchNo: batch.batchNo ?? null,
    batchName: batch.batchName ?? null,
  }
}

function serializeObservation(row) {
  const batch = normalizeMatchedBatch(row.matched_batch)
  const warningTriggered = Boolean(Number(row.warning_triggered))
  return {
    id: Number(row.id),
    runId: row.run_id === null || row.run_id === undefined ? null : Number(row.run_id),
    farmId: Number(row.farm_id),
    farmName: row.farm_name ?? null,
    regionId: Number(row.region_id),
    regionName: row.region_name ?? null,
    plantingMethod: row.planting_method ?? null,
    cropId: row.crop_id === null || row.crop_id === undefined ? null : Number(row.crop_id),
    cropName: row.crop_name ?? null,
    cropVariety: row.crop_variety ?? null,
    simDate: row.sim_date ?? null,
    metricKey: row.metric_key,
    value: toNumberOrNull(row.value),
    unit: row.unit ?? METRIC_UNITS[row.metric_key] ?? '',
    sourceType: row.source_type,
    climateLocationId:
      row.climate_location_id === null || row.climate_location_id === undefined
        ? null
        : Number(row.climate_location_id),
    createdAt: row.created_at ?? null,
    batchId: batch.batchId,
    batchNo: batch.batchNo,
    batchName: batch.batchName,
    thresholdSnapshot: normalizeThresholdSnapshot(row.threshold_snapshot),
    warningTriggered,
    alertTriggered: warningTriggered,
  }
}

/**
 * GET /environment-observations
 * 分页筛选查询环境观测。日期按 sim_date ∈ [startDate, endDate + 1天) 过滤。
 * @returns {{list: object[], total: number, page: number, pageSize: number}}
 */
async function listEnvironmentObservations(query = {}, user) {
  const base = await resolveObservationFilters(query, user)
  const range = parseDateRange(query, { maxDays: MAX_OBSERVATION_RANGE_DAYS })
  const { conditions, replacements } = buildObservationConditions(base)
  if (base.environmentScope === 'external') {
    conditions.push("r.planting_method = 'open_field'")
  } else if (base.environmentScope === 'facility') {
    conditions.push("r.planting_method <> 'open_field'")
  }
  addDateConditions(conditions, replacements, range, 'o.sim_date')

  const { page, pageSize, offset, limit } = parsePagination(query, { maxPageSize: 500 })
  const [rows, countRows] = await Promise.all([
    sequelize.query(
      `${OBSERVATION_SELECT}
       ${OBSERVATION_FROM}
       ${whereSql(conditions)}
       ORDER BY o.sim_date DESC, o.id DESC
       LIMIT ${limit} OFFSET ${offset}`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT COUNT(*) AS total
       ${OBSERVATION_FROM}
       ${whereSql(conditions)}`,
      { replacements, type: QueryTypes.SELECT },
    ),
  ])

  return {
    list: rows.map(serializeObservation),
    total: toCount(countRows[0]?.total),
    page,
    pageSize,
  }
}

/**
 * GET /environment-observations/latest
 * 取每个农场/区域最新 sim_date 的全部指标（指定 runId 时取该运行内最新日期）。
 * @returns {{filters: object, list: object[], byRegion: object[]}}
 */
async function getLatestEnvironmentObservations(query = {}, user) {
  const base = await resolveObservationFilters(query, user)
  const outer = buildObservationConditions(base, { farmAlias: 'f', observationAlias: 'o' })
  const latest = buildObservationConditions(base, { farmAlias: 'lf', observationAlias: 'lo' })

  const latestSql = `
    SELECT lo.farm_id, lo.region_id, MAX(lo.sim_date) AS latest_date
      FROM environment_observations lo
      JOIN farms lf ON lf.id = lo.farm_id
     ${whereSql(latest.conditions)}
     GROUP BY lo.farm_id, lo.region_id
  `
  const replacements = { ...outer.replacements, ...latest.replacements }
  const rows = await sequelize.query(
    `${OBSERVATION_SELECT}
     ${OBSERVATION_FROM}
     JOIN (${latestSql}) latest_obs
       ON latest_obs.farm_id = o.farm_id
      AND latest_obs.region_id = o.region_id
      AND latest_obs.latest_date = o.sim_date
     ${whereSql(outer.conditions)}
     ORDER BY o.farm_id ASC, o.region_id ASC, o.run_id ASC, o.metric_key ASC`,
    { replacements, type: QueryTypes.SELECT },
  )

  const byRegionMap = new Map()
  for (const row of rows) {
    const groupKey = `${row.run_id ?? 'null'}:${row.farm_id}:${row.region_id}:${row.sim_date}`
    if (!byRegionMap.has(groupKey)) {
      byRegionMap.set(groupKey, {
        runId: row.run_id === null || row.run_id === undefined ? null : Number(row.run_id),
        farmId: Number(row.farm_id),
        farmName: row.farm_name ?? null,
        regionId: Number(row.region_id),
        regionName: row.region_name ?? null,
        cropId: row.crop_id === null || row.crop_id === undefined ? null : Number(row.crop_id),
        cropName: row.crop_name ?? null,
        cropVariety: row.crop_variety ?? null,
        latestDate: row.sim_date,
        batchId: null,
        batchNo: null,
        batchName: null,
        metrics: {},
        units: {},
        // 按指标提供阈值快照与预警触发标记；同时给出组级 alertTriggered。
        thresholds: {},
        warningTriggered: {},
        alertTriggered: false,
      })
    }
    const group = byRegionMap.get(groupKey)
    group.metrics[row.metric_key] = toNumberOrNull(row.value)
    group.units[row.metric_key] = row.unit ?? METRIC_UNITS[row.metric_key] ?? ''
    group.thresholds[row.metric_key] = normalizeThresholdSnapshot(row.threshold_snapshot)
    const warningTriggered = Boolean(Number(row.warning_triggered))
    group.warningTriggered[row.metric_key] = warningTriggered
    if (warningTriggered) group.alertTriggered = true
    if (group.batchId === null) {
      const batch = normalizeMatchedBatch(row.matched_batch)
      group.batchId = batch.batchId
      group.batchNo = batch.batchNo
      group.batchName = batch.batchName
    }
  }

  return {
    filters: { ...base.filters },
    list: rows.map(serializeObservation),
    byRegion: Array.from(byRegionMap.values()),
  }
}

/**
 * GET /environment-observations/trend
 * 单指标按 day/week/month/season 聚合 avg/min/max/count。
 * 无数据时 labels/series/rows 均为空数组。
 */
async function getEnvironmentObservationTrend(query = {}, user) {
  const base = await resolveObservationFilters(query, user, { metricRequired: true })
  const groupBy = normalizeGroupBy(query.groupBy || query.granularity)
  const requestedRange = parseDateRange(query, { maxDays: TREND_MAX_DAYS })
  const baseConditions = buildObservationConditions(base, {
    farmAlias: 'f',
    observationAlias: 'o',
  })
  if (base.environmentScope === 'external') {
    baseConditions.conditions.push("r.planting_method = 'open_field'")
  } else if (base.environmentScope === 'facility') {
    baseConditions.conditions.push("r.planting_method <> 'open_field'")
  }
  let { startDate, endDate } = requestedRange
  if (!startDate || !endDate) {
    // 模拟日期可能早于或晚于真实日期：缺省窗口以当前筛选范围内的最新模拟日期为终点，而不是真实今日。
    const maxRows = await sequelize.query(
      `SELECT DATE_FORMAT(MAX(o.sim_date), '%Y-%m-%d') AS max_date
       ${OBSERVATION_FROM}
       ${whereSql(baseConditions.conditions)}`,
      { replacements: baseConditions.replacements, type: QueryTypes.SELECT },
    )
    const maxSimDate = maxRows[0]?.max_date ?? null
    if (!endDate) {
      endDate = maxSimDate || (startDate ? shiftDateString(startDate, TREND_DEFAULT_DAYS - 1) : getTodayDateString())
    }
    if (!startDate) startDate = shiftDateString(endDate, -(TREND_DEFAULT_DAYS - 1))
    if (startDate > endDate) {
      throw new AppError(40001, '开始日期不能晚于结束日期', 400)
    }
    if (daysBetween(startDate, endDate) > TREND_MAX_DAYS) {
      throw new AppError(40001, `日期范围不能超过 ${TREND_MAX_DAYS} 天`, 400)
    }
  }
  const range = {
    startDate,
    endDate,
    endExclusive: shiftDateString(endDate, 1),
  }
  const conditions = [...baseConditions.conditions]
  const replacements = { ...baseConditions.replacements }
  addDateConditions(conditions, replacements, range, 'o.sim_date')

  const bucketExpression = buildBucketExpression('o.sim_date', groupBy)
  const rows = await sequelize.query(
    `SELECT ${bucketExpression} AS bucket,
            ROUND(AVG(o.value), 2) AS avg_value,
            MIN(o.value) AS min_value,
            MAX(o.value) AS max_value,
            COUNT(*) AS sample_count,
            MAX(o.unit) AS unit
       ${OBSERVATION_FROM}
       ${whereSql(conditions)}
      GROUP BY ${bucketExpression}
      ORDER BY bucket ASC`,
    { replacements, type: QueryTypes.SELECT },
  )

  const unit = rows[0]?.unit ?? METRIC_UNITS[base.metricKey] ?? ''
  const normalizedRows = rows.map((row) => {
    const bucket = String(row.bucket)
    return {
      bucket,
      label: bucketLabel(bucket, groupBy),
      avg: round2(row.avg_value),
      min: round2(row.min_value),
      max: round2(row.max_value),
      count: toCount(row.sample_count),
    }
  })
  const labels = normalizedRows.map((row) => row.label)
  const series = normalizedRows.length
    ? [
        {
          key: 'avg',
          name: '平均值',
          unit,
          data: normalizedRows.map((row) => row.avg),
        },
        {
          key: 'min',
          name: '最小值',
          unit,
          data: normalizedRows.map((row) => row.min),
        },
        {
          key: 'max',
          name: '最大值',
          unit,
          data: normalizedRows.map((row) => row.max),
        },
        {
          key: 'count',
          name: '样本数',
          unit: '条',
          data: normalizedRows.map((row) => row.count),
        },
      ]
    : []

  return {
    metricKey: base.metricKey,
    unit,
    groupBy,
    startDate: range.startDate,
    endDate: range.endDate,
    filters: {
      ...base.filters,
      startDate: range.startDate,
      endDate: range.endDate,
      groupBy,
    },
    labels,
    series,
    rows: normalizedRows,
  }
}

/**
 * GET /environment-observations/:id
 * 单条详情；不存在404，跨用户403。
 */
async function getEnvironmentObservationById(id, user) {
  const observationId = parsePositiveInt(id, '观测ID')
  if (!observationId) throw new AppError(40001, '观测ID不正确', 400)
  const admin = isAdmin(user)
  const currentUserId = requireUserId(user)

  const rows = await sequelize.query(
    `${OBSERVATION_SELECT}
     ${OBSERVATION_FROM}
     WHERE o.id = :observationId
     LIMIT 1`,
    { replacements: { observationId }, type: QueryTypes.SELECT },
  )
  if (!rows.length) throw new AppError(40401, '环境观测不存在', 404)
  if (!admin && Number(rows[0].owner_user_id) !== currentUserId) {
    throw new AppError(40301, '无权访问该环境观测', 403)
  }
  return serializeObservation(rows[0])
}

module.exports = {
  METRIC_KEYS,
  METRIC_UNITS,
  listEnvironmentObservations,
  getLatestEnvironmentObservations,
  getEnvironmentObservationTrend,
  getEnvironmentObservationById,
}

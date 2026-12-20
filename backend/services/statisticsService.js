// 2.0 农业数据统计服务（只读聚合，不建统计表）。
// 口径（设计 3.16 / 6.7）：
// - 基础采收产量：harvest_records.yield / harvest_area，按 harvest_date 过滤；
// - 模拟产量/风险/预警：仅 simulation_reports.status='approved' 对应的 run_batches 与 warnings；
//   预计/调整产量、受累批次与减产按报告审核通过时间 reviewed_at 过滤，预警按 warning_date 过滤；
// - 报告通过率：approved / (approved + rejected + voided)，分母为 0 时返回 null，不纳入 draft/pending_review；
// - 日期过滤为 [startDate, endDate + 1天)；比率返回 0—1 小数；无数据时产量类返回 null，计数类返回 0。
// 所有 SQL 使用 Sequelize 命名替换参数，表名/列名固定白名单，不拼接用户输入。
const { QueryTypes } = require('sequelize')
const { sequelize } = require('../models')
const AppError = require('../utils/AppError')
const { isAdmin, userId: getUserId } = require('./scopeService')
const { isDateOnlyString } = require('../utils/validators')
const { shiftDateString } = require('../utils/timeRange')
const { toZonedIsoString } = require('../utils/datetime')

const STATISTICS_GROUP_BY = ['day', 'week', 'month', 'season']
const STATISTICS_DIMENSIONS = ['farm', 'crop', 'region', 'climate', 'user']
const MAX_STATISTICS_RANGE_DAYS = 3660
const SEASON_NAMES = ['春', '夏', '秋', '冬']

// ---------------------------------------------------------------------------
// 通用参数 / 数值 / 日期工具
// ---------------------------------------------------------------------------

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

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function toCount(value) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

function roundTo(value, digits) {
  const number = toNumberOrNull(value)
  if (number === null) return null
  const factor = 10 ** digits
  return Math.round((number + Number.EPSILON) * factor) / factor
}

function round2(value) {
  return roundTo(value, 2)
}

function round4(value) {
  return roundTo(value, 4)
}

function daysBetween(startDate, endDate) {
  const toUtc = (value) => {
    const [year, month, day] = value.split('-').map(Number)
    return Date.UTC(year, month - 1, day)
  }
  return Math.round((toUtc(endDate) - toUtc(startDate)) / 86400000) + 1
}

function parseDateRange(filters = {}, { maxDays = MAX_STATISTICS_RANGE_DAYS } = {}) {
  const pick = (primary, fallback) => {
    if (primary !== undefined && primary !== null && primary !== '') return primary
    if (fallback !== undefined && fallback !== null && fallback !== '') return fallback
    return null
  }
  const startRaw = pick(filters.startDate, filters.start)
  const endRaw = pick(filters.endDate, filters.end)
  const normalize = (raw, label) => {
    if (raw === null) return null
    const text = String(raw).trim()
    if (!isDateOnlyString(text)) {
      throw new AppError(40001, `${label}格式不正确，应为YYYY-MM-DD`, 400)
    }
    return text
  }
  const startDate = normalize(startRaw, '开始日期')
  const endDate = normalize(endRaw, '结束日期')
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

function normalizeGroupBy(value, defaultValue = 'month') {
  const groupBy =
    value === undefined || value === null || value === '' ? defaultValue : String(value).trim()
  if (!STATISTICS_GROUP_BY.includes(groupBy)) {
    throw new AppError(40001, '日期聚合粒度不正确', 400)
  }
  return groupBy
}

function normalizeDimension(value) {
  const dimension =
    value === undefined || value === null || value === '' ? 'farm' : String(value).trim()
  if (!STATISTICS_DIMENSIONS.includes(dimension)) {
    throw new AppError(40001, '统计维度不正确', 400)
  }
  return dimension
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
      throw new AppError(40001, '日期聚合粒度不正确', 400)
  }
}

function bucketLabel(bucket, groupBy) {
  if (groupBy === 'season') {
    const match = /^(\d{4})-S([1-4])$/.exec(String(bucket))
    if (match) return `${match[1]}年${SEASON_NAMES[Number(match[2]) - 1]}季`
  }
  return String(bucket)
}

// ---------------------------------------------------------------------------
// 数据范围与筛选
// ---------------------------------------------------------------------------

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

async function assertBatchAccess(batchId, admin, currentUserId) {
  const rows = await sequelize.query(
    `SELECT b.id, f.owner_user_id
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
}

function buildScopeReplacements(scope) {
  const replacements = {}
  if (scope.ownerUserId) replacements.scopeOwnerUserId = scope.ownerUserId
  if (scope.farmId) replacements.scopeFarmId = scope.farmId
  if (scope.cropId) replacements.scopeCropId = scope.cropId
  if (scope.regionId) replacements.scopeRegionId = scope.regionId
  if (scope.batchId) replacements.scopeBatchId = scope.batchId
  if (scope.climateLocationId) replacements.scopeClimateLocationId = scope.climateLocationId
  if (scope.startDate) replacements.startDate = scope.startDate
  if (scope.endExclusive) replacements.endExclusive = scope.endExclusive
  return replacements
}

/**
 * 统一解析统计筛选与数据范围。
 * 普通用户强制 owner_user_id=当前用户；管理员可选 userId 过滤。传入他人农场/区域/批次ID返回403。
 */
async function buildStatisticsScope(filters = {}, user) {
  const admin = isAdmin(user)
  const currentUserId = requireUserId(user)
  const requestedUserId = parsePositiveInt(filters.userId, '用户ID')
  if (!admin && requestedUserId && requestedUserId !== currentUserId) {
    throw new AppError(40301, '无权查看其他用户的数据', 403)
  }
  const effectiveUserId = admin ? requestedUserId : currentUserId

  const farmId = parsePositiveInt(filters.farmId, '农场ID')
  const cropId = parsePositiveInt(filters.cropId, '作物ID')
  const regionId = parsePositiveInt(filters.regionId, '区域ID')
  const batchId = parsePositiveInt(filters.batchId, '批次ID')
  const climateLocationId = parsePositiveInt(filters.climateLocationId, '气候场景ID')

  if (farmId) await assertFarmAccess(farmId, admin, currentUserId)
  if (regionId) await assertRegionAccess(regionId, admin, currentUserId)
  if (batchId) await assertBatchAccess(batchId, admin, currentUserId)

  const range = parseDateRange(filters)

  const scope = {
    admin,
    currentUserId,
    ownerUserId: admin ? effectiveUserId : currentUserId,
    userId: effectiveUserId,
    farmId,
    cropId,
    regionId,
    batchId,
    climateLocationId,
    startDate: range.startDate,
    endDate: range.endDate,
    endExclusive: range.endExclusive,
    scope: admin ? 'all' : 'self',
    filters: {
      userId: effectiveUserId,
      farmId,
      cropId,
      regionId,
      batchId,
      climateLocationId,
      startDate: range.startDate,
      endDate: range.endDate,
    },
  }
  scope.replacements = buildScopeReplacements(scope)
  return scope
}

// ---------------------------------------------------------------------------
// SQL 条件片段（表别名均为代码内固定值）
// ---------------------------------------------------------------------------

function farmConditions(scope, alias = 'f') {
  const conditions = []
  if (scope.ownerUserId) conditions.push(`${alias}.owner_user_id = :scopeOwnerUserId`)
  if (scope.farmId) conditions.push(`${alias}.id = :scopeFarmId`)
  if (scope.climateLocationId) {
    conditions.push(`${alias}.climate_location_id = :scopeClimateLocationId`)
  }
  return conditions
}

function productionConditions(scope, batchAlias = 'b') {
  const conditions = []
  if (scope.cropId) conditions.push(`${batchAlias}.crop_id = :scopeCropId`)
  if (scope.regionId) conditions.push(`${batchAlias}.region_id = :scopeRegionId`)
  if (scope.batchId) conditions.push(`${batchAlias}.id = :scopeBatchId`)
  return conditions
}

function regionFilterConditions(scope, regionAlias = 'r') {
  const conditions = []
  if (scope.cropId) conditions.push(`${regionAlias}.crop_id = :scopeCropId`)
  if (scope.regionId) conditions.push(`${regionAlias}.id = :scopeRegionId`)
  if (scope.batchId) {
    conditions.push(
      `EXISTS (SELECT 1 FROM planting_batches pbf WHERE pbf.id = :scopeBatchId AND pbf.region_id = ${regionAlias}.id)`,
    )
  }
  return conditions
}

function warningScopeConditions(scope, { batchAlias = 'wb', regionAlias = 'wr' } = {}) {
  const conditions = []
  if (scope.cropId) conditions.push(`${regionAlias}.crop_id = :scopeCropId`)
  if (scope.regionId) conditions.push(`${regionAlias}.id = :scopeRegionId`)
  if (scope.batchId) conditions.push(`${batchAlias}.id = :scopeBatchId`)
  return conditions
}

function dateConditions(scope, column) {
  const conditions = []
  if (scope.startDate) conditions.push(`${column} >= :startDate`)
  if (scope.endExclusive) conditions.push(`${column} < :endExclusive`)
  return conditions
}

function dateCaseCondition(scope, column) {
  const conditions = []
  if (scope.startDate) conditions.push(`${column} >= :startDate`)
  if (scope.endExclusive) conditions.push(`${column} < :endExclusive`)
  return conditions.length ? conditions.join(' AND ') : '1 = 1'
}

function farmRegionExistsCondition(scope, farmAlias, existsAlias) {
  if (!scope.cropId && !scope.regionId && !scope.batchId) return null
  const parts = []
  if (scope.cropId) parts.push(`${existsAlias}.crop_id = :scopeCropId`)
  if (scope.regionId) parts.push(`${existsAlias}.id = :scopeRegionId`)
  if (scope.batchId) {
    parts.push(
      `EXISTS (SELECT 1 FROM planting_batches pbf WHERE pbf.id = :scopeBatchId AND pbf.region_id = ${existsAlias}.id AND pbf.farm_id = ${farmAlias}.id)`,
    )
  }
  return `EXISTS (SELECT 1 FROM farm_regions ${existsAlias} WHERE ${existsAlias}.farm_id = ${farmAlias}.id AND ${parts.join(' AND ')})`
}

function reportBatchExistsCondition(scope, reportAlias = 'sr', prefix = 'rx') {
  if (!scope.cropId && !scope.regionId && !scope.batchId) return null
  const parts = []
  if (scope.cropId) parts.push(`${prefix}b.crop_id = :scopeCropId`)
  if (scope.regionId) parts.push(`${prefix}b.region_id = :scopeRegionId`)
  if (scope.batchId) parts.push(`${prefix}b.id = :scopeBatchId`)
  return `EXISTS (SELECT 1 FROM simulation_run_batches ${prefix}rb JOIN planting_batches ${prefix}b ON ${prefix}b.id = ${prefix}rb.batch_id WHERE ${prefix}rb.run_id = ${reportAlias}.run_id AND ${parts.join(' AND ')})`
}

function whereClause(conditions) {
  return conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

async function computeOverview(scope) {
  const replacements = scope.replacements
  const farmScope = farmConditions(scope, 'f')
  const production = productionConditions(scope, 'b')

  // 农场总面积：仅受农场级筛选与“存在匹配区域/批次”约束，不受日期限制。
  const farmAreaConditions = [...farmScope]
  const farmAreaExists = farmRegionExistsCondition(scope, 'f', 'fa')
  if (farmAreaExists) farmAreaConditions.push(farmAreaExists)

  // 区域面积：区域级筛选（作物/区域/批次）。
  const regionAreaConditions = [
    ...farmConditions(scope, 'f'),
    ...regionFilterConditions(scope, 'r'),
  ]

  const harvestConditions = [
    ...farmScope,
    ...production,
    ...dateConditions(scope, 'h.harvest_date'),
  ]

  const simulationConditions = [
    "sr.status = 'approved'",
    'b.farm_id = sr.farm_id',
    ...farmConditions(scope, 'f'),
    ...productionConditions(scope, 'b'),
    ...dateConditions(scope, 'sr.reviewed_at'),
  ]

  const warningConditions = [
    ...farmConditions(scope, 'f'),
    ...warningScopeConditions(scope),
    ...dateConditions(scope, 'w.warning_date'),
  ]

  const batchConditions = [
    ...farmScope,
    ...production,
    ...dateConditions(scope, 'b.planting_date'),
  ]

  const farmingConditions = [
    ...farmConditions(scope, 'f'),
    ...production,
    ...dateConditions(scope, 'fr.operation_date'),
  ]

  const reportConditions = [...farmConditions(scope, 'f')]
  const reportExists = reportBatchExistsCondition(scope, 'sr', 'rx')
  if (reportExists) reportConditions.push(reportExists)

  const reportAllDate = dateCaseCondition(scope, 'COALESCE(sr.submitted_at, sr.created_at)')
  const reportSubmittedDate = dateCaseCondition(scope, 'sr.submitted_at')
  const reportReviewedDate = dateCaseCondition(scope, 'sr.reviewed_at')

  const queryOptions = { replacements, type: QueryTypes.SELECT }

  const [
    farmAreaRows,
    regionAreaRows,
    harvestRows,
    simulationRows,
    warningRows,
    batchRows,
    farmingRows,
    reportRows,
  ] = await Promise.all([
    sequelize.query(
      `SELECT COALESCE(SUM(f.total_area), 0) AS total_farm_area
         FROM farms f
         ${whereClause(farmAreaConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COALESCE(SUM(r.area), 0) AS total_region_area
         FROM farm_regions r
         JOIN farms f ON f.id = r.farm_id
         ${whereClause(regionAreaConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS harvest_count,
              COALESCE(SUM(h.yield), 0) AS total_yield,
              COALESCE(SUM(h.harvest_area), 0) AS harvest_area
         FROM harvest_records h
         JOIN planting_batches b ON b.id = h.batch_id
         JOIN farms f ON f.id = b.farm_id
         ${whereClause(harvestConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS run_batch_count,
              COUNT(rb.adjusted_yield) AS adjusted_count,
              COALESCE(SUM(rb.expected_yield), 0) AS expected_yield,
              COALESCE(SUM(rb.adjusted_yield), 0) AS adjusted_yield,
              COUNT(DISTINCT CASE WHEN rb.risk_status = 'affected' THEN rb.batch_id END) AS affected_batch_count,
              COALESCE(SUM(CASE
                WHEN rb.adjusted_yield IS NOT NULL AND rb.expected_yield > rb.adjusted_yield
                THEN rb.expected_yield - rb.adjusted_yield
                ELSE 0
              END), 0) AS reduction_yield
         FROM simulation_reports sr
         JOIN simulation_runs run ON run.id = sr.run_id
         JOIN simulation_run_batches rb ON rb.run_id = run.id
         JOIN planting_batches b ON b.id = rb.batch_id AND b.farm_id = sr.farm_id
         JOIN farms f ON f.id = sr.farm_id
         JOIN farm_regions r ON r.id = b.region_id
         ${whereClause(simulationConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS warning_count,
              COALESCE(SUM(w.status = 'pending'), 0) AS pending_count,
              COALESCE(SUM(w.status = 'handled'), 0) AS handled_count,
              COALESCE(SUM(w.status = 'unhandled'), 0) AS unhandled_count,
              COALESCE(SUM(w.reminder_count), 0) AS reminder_count
         FROM simulation_warnings w
         JOIN simulation_reports sr
           ON sr.run_id = w.run_id
          AND sr.status = 'approved'
          AND sr.farm_id = w.farm_id
         JOIN simulation_runs run ON run.id = w.run_id
         JOIN farms f ON f.id = w.farm_id
         LEFT JOIN planting_batches wb ON wb.id = w.batch_id
         LEFT JOIN farm_regions wr ON wr.id = COALESCE(w.region_id, wb.region_id)
         ${whereClause(warningConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS batch_count
         FROM planting_batches b
         JOIN farms f ON f.id = b.farm_id
         ${whereClause(batchConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COUNT(*) AS farming_total,
              COALESCE(SUM(fr.status = 'planned'), 0) AS farming_planned,
              COALESCE(SUM(fr.status = 'done'), 0) AS farming_done
         FROM farming_records fr
         JOIN planting_batches b ON b.id = fr.batch_id
         JOIN farms f ON f.id = b.farm_id
         ${whereClause(farmingConditions)}`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT COALESCE(SUM(CASE WHEN ${reportAllDate} THEN 1 ELSE 0 END), 0) AS report_count,
              COALESCE(SUM(CASE WHEN sr.submitted_at IS NOT NULL AND ${reportSubmittedDate} THEN 1 ELSE 0 END), 0) AS report_submitted_count,
              COALESCE(SUM(CASE WHEN sr.status IN ('approved', 'rejected', 'voided') AND ${reportReviewedDate} THEN 1 ELSE 0 END), 0) AS reviewed_count,
              COALESCE(SUM(CASE WHEN sr.status = 'approved' AND ${reportReviewedDate} THEN 1 ELSE 0 END), 0) AS approved_count
         FROM simulation_reports sr
         JOIN farms f ON f.id = sr.farm_id
         ${whereClause(reportConditions)}`,
      queryOptions,
    ),
  ])

  const farmArea = toNumberOrNull(farmAreaRows[0]?.total_farm_area) ?? 0
  const regionArea = toNumberOrNull(regionAreaRows[0]?.total_region_area) ?? 0

  const harvestCount = toCount(harvestRows[0]?.harvest_count)
  const totalYieldRaw = toNumberOrNull(harvestRows[0]?.total_yield) ?? 0
  const harvestAreaRaw = toNumberOrNull(harvestRows[0]?.harvest_area) ?? 0

  const runBatchCount = toCount(simulationRows[0]?.run_batch_count)
  const adjustedCount = toCount(simulationRows[0]?.adjusted_count)
  const expectedYieldRaw = toNumberOrNull(simulationRows[0]?.expected_yield) ?? 0
  const adjustedYieldRaw = toNumberOrNull(simulationRows[0]?.adjusted_yield) ?? 0
  const affectedBatchCount = toCount(simulationRows[0]?.affected_batch_count)
  const reductionYieldRaw = toNumberOrNull(simulationRows[0]?.reduction_yield) ?? 0

  const warningCount = toCount(warningRows[0]?.warning_count)
  const handledCount = toCount(warningRows[0]?.handled_count)
  const unhandledCount = toCount(warningRows[0]?.unhandled_count)
  const pendingCount = toCount(warningRows[0]?.pending_count)
  const reminderCount = toCount(warningRows[0]?.reminder_count)

  const batchCount = toCount(batchRows[0]?.batch_count)
  const farmingTotal = toCount(farmingRows[0]?.farming_total)
  const farmingPlanned = toCount(farmingRows[0]?.farming_planned)
  const farmingDone = toCount(farmingRows[0]?.farming_done)

  const reportCount = toCount(reportRows[0]?.report_count)
  const reportSubmittedCount = toCount(reportRows[0]?.report_submitted_count)
  const reviewedCount = toCount(reportRows[0]?.reviewed_count)
  const approvedReportCount = toCount(reportRows[0]?.approved_count)

  const hasHarvest = harvestCount > 0
  const hasSimulation = runBatchCount > 0
  const hasWarnings = warningCount > 0
  const hasBatches = batchCount > 0
  const hasFarming = farmingTotal > 0
  const hasReports = reportCount > 0
  const adjustedAvailable = adjustedCount > 0
  const hasData =
    hasHarvest || hasSimulation || hasWarnings || hasBatches || hasFarming || hasReports

  return {
    filters: scope.filters,
    scope: scope.scope,
    hasData,
    availability: {
      harvest: hasHarvest,
      simulation: hasSimulation,
      warnings: hasWarnings,
      batches: hasBatches,
      farming: hasFarming,
      reports: hasReports,
      submittedReports: reportSubmittedCount > 0,
      reviewedReports: reviewedCount > 0,
    },
    base: {
      totalFarmArea: round2(farmArea),
      totalRegionArea: round2(regionArea),
      totalYield: hasHarvest ? round2(totalYieldRaw) : null,
      averageYieldPerMu:
        hasHarvest && harvestAreaRaw > 0 ? round2(totalYieldRaw / harvestAreaRaw) : null,
      harvestArea: round2(harvestAreaRaw),
      expectedYield: hasSimulation ? round2(expectedYieldRaw) : null,
      adjustedYield:
        hasSimulation && adjustedAvailable ? round2(adjustedYieldRaw) : null,
      actualYield: hasHarvest ? round2(totalYieldRaw) : null,
      // 损耗率（模拟口径）：(预计产量 - 调整产量) / 预计产量；预计为0或缺少调整产量时 null。
      lossRate:
        hasSimulation && adjustedAvailable && expectedYieldRaw > 0
          ? round4((expectedYieldRaw - adjustedYieldRaw) / expectedYieldRaw)
          : null,
      // 实际损耗率：(预计产量 - 实际采收产量) / 预计产量；同时需要已通过报告与采收记录。
      actualLossRate:
        hasSimulation && hasHarvest && expectedYieldRaw > 0
          ? round4((expectedYieldRaw - totalYieldRaw) / expectedYieldRaw)
          : null,
      lossRateBasis: 'adjusted',
    },
    risk: {
      warningCount,
      handledCount,
      unhandledCount,
      pendingCount,
      reminderCount,
      affectedBatchCount: hasSimulation ? affectedBatchCount : 0,
      reductionYield:
        hasSimulation && adjustedAvailable ? round2(reductionYieldRaw) : null,
    },
    process: {
      batchCount,
      farmingTotal,
      farmingDone,
      farmingPlanned,
      farmingCompletionRate:
        farmingTotal > 0 ? round4(farmingDone / farmingTotal) : null,
      reportCount,
      reportSubmittedCount,
      reportPassRate:
        reviewedCount > 0 ? round4(approvedReportCount / reviewedCount) : null,
      approvedReportCount,
    },
    generatedAt: toZonedIsoString(new Date()),
  }
}

/**
 * GET /statistics/overview
 * @param {object} filters farmId,cropId,regionId,batchId,climateLocationId,startDate,endDate,userId
 * @param {object} user 认证用户（req.user）
 */
async function getStatisticsOverview(filters = {}, user) {
  const scope = await buildStatisticsScope(filters, user)
  return computeOverview(scope)
}

// ---------------------------------------------------------------------------
// Trend
// ---------------------------------------------------------------------------

async function computeStatisticsTrend(scope, groupBy) {
  const replacements = scope.replacements
  const farmScope = farmConditions(scope, 'f')
  const production = productionConditions(scope, 'b')
  const queryOptions = { replacements, type: QueryTypes.SELECT }

  const harvestBucket = buildBucketExpression('h.harvest_date', groupBy)
  const reviewedBucket = buildBucketExpression('sr.reviewed_at', groupBy)
  const warningBucket = buildBucketExpression('w.warning_date', groupBy)
  const submittedBucket = buildBucketExpression('sr.submitted_at', groupBy)

  const harvestConditions = [
    ...farmScope,
    ...production,
    ...dateConditions(scope, 'h.harvest_date'),
  ]
  const simulationConditions = [
    "sr.status = 'approved'",
    'b.farm_id = sr.farm_id',
    ...farmConditions(scope, 'f'),
    ...productionConditions(scope, 'b'),
    ...dateConditions(scope, 'sr.reviewed_at'),
  ]
  const warningConditions = [
    ...farmConditions(scope, 'f'),
    ...warningScopeConditions(scope),
    ...dateConditions(scope, 'w.warning_date'),
  ]
  const submittedConditions = [...farmConditions(scope, 'f')]
  const submittedExists = reportBatchExistsCondition(scope, 'sr', 'rx')
  if (submittedExists) submittedConditions.push(submittedExists)
  submittedConditions.push('sr.submitted_at IS NOT NULL')
  submittedConditions.push(...dateConditions(scope, 'sr.submitted_at'))

  const [harvestRows, simulationRows, warningRows, submittedRows] = await Promise.all([
    sequelize.query(
      `SELECT ${harvestBucket} AS bucket,
              COALESCE(SUM(h.yield), 0) AS harvest_yield,
              COALESCE(SUM(h.harvest_area), 0) AS harvest_area
         FROM harvest_records h
         JOIN planting_batches b ON b.id = h.batch_id
         JOIN farms f ON f.id = b.farm_id
         ${whereClause(harvestConditions)}
        GROUP BY ${harvestBucket}
        ORDER BY bucket ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT ${reviewedBucket} AS bucket,
              COALESCE(SUM(rb.expected_yield), 0) AS expected_yield,
              COALESCE(SUM(rb.adjusted_yield), 0) AS adjusted_yield
         FROM simulation_reports sr
         JOIN simulation_runs run ON run.id = sr.run_id
         JOIN simulation_run_batches rb ON rb.run_id = run.id
         JOIN planting_batches b ON b.id = rb.batch_id AND b.farm_id = sr.farm_id
         JOIN farms f ON f.id = sr.farm_id
         ${whereClause(simulationConditions)}
        GROUP BY ${reviewedBucket}
        ORDER BY bucket ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT ${warningBucket} AS bucket, COUNT(*) AS warning_count
         FROM simulation_warnings w
         JOIN simulation_reports sr
           ON sr.run_id = w.run_id
          AND sr.status = 'approved'
          AND sr.farm_id = w.farm_id
         JOIN simulation_runs run ON run.id = w.run_id
         JOIN farms f ON f.id = w.farm_id
         LEFT JOIN planting_batches wb ON wb.id = w.batch_id
         LEFT JOIN farm_regions wr ON wr.id = COALESCE(w.region_id, wb.region_id)
         ${whereClause(warningConditions)}
        GROUP BY ${warningBucket}
        ORDER BY bucket ASC`,
      queryOptions,
    ),
    sequelize.query(
      `SELECT ${submittedBucket} AS bucket, COUNT(*) AS submitted_count
         FROM simulation_reports sr
         JOIN farms f ON f.id = sr.farm_id
         ${whereClause(submittedConditions)}
        GROUP BY ${submittedBucket}
        ORDER BY bucket ASC`,
      queryOptions,
    ),
  ])

  const bucketKeys = new Set()
  const labelMap = new Map()
  const collect = (rows) => {
    for (const row of rows) {
      const key = String(row.bucket)
      bucketKeys.add(key)
      labelMap.set(key, bucketLabel(key, groupBy))
    }
  }
  collect(harvestRows)
  collect(simulationRows)
  collect(warningRows)
  collect(submittedRows)

  const buckets = Array.from(bucketKeys).sort()
  const maps = {
    harvest: new Map(harvestRows.map((row) => [String(row.bucket), row])),
    simulation: new Map(simulationRows.map((row) => [String(row.bucket), row])),
    warning: new Map(warningRows.map((row) => [String(row.bucket), row])),
    submitted: new Map(submittedRows.map((row) => [String(row.bucket), row])),
  }

  const rows = buckets.map((bucket) => {
    const harvest = maps.harvest.get(bucket)
    const simulation = maps.simulation.get(bucket)
    const warning = maps.warning.get(bucket)
    const submitted = maps.submitted.get(bucket)
    return {
      bucket,
      label: labelMap.get(bucket),
      harvestYield: round2(harvest?.harvest_yield ?? 0),
      harvestArea: round2(harvest?.harvest_area ?? 0),
      expectedYield: round2(simulation?.expected_yield ?? 0),
      adjustedYield: round2(simulation?.adjusted_yield ?? 0),
      warningCount: toCount(warning?.warning_count),
      reportSubmittedCount: toCount(submitted?.submitted_count),
    }
  })

  const labels = rows.map((row) => row.label)
  const series = rows.length
    ? [
        {
          key: 'harvestYield',
          name: '实际产量',
          unit: 'kg',
          data: rows.map((row) => row.harvestYield),
        },
        {
          key: 'harvestArea',
          name: '采收面积',
          unit: '亩',
          data: rows.map((row) => row.harvestArea),
        },
        {
          key: 'expectedYield',
          name: '预计产量',
          unit: 'kg',
          data: rows.map((row) => row.expectedYield),
        },
        {
          key: 'adjustedYield',
          name: '调整产量',
          unit: 'kg',
          data: rows.map((row) => row.adjustedYield),
        },
        {
          key: 'warningCount',
          name: '预警数量',
          unit: '条',
          data: rows.map((row) => row.warningCount),
        },
        {
          key: 'reportSubmittedCount',
          name: '提交报告数',
          unit: '份',
          data: rows.map((row) => row.reportSubmittedCount),
        },
      ]
    : []

  return {
    groupBy,
    labels,
    series,
    rows,
    filters: {
      ...scope.filters,
      groupBy,
    },
    scope: scope.scope,
    generatedAt: toZonedIsoString(new Date()),
  }
}

/**
 * GET /statistics/trend
 * @param {object} filters 同 overview，另支持 groupBy=day|week|month|season（默认 month）
 */
async function getStatisticsTrend(filters = {}, user) {
  const scope = await buildStatisticsScope(filters, user)
  const groupBy = normalizeGroupBy(filters.groupBy || filters.granularity)
  return computeStatisticsTrend(scope, groupBy)
}

// ---------------------------------------------------------------------------
// Breakdown
// ---------------------------------------------------------------------------

function farmBasedDimension(dimension) {
  switch (dimension) {
    case 'farm':
      return {
        select: 'f.id AS dim_id, f.name AS dim_name',
        groupBy: 'f.id, f.name',
      }
    case 'climate':
      return {
        select:
          "f.climate_location_id AS dim_id, COALESCE(cl.name, '未设置气候场景') AS dim_name",
        groupBy: 'f.climate_location_id, cl.name',
      }
    case 'user':
      return {
        select:
          "f.owner_user_id AS dim_id, u.username AS owner_username, u.real_name AS owner_real_name, COALESCE(u.real_name, u.username, CONCAT('用户#', f.owner_user_id)) AS dim_name",
        groupBy: 'f.owner_user_id, u.username, u.real_name',
      }
    default:
      return null
  }
}

function batchBasedDimension(
  dimension,
  {
    cropIdExpr = 'b.crop_id',
    cropNameExpr = 'c.name',
    regionIdExpr = 'r.id',
    regionNameExpr = 'r.display_name',
  } = {},
) {
  switch (dimension) {
    case 'crop':
      return {
        select: `${cropIdExpr} AS dim_id, COALESCE(${cropNameExpr}, '未指定作物') AS dim_name`,
        groupBy: `${cropIdExpr}, ${cropNameExpr}`,
      }
    case 'region':
      return {
        select: `${regionIdExpr} AS dim_id, ${regionNameExpr} AS dim_name, f.id AS farm_id, f.name AS farm_name`,
        groupBy: `${regionIdExpr}, ${regionNameExpr}, f.id, f.name`,
      }
    default:
      return null
  }
}

function dimensionColumns(dimension, kind) {
  const farmBased = farmBasedDimension(dimension)
  if (kind === 'farmArea' || kind === 'reportSimple') return farmBased
  if (kind === 'regionArea') {
    if (farmBased) return farmBased
    return batchBasedDimension(dimension, {
      cropIdExpr: 'r.crop_id',
      cropNameExpr: 'c.name',
      regionIdExpr: 'r.id',
      regionNameExpr: 'r.display_name',
    })
  }
  if (kind === 'production' || kind === 'reportBatch') {
    if (farmBased && kind === 'production') return farmBased
    return batchBasedDimension(dimension)
  }
  if (kind === 'warning') {
    if (farmBased) return farmBased
    return batchBasedDimension(dimension, {
      cropIdExpr: 'wr.crop_id',
      cropNameExpr: 'c.name',
      regionIdExpr: 'wr.id',
      regionNameExpr: 'wr.display_name',
    })
  }
  throw new Error(`Unsupported breakdown dimension kind: ${kind}`)
}

function createBreakdownItem(dimension, row) {
  const id = row.dim_id === null || row.dim_id === undefined ? null : Number(row.dim_id)
  const key = id === null ? 'null' : String(id)
  const identity = { key, name: row.dim_name ?? null }

  if (dimension === 'farm') {
    Object.assign(identity, { farmId: id, farmName: row.dim_name ?? null })
  } else if (dimension === 'crop') {
    Object.assign(identity, { cropId: id, cropName: row.dim_name ?? null })
  } else if (dimension === 'region') {
    Object.assign(identity, {
      regionId: id,
      regionName: row.dim_name ?? null,
      farmId: row.farm_id == null ? null : Number(row.farm_id),
      farmName: row.farm_name ?? null,
    })
  } else if (dimension === 'climate') {
    Object.assign(identity, {
      climateLocationId: id,
      climateLocationName: row.dim_name ?? null,
    })
  } else if (dimension === 'user') {
    Object.assign(identity, {
      userId: id,
      username: row.owner_username ?? null,
      realName: row.owner_real_name ?? null,
    })
  }

  return {
    ...identity,
    farmArea: dimension === 'crop' || dimension === 'region' ? null : 0,
    regionArea: 0,
    area: 0,
    harvestCount: 0,
    harvestYield: null,
    harvestArea: 0,
    averageYieldPerMu: null,
    simulationBatchCount: 0,
    adjustedBatchCount: 0,
    expectedYield: null,
    adjustedYield: null,
    reductionYield: null,
    affectedBatchCount: 0,
    warningCount: 0,
    pendingCount: 0,
    handledCount: 0,
    unhandledCount: 0,
    reminderCount: 0,
    batchCount: 0,
    farmingTotal: 0,
    farmingPlanned: 0,
    farmingDone: 0,
    farmingCompletionRate: null,
    reportCount: 0,
    reportSubmittedCount: 0,
    reviewedReportCount: 0,
    approvedReportCount: 0,
    reportPassRate: null,
    hasData: false,
  }
}

function mergeName(item, row) {
  if (item.name === null && row.dim_name !== undefined && row.dim_name !== null) {
    item.name = row.dim_name
  }
  if (item.farmId === null && row.farm_id !== undefined && row.farm_id !== null) {
    item.farmId = Number(row.farm_id)
  }
  if (item.farmName === null && row.farm_name !== undefined && row.farm_name !== null) {
    item.farmName = row.farm_name
  }
  if (item.username === null && row.owner_username !== undefined) {
    item.username = row.owner_username
  }
  if (item.realName === null && row.owner_real_name !== undefined) {
    item.realName = row.owner_real_name
  }
}

async function computeStatisticsBreakdown(scope, dimension) {
  const replacements = scope.replacements
  const queryOptions = { replacements, type: QueryTypes.SELECT }
  const farmScope = farmConditions(scope, 'f')
  const production = productionConditions(scope, 'b')

  const queries = []

  // 1) 农场面积（仅 farm/climate/user 维度有农场总面积语义）。
  const farmAreaDim = dimensionColumns(dimension, 'farmArea')
  if (farmAreaDim) {
    const conditions = [...farmScope]
    const exists = farmRegionExistsCondition(scope, 'f', 'fa')
    if (exists) conditions.push(exists)
    queries.push(
      sequelize
        .query(
          `SELECT ${farmAreaDim.select}, COALESCE(SUM(f.total_area), 0) AS farm_area
             FROM farms f
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${farmAreaDim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'farmArea', rows })),
    )
  }

  // 2) 区域面积。
  const regionAreaDim = dimensionColumns(dimension, 'regionArea')
  {
    const conditions = [...farmConditions(scope, 'f'), ...regionFilterConditions(scope, 'r')]
    queries.push(
      sequelize
        .query(
          `SELECT ${regionAreaDim.select}, COALESCE(SUM(r.area), 0) AS region_area
             FROM farm_regions r
             JOIN farms f ON f.id = r.farm_id
             LEFT JOIN crops c ON c.id = r.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${regionAreaDim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'regionArea', rows })),
    )
  }

  // 3) 采收（实际产量/采收面积）。
  {
    const dim = dimensionColumns(dimension, 'production')
    const conditions = [
      ...farmScope,
      ...production,
      ...dateConditions(scope, 'h.harvest_date'),
    ]
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select},
                  COUNT(*) AS harvest_count,
                  COALESCE(SUM(h.yield), 0) AS harvest_yield,
                  COALESCE(SUM(h.harvest_area), 0) AS harvest_area
             FROM harvest_records h
             JOIN planting_batches b ON b.id = h.batch_id
             JOIN farm_regions r ON r.id = b.region_id
             JOIN farms f ON f.id = b.farm_id
             JOIN crops c ON c.id = b.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'harvest', rows })),
    )
  }

  // 4) 已通过报告的模拟结果（预计/调整产量、受累批次、减产）。
  {
    const dim = dimensionColumns(dimension, 'production')
    const conditions = [
      "sr.status = 'approved'",
      'b.farm_id = sr.farm_id',
      ...farmScope,
      ...production,
      ...dateConditions(scope, 'sr.reviewed_at'),
    ]
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select},
                  COUNT(*) AS simulation_batch_count,
                  COUNT(rb.adjusted_yield) AS adjusted_batch_count,
                  COALESCE(SUM(rb.expected_yield), 0) AS expected_yield,
                  COALESCE(SUM(rb.adjusted_yield), 0) AS adjusted_yield,
                  COUNT(DISTINCT CASE WHEN rb.risk_status = 'affected' THEN rb.batch_id END) AS affected_batch_count,
                  COALESCE(SUM(CASE
                    WHEN rb.adjusted_yield IS NOT NULL AND rb.expected_yield > rb.adjusted_yield
                    THEN rb.expected_yield - rb.adjusted_yield
                    ELSE 0
                  END), 0) AS reduction_yield
             FROM simulation_reports sr
             JOIN simulation_runs run ON run.id = sr.run_id
             JOIN simulation_run_batches rb ON rb.run_id = run.id
             JOIN planting_batches b ON b.id = rb.batch_id AND b.farm_id = sr.farm_id
             JOIN farm_regions r ON r.id = b.region_id
             JOIN farms f ON f.id = sr.farm_id
             JOIN crops c ON c.id = b.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'simulation', rows })),
    )
  }

  // 5) 预警（仅已通过报告对应运行）。
  {
    const dim = dimensionColumns(dimension, 'warning')
    const conditions = [
      ...farmScope,
      ...warningScopeConditions(scope),
      ...dateConditions(scope, 'w.warning_date'),
    ]
    if (dimension === 'crop') conditions.push('wr.crop_id IS NOT NULL')
    if (dimension === 'region') conditions.push('wr.id IS NOT NULL')
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select},
                  COUNT(*) AS warning_count,
                  COALESCE(SUM(w.status = 'pending'), 0) AS pending_count,
                  COALESCE(SUM(w.status = 'handled'), 0) AS handled_count,
                  COALESCE(SUM(w.status = 'unhandled'), 0) AS unhandled_count,
                  COALESCE(SUM(w.reminder_count), 0) AS reminder_count
             FROM simulation_warnings w
             JOIN simulation_reports sr
               ON sr.run_id = w.run_id
              AND sr.status = 'approved'
              AND sr.farm_id = w.farm_id
             JOIN farms f ON f.id = w.farm_id
             LEFT JOIN planting_batches wb ON wb.id = w.batch_id
             LEFT JOIN farm_regions wr ON wr.id = COALESCE(w.region_id, wb.region_id)
             LEFT JOIN crops c ON c.id = wr.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'warning', rows })),
    )
  }

  // 6) 批次数量。
  {
    const dim = dimensionColumns(dimension, 'production')
    const conditions = [...farmScope, ...production, ...dateConditions(scope, 'b.planting_date')]
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select}, COUNT(*) AS batch_count
             FROM planting_batches b
             JOIN farm_regions r ON r.id = b.region_id
             JOIN farms f ON f.id = b.farm_id
             JOIN crops c ON c.id = b.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'batches', rows })),
    )
  }

  // 7) 农事完成情况。
  {
    const dim = dimensionColumns(dimension, 'production')
    const conditions = [
      ...farmScope,
      ...production,
      ...dateConditions(scope, 'fr.operation_date'),
    ]
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select},
                  COUNT(*) AS farming_total,
                  COALESCE(SUM(fr.status = 'planned'), 0) AS farming_planned,
                  COALESCE(SUM(fr.status = 'done'), 0) AS farming_done
             FROM farming_records fr
             JOIN planting_batches b ON b.id = fr.batch_id
             JOIN farm_regions r ON r.id = b.region_id
             JOIN farms f ON f.id = b.farm_id
             JOIN crops c ON c.id = b.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'farming', rows })),
    )
  }

  // 8) 报告数量与通过率。
  const reportAllDate = dateCaseCondition(scope, 'COALESCE(sr.submitted_at, sr.created_at)')
  const reportSubmittedDate = dateCaseCondition(scope, 'sr.submitted_at')
  const reportReviewedDate = dateCaseCondition(scope, 'sr.reviewed_at')
  if (dimension === 'farm' || dimension === 'climate' || dimension === 'user') {
    const dim = dimensionColumns(dimension, 'reportSimple')
    const conditions = [...farmConditions(scope, 'f')]
    const exists = reportBatchExistsCondition(scope, 'sr', 'rx')
    if (exists) conditions.push(exists)
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select},
                  COALESCE(SUM(CASE WHEN ${reportAllDate} THEN 1 ELSE 0 END), 0) AS report_count,
                  COALESCE(SUM(CASE WHEN sr.submitted_at IS NOT NULL AND ${reportSubmittedDate} THEN 1 ELSE 0 END), 0) AS report_submitted_count,
                  COALESCE(SUM(CASE WHEN sr.status IN ('approved', 'rejected', 'voided') AND ${reportReviewedDate} THEN 1 ELSE 0 END), 0) AS reviewed_count,
                  COALESCE(SUM(CASE WHEN sr.status = 'approved' AND ${reportReviewedDate} THEN 1 ELSE 0 END), 0) AS approved_count
             FROM simulation_reports sr
             JOIN farms f ON f.id = sr.farm_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'reports', rows })),
    )
  } else {
    // 报告按其运行批次归属到作物/区域；同一报告跨多个批次时按报告去重计数。
    const dim = dimensionColumns(dimension, 'reportBatch')
    const conditions = [
      'b.farm_id = sr.farm_id',
      ...farmConditions(scope, 'f'),
      ...productionConditions(scope, 'b'),
    ]
    queries.push(
      sequelize
        .query(
          `SELECT ${dim.select},
                  COUNT(DISTINCT CASE WHEN ${reportAllDate} THEN sr.id END) AS report_count,
                  COUNT(DISTINCT CASE WHEN sr.submitted_at IS NOT NULL AND ${reportSubmittedDate} THEN sr.id END) AS report_submitted_count,
                  COUNT(DISTINCT CASE WHEN sr.status IN ('approved', 'rejected', 'voided') AND ${reportReviewedDate} THEN sr.id END) AS reviewed_count,
                  COUNT(DISTINCT CASE WHEN sr.status = 'approved' AND ${reportReviewedDate} THEN sr.id END) AS approved_count
             FROM simulation_reports sr
             JOIN simulation_runs run ON run.id = sr.run_id
             JOIN simulation_run_batches rb ON rb.run_id = run.id
             JOIN planting_batches b ON b.id = rb.batch_id AND b.farm_id = sr.farm_id
             JOIN farm_regions r ON r.id = b.region_id
             JOIN farms f ON f.id = sr.farm_id
             JOIN crops c ON c.id = b.crop_id
             LEFT JOIN climate_locations cl ON cl.id = f.climate_location_id
             LEFT JOIN users u ON u.id = f.owner_user_id
             ${whereClause(conditions)}
            GROUP BY ${dim.groupBy}`,
          queryOptions,
        )
        .then((rows) => ({ kind: 'reports', rows })),
    )
  }

  const results = await Promise.all(queries)
  const items = new Map()

  const touch = (row) => {
    const id = row.dim_id === null || row.dim_id === undefined ? null : Number(row.dim_id)
    const key = id === null ? 'null' : String(id)
    if (!items.has(key)) items.set(key, createBreakdownItem(dimension, row))
    const item = items.get(key)
    mergeName(item, row)
    return item
  }

  for (const result of results) {
    for (const row of result.rows) {
      const item = touch(row)
      if (result.kind === 'farmArea') {
        item.farmArea = round2(row.farm_area)
      } else if (result.kind === 'regionArea') {
        item.regionArea = round2(row.region_area)
      } else if (result.kind === 'harvest') {
        item.harvestCount = toCount(row.harvest_count)
        item.harvestYield = round2(row.harvest_yield)
        item.harvestArea = round2(row.harvest_area)
      } else if (result.kind === 'simulation') {
        item.simulationBatchCount = toCount(row.simulation_batch_count)
        item.adjustedBatchCount = toCount(row.adjusted_batch_count)
        item.expectedYield = round2(row.expected_yield)
        item.adjustedYield =
          item.adjustedBatchCount > 0 ? round2(row.adjusted_yield) : null
        item.affectedBatchCount = toCount(row.affected_batch_count)
        item.reductionYield =
          item.adjustedBatchCount > 0 ? round2(row.reduction_yield) : null
      } else if (result.kind === 'warning') {
        item.warningCount = toCount(row.warning_count)
        item.pendingCount = toCount(row.pending_count)
        item.handledCount = toCount(row.handled_count)
        item.unhandledCount = toCount(row.unhandled_count)
        item.reminderCount = toCount(row.reminder_count)
      } else if (result.kind === 'batches') {
        item.batchCount = toCount(row.batch_count)
      } else if (result.kind === 'farming') {
        item.farmingTotal = toCount(row.farming_total)
        item.farmingPlanned = toCount(row.farming_planned)
        item.farmingDone = toCount(row.farming_done)
      } else if (result.kind === 'reports') {
        item.reportCount = toCount(row.report_count)
        item.reportSubmittedCount = toCount(row.report_submitted_count)
        item.reviewedReportCount = toCount(row.reviewed_count)
        item.approvedReportCount = toCount(row.approved_count)
      }
    }
  }

  const list = Array.from(items.values()).map((item) => {
    if (item.harvestCount === 0) {
      item.harvestYield = null
      item.harvestArea = 0
      item.averageYieldPerMu = null
    } else {
      item.averageYieldPerMu =
        item.harvestArea > 0 ? round2(item.harvestYield / item.harvestArea) : null
    }
    if (item.simulationBatchCount === 0) {
      item.expectedYield = null
      item.adjustedYield = null
      item.reductionYield = null
      item.affectedBatchCount = 0
    } else if (item.adjustedBatchCount === 0) {
      item.adjustedYield = null
      item.reductionYield = null
    }
    if (item.farmArea !== null) {
      item.area = round2(item.farmArea)
    } else {
      item.area = round2(item.regionArea)
    }
    item.farmingCompletionRate =
      item.farmingTotal > 0 ? round4(item.farmingDone / item.farmingTotal) : null
    item.reportPassRate =
      item.reviewedReportCount > 0
        ? round4(item.approvedReportCount / item.reviewedReportCount)
        : null
    item.hasData =
      item.harvestCount > 0 ||
      item.simulationBatchCount > 0 ||
      item.warningCount > 0 ||
      item.batchCount > 0 ||
      item.farmingTotal > 0 ||
      item.reportCount > 0
    return item
  })

  list.sort((left, right) => {
    const byHarvest = (right.harvestYield ?? -1) - (left.harvestYield ?? -1)
    if (byHarvest !== 0) return byHarvest
    const byExpected = (right.expectedYield ?? -1) - (left.expectedYield ?? -1)
    if (byExpected !== 0) return byExpected
    const byArea = (right.regionArea ?? 0) - (left.regionArea ?? 0)
    if (byArea !== 0) return byArea
    return String(left.key).localeCompare(String(right.key))
  })

  const overview = await computeOverview(scope)
  const total = {
    farmArea: overview.base.totalFarmArea,
    regionArea: overview.base.totalRegionArea,
    area: overview.base.totalFarmArea,
    harvestYield: overview.base.totalYield,
    harvestArea: overview.base.harvestArea,
    averageYieldPerMu: overview.base.averageYieldPerMu,
    expectedYield: overview.base.expectedYield,
    adjustedYield: overview.base.adjustedYield,
    warningCount: overview.risk.warningCount,
    pendingCount: overview.risk.pendingCount,
    handledCount: overview.risk.handledCount,
    unhandledCount: overview.risk.unhandledCount,
    reminderCount: overview.risk.reminderCount,
    affectedBatchCount: overview.risk.affectedBatchCount,
    reductionYield: overview.risk.reductionYield,
    batchCount: overview.process.batchCount,
    farmingTotal: overview.process.farmingTotal,
    farmingPlanned: overview.process.farmingPlanned,
    farmingDone: overview.process.farmingDone,
    farmingCompletionRate: overview.process.farmingCompletionRate,
    reportCount: overview.process.reportCount,
    reportSubmittedCount: overview.process.reportSubmittedCount,
    approvedReportCount: overview.process.approvedReportCount,
    reportPassRate: overview.process.reportPassRate,
  }

  return {
    dimension,
    filters: scope.filters,
    scope: scope.scope,
    hasData: overview.hasData,
    total,
    list,
    generatedAt: toZonedIsoString(new Date()),
  }
}

/**
 * GET /statistics/breakdown
 * @param {object} filters 同 overview，另支持 dimension=farm|crop|region|climate|user（默认 farm）
 */
async function getStatisticsBreakdown(filters = {}, user) {
  const scope = await buildStatisticsScope(filters, user)
  const dimension = normalizeDimension(filters.dimension || filters.groupBy)
  return computeStatisticsBreakdown(scope, dimension)
}

module.exports = {
  STATISTICS_GROUP_BY,
  STATISTICS_DIMENSIONS,
  getStatisticsOverview,
  getStatisticsTrend,
  getStatisticsBreakdown,
}

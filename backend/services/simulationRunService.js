'use strict'

/**
 * 模拟运行服务：启动、按日推进、模式切换、结束、复算与自动模式后台 Worker。
 *
 * - 纯逻辑（随机、环境、灾害、阈值、产量）全部复用 simulationEngine.js；
 * - 按日推进以单个模拟日为一个事务，提交后才计为完成；
 * - 运行创建/推进/结束与配置版本、气候快照、批次快照、报告草稿保持一致；
 * - 自动模式通过进程内 Worker 推进（不引入外部队列），服务重启后扫描继续。
 */

const crypto = require('node:crypto')
const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  User,
  Crop,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  SimulationConfigMetric,
  SimulationDetector,
  PlantingBatch,
  FarmingRecord,
  FarmingRecordOperator,
  CropOperationTemplate,
  SimulationRun,
  SimulationRunBatch,
  SimulationWarning,
  SimulationReport,
  EnvironmentObservation,
  CropCondition,
  ClimateLocation,
  ClimateSeasonProfile,
  ClimateHazardProfile,
} = require('../models')
const engine = require('./simulationEngine')
const configService = require('./configService')
const simulationPlanService = require('./simulationPlanService')
const notificationService = require('./notificationService')
const operationLogService = require('./operationLogService')
const scopeService = require('./scopeService')
const socket = require('../sockets')
const AppError = require('../utils/AppError')
const logger = require('../utils/logger')
const { parsePagination } = require('../utils/pagination')
const { shiftDateString } = require('../utils/timeRange')
const { isDateOnlyString } = require('../utils/validators')

const ALGORITHM_VERSION = engine.ALGORITHM_VERSION
const VALID_MODES = ['auto', 'manual']
const VALID_RUN_STATUSES = ['running', 'paused', 'completed', 'voided']
const VALID_METHODS = [...engine.EXTERNAL_METHODS, ...engine.CONTROLLED_METHODS]
const VALID_METHOD_SET = new Set(VALID_METHODS)
const MAX_MANUAL_DAYS = 5
const MAX_DURATION_DAYS = 3650
const PROGRESS_EVENT_INTERVAL_MS =
  Number(process.env.SIMULATION_PROGRESS_EVENT_INTERVAL_MS) || 1000
const AUTO_STEP_INTERVAL_MS = Math.max(
  0,
  Number(
    process.env.SIMULATION_STEP_INTERVAL_MS === undefined
      ? 1000
      : process.env.SIMULATION_STEP_INTERVAL_MS,
  ) || 0,
)
const WORKER_DISABLED = process.env.SIMULATION_WORKER_DISABLED === 'true'
const HAZARD_LEAD_DAYS = engine.HAZARD_LEAD_DAYS

// ---------------------------------------------------------------------------
// 通用小工具
// ---------------------------------------------------------------------------

function asPlain(row) {
  if (!row) return row
  return typeof row.get === 'function' ? row.get({ plain: true }) : row
}

function parseSimId(value, label = 'ID') {
  const number = Number(value)
  if (!Number.isInteger(number) || number <= 0) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return number
}

function parseOptionalSimId(value, label = 'ID') {
  if (value === undefined || value === null || value === '') return null
  return parseSimId(value, label)
}

function toDateOnly(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'string') return value.slice(0, 10)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  return shifted.toISOString().slice(0, 10)
}

function daysBetweenDateOnly(startDate, endDate) {
  const start = Date.parse(`${toDateOnly(startDate)}T00:00:00Z`)
  const end = Date.parse(`${toDateOnly(endDate)}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  return Math.round((end - start) / 86400000)
}

function iso(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000)
  return `${shifted.toISOString().slice(0, 19)}+08:00`
}

function numOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function round2(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round((number + Number.EPSILON) * 100) / 100
}

function boolFlag(value) {
  return value === true || value === 1 || value === '1' || value === 'true'
}

function parseBooleanInput(value, label) {
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  throw new AppError(40001, `${label}必须为布尔值`, 400)
}

function parseDateOnlyValue(value, label) {
  if (!isDateOnlyString(value)) {
    throw new AppError(40001, `${label}格式不正确，应为 YYYY-MM-DD`, 400)
  }
  return value
}

function parseOptionalDateOnlyValue(value, label) {
  if (value === undefined || value === null || value === '') return null
  return parseDateOnlyValue(value, label)
}

function parseDateRangeQuery(query = {}, startKey = 'startDate', endKey = 'endDate', startLabel = '开始日期', endLabel = '结束日期') {
  const startDate = parseOptionalDateOnlyValue(query[startKey], startLabel)
  const endDate = parseOptionalDateOnlyValue(query[endKey], endLabel)
  if (startDate && endDate && endDate < startDate) {
    throw new AppError(40001, `${startLabel}不能晚于${endLabel}`, 400)
  }
  return { startDate, endDate }
}

function dateFieldWhere(field, startDate, endDate) {
  if (startDate && endDate) return { [field]: { [Op.between]: [startDate, endDate] } }
  if (startDate) return { [field]: { [Op.gte]: startDate } }
  if (endDate) return { [field]: { [Op.lte]: endDate } }
  return {}
}

function userRoles(user) {
  if (Array.isArray(user?.roles) && user.roles.length > 0) return user.roles
  if (Array.isArray(user?.user?.roles)) return user.user.roles
  return []
}

function isAdminUser(user) {
  if (userRoles(user).some((role) => role.code === 'admin' && role.status !== 'disabled')) {
    return true
  }
  // accessService 未在顶层携带 roles 时，data:view-all 仅内置 admin 角色拥有。
  return Boolean(Array.isArray(user?.permissions) && user.permissions.includes('data:view-all'))
}

function currentUserId(user) {
  const value = user?.user?.id ?? user?.id ?? null
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : null
}

function actorUsername(user) {
  return user?.user?.username || user?.username || 'system'
}

function currentUserRealName(user) {
  return user?.user?.realName || user?.user?.username || user?.username || 'system'
}

function userBrief(row) {
  if (!row) return null
  const plain = asPlain(row)
  return {
    id: Number(plain.id),
    username: plain.username || null,
    realName: plain.realName || null,
  }
}

function parseSnapshotField(value) {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') {
    try {
      return JSON.parse(value)
    } catch (_error) {
      return null
    }
  }
  return value
}

function normalizeRuntimeConfig(config = {}) {
  const pick = (value, fallback) => {
    const number = Number(value)
    return Number.isFinite(number) ? number : fallback
  }
  return {
    envWarningConsecutiveDays: Math.max(
      1,
      Math.trunc(pick(config.envWarningConsecutiveDays, 3)),
    ),
    yieldFluctuationPct: pick(config.yieldFluctuationPct, 10),
    unhandledLossMinPct: pick(config.unhandledLossMinPct, 50),
    unhandledLossMaxPct: pick(config.unhandledLossMaxPct, 60),
    autoHandlingProbabilityPct: pick(config.autoHandlingProbabilityPct, 50),
  }
}

function climateSnapshotRuntimeConfig(snapshot) {
  const plain = parseSnapshotField(snapshot)
  if (!plain || typeof plain !== 'object') return null
  const runtime = plain.runtimeConfig
  return runtime && typeof runtime === 'object' ? runtime : null
}

async function resolveRuntimeConfigForRun(run, preloadedConfig = null) {
  const snap = climateSnapshotRuntimeConfig(run.climateSnapshot)
  if (snap) return normalizeRuntimeConfig({ ...normalizeRuntimeConfig({}), ...snap })
  const current = preloadedConfig || (await configService.getSimulationRuntimeConfig())
  return normalizeRuntimeConfig(current)
}

function writeOperationLog({ user = null, ip = null, module, action, targetType, targetId, detail, result = 'success' }) {
  return operationLogService.log({
    userId: user ? currentUserId(user) : null,
    username: user ? actorUsername(user) : 'system',
    module,
    action,
    targetType: targetType || null,
    targetId: targetId == null ? null : targetId,
    detail: detail || null,
    result,
    ip: ip || null,
  })
}

// ---------------------------------------------------------------------------
// 序列化
// ---------------------------------------------------------------------------

function serializeRun(run, extra = {}) {
  const plain = asPlain(run)
  return {
    id: Number(plain.id),
    farmId: Number(plain.farmId),
    configVersionId: Number(plain.configVersionId),
    mode: plain.mode,
    initialMode: plain.initialMode,
    status: plain.status,
    baseDate: toDateOnly(plain.baseDate),
    currentDate: toDateOnly(plain.currentDate),
    progressDays: Number(plain.progressDays || 0),
    durationDays: plain.durationDays == null ? null : Number(plain.durationDays),
    randomSeed: Number(plain.randomSeed),
    algorithmVersion: plain.algorithmVersion || ALGORITHM_VERSION,
    createdBy: plain.createdBy == null ? null : Number(plain.createdBy),
    createdPortal: plain.createdPortal,
    lastError: plain.lastError || null,
    startedAt: iso(plain.startedAt),
    finishedAt: iso(plain.finishedAt),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
    ...extra,
  }
}

function serializeRunBatch(runBatch, extra = {}) {
  const plain = asPlain(runBatch)
  return {
    id: Number(plain.id),
    runId: Number(plain.runId),
    batchId: Number(plain.batchId),
    growthStatus: plain.growthStatus,
    riskStatus: plain.riskStatus,
    expectedHarvestDate: toDateOnly(plain.expectedHarvestDate),
    area: numOrNull(plain.area),
    expectedYield: numOrNull(plain.expectedYield),
    adjustedYield: numOrNull(plain.adjustedYield),
    lossRate: numOrNull(plain.lossRate),
    unhandledWarningCount: Number(plain.unhandledWarningCount || 0),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
    ...extra,
  }
}

function serializeReportBase(report, extra = {}) {
  const plain = asPlain(report)
  return {
    id: Number(plain.id),
    runId: Number(plain.runId),
    reportNo: plain.reportNo,
    farmId: Number(plain.farmId),
    status: plain.status,
    summary: plain.summary == null ? null : plain.summary,
    totalExpectedYield: numOrNull(plain.totalExpectedYield) ?? 0,
    totalAdjustedYield: numOrNull(plain.totalAdjustedYield) ?? 0,
    submittedBy: plain.submittedBy == null ? null : Number(plain.submittedBy),
    submittedAt: iso(plain.submittedAt),
    reviewedBy: plain.reviewedBy == null ? null : Number(plain.reviewedBy),
    reviewedAt: iso(plain.reviewedAt),
    reviewComment: plain.reviewComment == null ? null : plain.reviewComment,
    lastRemindedAt: iso(plain.lastRemindedAt),
    lastRemindedBy: plain.lastRemindedBy == null ? null : Number(plain.lastRemindedBy),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
    ...extra,
  }
}

function serializeWarningEvent(warning) {
  const plain = asPlain(warning)
  return {
    warningId: Number(plain.id),
    id: Number(plain.id),
    runId: plain.runId == null ? null : Number(plain.runId),
    farmId: Number(plain.farmId),
    regionId: plain.regionId == null ? null : Number(plain.regionId),
    batchId: plain.batchId == null ? null : Number(plain.batchId),
    warningType: plain.warningType,
    hazardType: plain.hazardType || null,
    hazardLabel: plain.hazardType ? engine.HAZARD_LABELS[plain.hazardType] || null : null,
    metric: plain.metric || null,
    direction: plain.direction || null,
    severity: plain.severity,
    eventDate: toDateOnly(plain.eventDate),
    warningDate: toDateOnly(plain.warningDate),
    leadDays: Number(plain.leadDays || 0),
    probabilityPct: numOrNull(plain.probabilityPct),
    triggerValue: numOrNull(plain.triggerValue),
    status: plain.status,
    handlingMode: plain.handlingMode || null,
    handledBy: plain.handledBy == null ? null : Number(plain.handledBy),
    handledAt: iso(plain.handledAt),
    handlingAction: plain.handlingAction || null,
    affectsYield: boolFlag(plain.affectsYield),
    suggestion: engine.warningSuggestion({
      warningType: plain.warningType,
      hazardType: plain.hazardType,
      metric: plain.metric,
    }),
  }
}

function computeProgressPct(run) {
  const plain = asPlain(run)
  const duration = plain.durationDays == null ? null : Number(plain.durationDays)
  if (!duration || duration <= 0) return null
  return Math.min(100, round2((Number(plain.progressDays || 0) / duration) * 100))
}

function warningRowKey(warning) {
  const plain = asPlain(warning)
  const batchId = plain.batchId == null ? '' : Number(plain.batchId)
  if (plain.warningType === 'natural_hazard') {
    return ['natural', batchId, plain.hazardType || '', toDateOnly(plain.eventDate) || ''].join('|')
  }
  return [
    'threshold',
    batchId,
    plain.metric || '',
    plain.direction || '',
    toDateOnly(plain.eventDate) || '',
  ].join('|')
}

function warningDraftKey(draft) {
  const batchId = draft.batchId == null ? '' : Number(draft.batchId)
  if (draft.warningType === 'natural_hazard') {
    return ['natural', batchId, draft.hazardType || '', toDateOnly(draft.eventDate) || ''].join('|')
  }
  return [
    'threshold',
    batchId,
    draft.metric || '',
    draft.direction || '',
    toDateOnly(draft.eventDate) || '',
  ].join('|')
}

// ---------------------------------------------------------------------------
// 风险状态
// ---------------------------------------------------------------------------

function warningAffectsYield(warning) {
  return boolFlag(asPlain(warning)?.affectsYield)
}

/**
 * 风险规则：已有 affected 保留；否则存在 unhandled 且 affects_yield=1 -> affected；
 * 否则存在 pending -> warning；否则 normal。
 */
function computeRiskState(previousRisk, warnings = []) {
  if (previousRisk === 'affected') return 'affected'
  let hasPending = false
  let hasYieldUnhandled = false
  for (const warning of warnings) {
    const plain = asPlain(warning)
    if (plain.status === 'pending') hasPending = true
    if (plain.status === 'unhandled' && warningAffectsYield(plain)) hasYieldUnhandled = true
  }
  if (hasYieldUnhandled) return 'affected'
  if (hasPending) return 'warning'
  return 'normal'
}

function groupWarningsByBatch(warnings = []) {
  const map = new Map()
  for (const warning of warnings) {
    const plain = asPlain(warning)
    if (plain.batchId == null) continue
    const key = Number(plain.batchId)
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(plain)
  }
  return map
}

// ---------------------------------------------------------------------------
// 气候快照
// ---------------------------------------------------------------------------

function normalizePressureValue(value) {
  const raw = Number(value)
  if (!Number.isFinite(raw)) return null
  const normalized = raw > 200 ? raw / 10 : raw
  return round2(normalized)
}

async function buildClimateSnapshot(locationId, transaction) {
  if (!locationId) {
    throw new AppError(40901, '农场未关联气候场景，无法开始模拟', 409)
  }
  const location = await ClimateLocation.findByPk(locationId, { transaction })
  if (!location) {
    throw new AppError(40901, '农场关联的气候场景不存在，无法开始模拟', 409)
  }
  const [profiles, hazards] = await Promise.all([
    ClimateSeasonProfile.findAll({
      where: { climateLocationId: location.id },
      transaction,
    }),
    ClimateHazardProfile.findAll({
      where: { climateLocationId: location.id },
      transaction,
    }),
  ])
  const profileBySeason = new Map(profiles.map((row) => [row.season, row]))
  const hazardBySeason = new Map(hazards.map((row) => [row.season, row]))
  const seasons = {}
  const seasonLabels = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' }
  for (const season of engine.SEASONS) {
    const profile = profileBySeason.get(season)
    if (!profile) {
      throw new AppError(
        40901,
        `气候场景「${location.name}」缺少${seasonLabels[season] || season}季气候数据，无法开始模拟`,
        409,
      )
    }
    const fields = [
      ['气温', profile.avgTemperature],
      ['降水', profile.precipitation],
      ['风速', profile.avgWindSpeed],
      ['气压', profile.pressureAvg],
      ['氧气', profile.oxygenPct],
      ['二氧化碳', profile.co2Ppm],
      ['pH', profile.ph],
    ]
    for (const [label, value] of fields) {
      if (value === null || value === undefined || !Number.isFinite(Number(value))) {
        throw new AppError(
          40901,
          `气候场景「${location.name}」${seasonLabels[season] || season}季缺少${label}数据，无法开始模拟`,
          409,
        )
      }
    }
    const hazard = hazardBySeason.get(season)
    if (!hazard) {
      throw new AppError(
        40901,
        `气候场景「${location.name}」缺少${seasonLabels[season] || season}季灾害概率数据，无法开始模拟`,
        409,
      )
    }
    seasons[season] = {
      avgTemperature: Number(profile.avgTemperature),
      precipitation: Number(profile.precipitation),
      avgWindSpeed: Number(profile.avgWindSpeed),
      pressure: normalizePressureValue(profile.pressureAvg),
      oxygen: Number(profile.oxygenPct),
      co2: Number(profile.co2Ppm),
      ph: Number(profile.ph),
      hazards: {
        typhoon: Number(hazard.typhoonPct) || 0,
        drought: Number(hazard.droughtPct) || 0,
        heavy_rain: Number(hazard.heavyRainPct) || 0,
        heavy_snow: Number(hazard.heavySnowPct) || 0,
        sandstorm: Number(hazard.sandstormPct) || 0,
        haze: Number(hazard.hazePct) || 0,
      },
    }
  }
  return {
    locationId: Number(location.id),
    name: location.name,
    seasons,
  }
}

// ---------------------------------------------------------------------------
// 运行上下文（配置快照、批次、阈值、作物条件）
// ---------------------------------------------------------------------------

async function loadRunContext(run, farm, transaction, options = {}) {
  const useLocks = options.locks !== false
  const runBatches = await SimulationRunBatch.findAll({
    where: { runId: run.id },
    transaction,
    lock: useLocks ? transaction.LOCK.UPDATE : undefined,
    order: [
      ['batchId', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  const batchIds = runBatches.map((row) => Number(row.batchId))
  const batches = batchIds.length
    ? await PlantingBatch.findAll({
        where: { id: { [Op.in]: batchIds } },
        transaction,
        lock: useLocks ? transaction.LOCK.UPDATE : undefined,
      })
    : []
  const batchById = new Map(batches.map((row) => [Number(row.id), row]))
  const regions = await FarmRegion.findAll({
    where: { farmId: run.farmId },
    transaction,
  })
  const regionById = new Map(regions.map((row) => [Number(row.id), row]))

  const configRegionRows = await FarmConfigRegion.findAll({
    where: { configVersionId: run.configVersionId },
    transaction,
    include: [{ model: SimulationConfigMetric, as: 'metrics' }],
  })
  const configRegions = []
  const configRegionBySource = new Map()
  const metricsByConfigRegion = new Map()
  for (const row of configRegionRows) {
    const plain = asPlain(row)
    const metrics = Array.isArray(plain.metrics) ? plain.metrics.map(asPlain) : []
    delete plain.metrics
    metricsByConfigRegion.set(Number(plain.id), metrics)
    configRegions.push(plain)
    if (plain.sourceRegionId != null) {
      configRegionBySource.set(Number(plain.sourceRegionId), plain)
    }
  }
  const detectorRows = await SimulationDetector.findAll({
    where: { configVersionId: run.configVersionId },
    order: [
      ['id', 'ASC'],
    ],
    transaction,
  })
  const configRegionById = new Map(configRegions.map((row) => [Number(row.id), row]))
  const externalDetector =
    detectorRows.find(
      (detector) => detector.detectorScope === 'external' && detector.status === 'active',
    ) || null
  const regionDetectorBySourceRegion = new Map()
  for (const detector of detectorRows) {
    if (detector.detectorScope !== 'region' || detector.status !== 'active') continue
    if (detector.configRegionId == null) continue
    const configRegion = configRegionById.get(Number(detector.configRegionId))
    if (configRegion?.sourceRegionId != null) {
      regionDetectorBySourceRegion.set(Number(configRegion.sourceRegionId), detector)
    }
  }

  const cropIds = new Set()
  for (const region of configRegions) if (region.cropId) cropIds.add(Number(region.cropId))
  for (const batch of batches) if (batch.cropId) cropIds.add(Number(batch.cropId))
  const conditions = cropIds.size
    ? await CropCondition.findAll({
        where: { cropId: { [Op.in]: [...cropIds] } },
        transaction,
      })
    : []
  const conditionsByCropId = new Map()
  for (const row of conditions) {
    const plain = asPlain(row)
    const key = Number(plain.cropId)
    if (!conditionsByCropId.has(key)) conditionsByCropId.set(key, [])
    conditionsByCropId.get(key).push(plain)
  }

  const batchContexts = []
  for (const runBatch of runBatches) {
    const batch = batchById.get(Number(runBatch.batchId))
    if (!batch) continue
    const region = regionById.get(Number(batch.regionId)) || null
    const configRegion = configRegionBySource.get(Number(batch.regionId)) || null
    let method = configRegion?.plantingMethod || region?.plantingMethod || null
    if (!VALID_METHOD_SET.has(method)) method = null
    batchContexts.push({
      runBatch,
      batch,
      region,
      configRegion,
      method,
      cropId: configRegion?.cropId ?? batch.cropId ?? region?.cropId ?? null,
    })
  }

  return {
    runBatches,
    batches,
    batchById,
    regions,
    regionById,
    configRegions,
    configRegionBySource,
    metricsByConfigRegion,
    conditionsByCropId,
    batchContexts,
    externalDetector,
    regionDetectorBySourceRegion,
  }
}

// ---------------------------------------------------------------------------
// 按日计算：环境观测、自然灾害、阈值预警
// ---------------------------------------------------------------------------

function generateDayObservationSets(ctx, run, date, climateSnapshot) {
  const sets = []
  for (const configRegion of ctx.configRegions) {
    if (configRegion.sourceRegionId == null) continue
    const regionId = Number(configRegion.sourceRegionId)
    const region = ctx.regionById.get(regionId)
    const method = configRegion.plantingMethod || region?.plantingMethod || null
    if (!VALID_METHOD_SET.has(method)) continue
    if (method === 'open_field') {
      if (!ctx.externalDetector) continue
    } else if (!ctx.regionDetectorBySourceRegion?.has(regionId)) {
      continue
    }
    const thresholds = ctx.metricsByConfigRegion.get(Number(configRegion.id)) || []
    const cropConditions = conditionsFor(ctx, configRegion.cropId ?? region?.cropId)
    let environment
    try {
      environment = engine.generateEnvironmentObservations({
        seed: Number(run.randomSeed),
        farmId: Number(run.farmId),
        regionId,
        date,
        method,
        climateSnapshot,
        thresholds,
        cropConditions,
      })
    } catch (error) {
      throw new AppError(40901, `环境观测生成失败：${error.message}`, 409)
    }
    sets.push({ configRegion, regionId, method, thresholds, environment })
  }
  return sets
}

function conditionsFor(ctx, cropId) {
  if (cropId == null) return []
  return ctx.conditionsByCropId.get(Number(cropId)) || []
}

function appendHistoryDay(historyByRegion, regionId, day, retainDays) {
  let list = historyByRegion.get(regionId)
  if (!list) {
    list = []
    historyByRegion.set(regionId, list)
  }
  const index = list.findIndex((item) => item.date === day.date)
  if (index >= 0) list[index] = day
  else list.push(day)
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  while (list.length > 0 && list[0].date < shiftDateString(day.date, -retainDays)) {
    list.shift()
  }
  return list
}

async function loadObservationHistoryBeforeDay(ctx, run, startDate, endDateExclusive, transaction) {
  const regionIds = [...new Set(ctx.batchContexts.map((bc) => Number(bc.batch.regionId)))]
  const historyByRegion = new Map()
  if (!regionIds.length || !startDate || !endDateExclusive) return historyByRegion
  const rows = await EnvironmentObservation.findAll({
    where: {
      runId: run.id,
      regionId: { [Op.in]: regionIds },
      simDate: { [Op.gte]: startDate, [Op.lt]: endDateExclusive },
    },
    attributes: ['regionId', 'simDate', 'metricKey', 'value'],
    order: [
      ['simDate', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  })
  const byRegionDate = new Map()
  for (const row of rows) {
    const regionId = Number(row.regionId)
    const date = toDateOnly(row.simDate)
    const key = `${regionId}|${date}`
    if (!byRegionDate.has(key)) {
      byRegionDate.set(key, { regionId, date, metrics: [] })
    }
    byRegionDate.get(key).metrics.push({ key: row.metricKey, value: Number(row.value) })
  }
  for (const day of byRegionDate.values()) {
    let list = historyByRegion.get(day.regionId)
    if (!list) {
      list = []
      historyByRegion.set(day.regionId, list)
    }
    list.push({ date: day.date, metrics: day.metrics })
  }
  for (const list of historyByRegion.values()) {
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  }
  return historyByRegion
}

function buildNaturalHazardDrafts(ctx, run, date, climateSnapshot, options = {}) {
  const targetEventDate = shiftDateString(date, HAZARD_LEAD_DAYS)
  let occurrence
  let events
  try {
    occurrence = engine.getSeasonOccurrence(targetEventDate)
    events = engine.sampleSeasonHazards({
      seed: Number(run.randomSeed),
      farmId: Number(run.farmId),
      season: occurrence.season,
      seasonYear: occurrence.seasonYear,
      climateSnapshot,
    })
  } catch (error) {
    throw new AppError(40901, `自然灾害抽样失败：${error.message}`, 409)
  }
  const dayEvents = events.filter(
    (event) => event.occurred && toDateOnly(event.warningDate) === date,
  )
  if (!dayEvents.length) return []

  const growthOverride = options.growthStatusByBatch || null
  const runBatchInputs = []
  for (const bc of ctx.batchContexts) {
    if (!bc.method) continue
    const batchId = Number(bc.runBatch.batchId)
    const growthStatus = growthOverride && growthOverride.has(batchId)
      ? growthOverride.get(batchId)
      : bc.runBatch.growthStatus
    runBatchInputs.push({
      batchId,
      regionId: Number(bc.batch.regionId),
      farmId: Number(run.farmId),
      plantingDate: toDateOnly(bc.batch.plantingDate),
      expectedHarvestDate:
        toDateOnly(bc.runBatch.expectedHarvestDate) || toDateOnly(bc.batch.expectedHarvestDate),
      growthStatus,
      area: Number(bc.runBatch.area),
      plantingMethod: bc.method,
    })
  }
  if (!runBatchInputs.length) return []
  let drafts
  try {
    drafts = engine.evaluateNaturalHazardWarnings({
      events: dayEvents,
      runBatches: runBatchInputs,
      warningDate: date,
      baseDate: toDateOnly(run.baseDate),
      farmId: Number(run.farmId),
    })
  } catch (error) {
    throw new AppError(40901, `自然灾害预警判定失败：${error.message}`, 409)
  }
  return drafts.map((draft) => ({
    warningType: 'natural_hazard',
    farmId: Number(run.farmId),
    regionId: draft.regionId == null ? null : Number(draft.regionId),
    batchId: Number(draft.batchId),
    hazardType: draft.hazardType,
    metric: null,
    direction: null,
    eventDate: toDateOnly(draft.eventDate),
    warningDate: toDateOnly(draft.warningDate),
    leadDays: HAZARD_LEAD_DAYS,
    probabilityPct: draft.probabilityPct == null ? null : Number(draft.probabilityPct),
    severity: draft.severity || 'low',
    triggerValue: null,
    thresholdSnapshot: null,
  }))
}

function buildThresholdDrafts(ctx, run, date, historyByRegion, runtimeConfig, options = {}) {
  const consecutiveDays = Math.max(1, Number(runtimeConfig.envWarningConsecutiveDays) || 3)
  const growthOverride = options.growthStatusByBatch || null
  const drafts = []
  for (const bc of ctx.batchContexts) {
    if (!bc.method) continue
    const batchId = Number(bc.runBatch.batchId)
    const growthStatus = growthOverride && growthOverride.has(batchId)
      ? growthOverride.get(batchId)
      : bc.runBatch.growthStatus
    if (growthStatus === 'harvested') continue
    const plantingDate = toDateOnly(bc.batch.plantingDate)
    if (!plantingDate || date < plantingDate) continue
    if (!bc.configRegion) continue
    const thresholds = ctx.metricsByConfigRegion.get(Number(bc.configRegion.id)) || []
    if (!thresholds.length) continue
    const allDays = historyByRegion.get(Number(bc.batch.regionId)) || []
    const history = allDays.filter((day) => day.date >= plantingDate)
    if (!history.some((day) => day.date === date)) continue
    let evaluation
    try {
      evaluation = engine.evaluateThresholdWarnings({
        date,
        method: bc.method,
        observations: history,
        thresholds,
        consecutiveDays,
        farmId: Number(run.farmId),
        regionId: Number(bc.batch.regionId),
        batchId,
      })
    } catch (error) {
      throw new AppError(40901, `阈值预警判定失败：${error.message}`, 409)
    }
    for (const alert of evaluation.alerts || []) {
      if (alert.firstTrigger === false) continue
      drafts.push({
        warningType: 'environment_threshold',
        farmId: Number(run.farmId),
        regionId: Number(bc.batch.regionId),
        batchId,
        hazardType: null,
        metric: alert.metric,
        direction: alert.direction,
        eventDate: toDateOnly(alert.eventDate),
        warningDate: toDateOnly(alert.warningDate),
        leadDays: 0,
        probabilityPct: null,
        severity: alert.severity || 'medium',
        triggerValue: alert.triggerValue == null ? null : Number(alert.triggerValue),
        thresholdSnapshot: alert.thresholdSnapshot || null,
      })
    }
  }
  return drafts
}

async function createWarningRowFromDraft(run, draft, runtimeConfig, date, transaction) {
  const isHazard = draft.warningType === 'natural_hazard'
  const warning = await SimulationWarning.create(
    {
      runId: run.id,
      farmId: run.farmId,
      regionId: draft.regionId ?? null,
      batchId: draft.batchId ?? null,
      warningType: draft.warningType,
      hazardType: isHazard ? draft.hazardType : null,
      metric: isHazard ? null : draft.metric,
      direction: isHazard ? null : draft.direction,
      eventDate: draft.eventDate,
      warningDate: draft.warningDate,
      leadDays: isHazard ? HAZARD_LEAD_DAYS : 0,
      probabilityPct: isHazard ? draft.probabilityPct ?? null : null,
      severity: draft.severity || 'medium',
      triggerValue: isHazard ? null : draft.triggerValue ?? null,
      thresholdSnapshot: isHazard ? null : draft.thresholdSnapshot || null,
      status: 'pending',
      handlingMode: null,
      handledBy: null,
      handledAt: null,
      handlingAction: null,
      affectsYield: 1,
      reminderCount: 0,
    },
    { transaction },
  )
  void runtimeConfig
  return warning
}

async function autoFillFarmingRecordsForDay(ctx, farm, run, date, transaction) {
  if (!ctx.batchContexts.length) return 0
  const cropIds = [
    ...new Set(
      ctx.batchContexts
        .map((item) => item.batch?.cropId)
        .filter((id) => id !== null && id !== undefined)
        .map(Number),
    ),
  ]
  if (!cropIds.length) return 0
  const templates = await CropOperationTemplate.findAll({
    where: { cropId: { [Op.in]: cropIds } },
    order: [
      ['operationType', 'ASC'],
      ['dayOffset', 'ASC'],
      ['sequenceNo', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  })
  if (!templates.length) return 0
  const templatesByKey = new Map()
  for (const template of templates) {
    const key = `${Number(template.cropId)}|${Number(template.dayOffset)}`
    if (!templatesByKey.has(key)) templatesByKey.set(key, [])
    templatesByKey.get(key).push(template)
  }
  const batchIds = ctx.batchContexts.map((item) => Number(item.batch.id))
  const existing = await FarmingRecord.findAll({
    where: {
      batchId: { [Op.in]: batchIds },
      sourceTemplateId: { [Op.ne]: null },
    },
    attributes: ['batchId', 'sourceTemplateId'],
    transaction,
  })
  const existingKeys = new Set(
    existing.map((record) => `${Number(record.batchId)}|${Number(record.sourceTemplateId)}`),
  )
  const rows = []
  for (const context of ctx.batchContexts) {
    const batch = context.batch
    if (!batch || batch.growthStatus === 'harvested') continue
    const offset = daysBetweenDateOnly(batch.plantingDate, date)
    if (offset === null || offset < 0) continue
    const candidates = templatesByKey.get(`${Number(batch.cropId)}|${offset}`) || []
    for (const template of candidates) {
      const key = `${Number(batch.id)}|${Number(template.id)}`
      if (existingKeys.has(key)) continue
      existingKeys.add(key)
      rows.push({
        batchId: Number(batch.id),
        operationType: template.operationType,
        operationDate: date,
        content: template.content,
        material: template.material,
        amountPerMu: template.amountPerMu,
        amountUnit: template.amountUnit,
        sourceTemplateId: Number(template.id),
        sourceType: 'simulation',
        simulationRunId: Number(run.id),
        status: 'done',
        remark: `模拟自动填报（运行#${run.id}）`,
        referenceVersion: template.referenceVersion,
        createdBy: farm.ownerUserId == null ? null : Number(farm.ownerUserId),
      })
    }
  }
  if (!rows.length) return 0
  const created = await FarmingRecord.bulkCreate(rows, { transaction })
  if (farm.ownerUserId != null) {
    await FarmingRecordOperator.bulkCreate(
      created.map((record) => ({
        farmingRecordId: Number(record.id),
        userId: Number(farm.ownerUserId),
      })),
      { transaction },
    )
  }
  return rows.length
}

function collectHazardReminders(warnings, date) {
  const tomorrow = shiftDateString(date, 1)
  return (warnings || [])
    .filter(
      (warning) =>
        warning.warningType === 'natural_hazard' &&
        toDateOnly(warning.eventDate) === tomorrow &&
        warning.status !== 'handled',
    )
    .map((warning) => serializeWarningEvent(warning))
}

async function finalizeHazardEventDayWarnings(warnings, date, transaction) {
  const now = new Date()
  const finalized = []
  for (const warning of warnings || []) {
    if (warning.warningType !== 'natural_hazard') continue
    if (toDateOnly(warning.eventDate) !== date) continue
    if (warning.status !== 'pending') continue
    await warning.update(
      {
        status: 'unhandled',
        handlingMode: 'auto',
        handledAt: now,
        handlingAction: '自然灾害发生日仍未处理',
      },
      { transaction },
    )
    finalized.push(serializeWarningEvent(warning))
  }
  return finalized
}

/**
 * 推进一个模拟日（事务内）。返回状态对象，不抛业务冲突（除数据错误）。
 * options.expectedMode 指定必须匹配的运行模式；checkExpectedDate 用于手动推进的乐观校验。
 */
async function processNextDayInternal(runId, options = {}) {
  const {
    expectedMode = null,
    checkExpectedDate = false,
    expectedCurrentDate = null,
    preloadedRuntimeConfig = null,
  } = options
  return sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    if (run.status !== 'running') return { state: 'not_running', status: run.status }
    if (expectedMode && run.mode !== expectedMode) {
      return { state: 'mode_mismatch', mode: run.mode }
    }
    if (checkExpectedDate) {
      const current = toDateOnly(run.currentDate)
      const expected =
        expectedCurrentDate === undefined || expectedCurrentDate === null || expectedCurrentDate === ''
          ? null
          : toDateOnly(expectedCurrentDate)
      if (current !== expected) {
        throw new AppError(40901, '模拟日期已变化，请刷新后重试', 409, {
          currentDate: current,
          expectedCurrentDate: expected,
        })
      }
    }
    if (
      run.mode === 'auto' &&
      run.durationDays != null &&
      Number(run.progressDays) >= Number(run.durationDays)
    ) {
      return { state: 'reached_duration', run: serializeRun(run) }
    }

    const farm = await Farm.findByPk(run.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40901, '模拟运行关联的农场不存在', 409)
    const date = shiftDateString(toDateOnly(run.baseDate), Number(run.progressDays))
    const runtimeConfig = await resolveRuntimeConfigForRun(run, preloadedRuntimeConfig)
    const climateSnapshot = parseSnapshotField(run.climateSnapshot)
    if (!climateSnapshot || typeof climateSnapshot !== 'object') {
      throw new AppError(40901, '模拟运行缺少气候快照，无法继续推进', 409)
    }
    const ctx = await loadRunContext(run, farm, transaction)
    if (!ctx.batchContexts.length) {
      throw new AppError(40901, '模拟运行缺少批次快照，无法继续推进', 409)
    }

    // 1. 批次生长状态：已人工采收的批次保持 harvested；planned 到种植日转 growing。
    for (const bc of ctx.batchContexts) {
      const { runBatch, batch } = bc
      let nextGrowth = runBatch.growthStatus
      if (batch.growthStatus === 'harvested') {
        nextGrowth = 'harvested'
      } else if (growthStatusShouldGrow(runBatch, batch, date)) {
        nextGrowth = 'growing'
      }
      if (nextGrowth !== runBatch.growthStatus) {
        runBatch.growthStatus = nextGrowth
        await runBatch.save({ transaction })
      }
    }

    // 2. 生成当日环境观测。
    const daySets = generateDayObservationSets(ctx, run, date, climateSnapshot)

    // 3. 历史观测（前 N 天）+ 当日，用于连续越限判定。
    const consecutiveDays = Math.max(1, Number(runtimeConfig.envWarningConsecutiveDays) || 3)
    const startDate = shiftDateString(date, -consecutiveDays)
    const historyByRegion = await loadObservationHistoryBeforeDay(
      ctx,
      run,
      startDate,
      date,
      transaction,
    )
    for (const set of daySets) {
      appendHistoryDay(
        historyByRegion,
        set.regionId,
        {
          date,
          metrics: set.environment.metrics.map((metric) => ({
            key: metric.key,
            value: Number(metric.value),
          })),
        },
        consecutiveDays + 1,
      )
    }

    // 4. 写入当日观测（唯一键兜底，重复写入忽略）。
    const observationRows = []
    for (const set of daySets) {
      for (const metric of set.environment.metrics) {
        observationRows.push({
          runId: run.id,
          farmId: run.farmId,
          regionId: set.regionId,
          simDate: date,
          metricKey: metric.key,
          value: metric.value,
          unit: metric.unit,
          sourceType: 'simulated',
          climateLocationId:
            set.environment.environmentType === 'external'
              ? climateSnapshot.locationId ?? null
              : null,
        })
      }
    }
    if (observationRows.length > 0) {
      await EnvironmentObservation.bulkCreate(observationRows, {
        transaction,
        ignoreDuplicates: true,
      })
    }

    // 5. 预警：锁住运行下已有预警用于去重。
    const existingWarnings = await SimulationWarning.findAll({
      where: { runId: run.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
      order: [['id', 'ASC']],
    })
    const existingKeys = new Set(existingWarnings.map(warningRowKey))
    const drafts = [
      ...buildNaturalHazardDrafts(ctx, run, date, climateSnapshot),
      ...buildThresholdDrafts(ctx, run, date, historyByRegion, runtimeConfig),
    ]
    const pendingDrafts = []
    for (const draft of drafts) {
      const key = warningDraftKey(draft)
      if (existingKeys.has(key)) continue
      existingKeys.add(key)
      pendingDrafts.push(draft)
    }
    const newWarnings = []
    for (const draft of pendingDrafts) {
      const warning = await createWarningRowFromDraft(run, draft, runtimeConfig, date, transaction)
      newWarnings.push(warning)
    }

    // 6. 风险状态与未处理预警计数。
    const allWarnings = [...existingWarnings, ...newWarnings]
    const eventDayFinalized = await finalizeHazardEventDayWarnings(
      allWarnings,
      date,
      transaction,
    )
    const warningsByBatch = groupWarningsByBatch(allWarnings)
    const unhandledByBatch = new Map()
    for (const bc of ctx.batchContexts) {
      const { runBatch } = bc
      const batchWarnings = warningsByBatch.get(Number(runBatch.batchId)) || []
      const riskStatus = computeRiskState(runBatch.riskStatus, batchWarnings)
      const unhandledCount = batchWarnings.filter((item) => item.status === 'unhandled').length
      unhandledByBatch.set(Number(runBatch.batchId), unhandledCount)
      if (riskStatus !== runBatch.riskStatus || Number(runBatch.unhandledWarningCount) !== unhandledCount) {
        runBatch.riskStatus = riskStatus
        runBatch.unhandledWarningCount = unhandledCount
        await runBatch.save({ transaction })
      }
    }

    // 7. 同步生长批次状态；历史/已采收批次保留原状态。
    for (const bc of ctx.batchContexts) {
      const { batch, runBatch } = bc
      if (batch.growthStatus === 'harvested') continue
      const updates = {}
      if (batch.growthStatus !== runBatch.growthStatus) updates.growthStatus = runBatch.growthStatus
      if (batch.riskStatus !== runBatch.riskStatus) updates.riskStatus = runBatch.riskStatus
      if (Object.keys(updates).length > 0) await batch.update(updates, { transaction })
    }

    // 7.5 按文档B自动填报当日农事记录，并收集次日自然灾害提醒。
    const autoFarmingCount = await autoFillFarmingRecordsForDay(
      ctx,
      farm,
      run,
      date,
      transaction,
    )
    const hazardReminders = collectHazardReminders(allWarnings, date)

    // 8. 推进进度与农场模拟日期。
    run.progressDays = Number(run.progressDays) + 1
    run.currentDate = date
    run.lastError = null
    await run.save({ transaction })
    farm.simulationCurrentDate = date
    await farm.save({ transaction })

    const newWarningEvents = newWarnings.map((warning) => ({
      ...serializeWarningEvent(warning),
      unhandledCount: unhandledByBatch.get(Number(warning.batchId)) ?? 0,
    }))

    return {
      state: 'day_processed',
      runId: Number(run.id),
      run: serializeRun(run),
      farmId: Number(farm.id),
      farmName: farm.name,
      farmOwnerUserId: Number(farm.ownerUserId),
      date,
      observationCount: observationRows.length,
      newWarnings: newWarningEvents,
      hazardReminders,
      eventDayFinalized,
      autoFarmingCount,
      reachedDuration:
        run.mode === 'auto' &&
        run.durationDays != null &&
        Number(run.progressDays) >= Number(run.durationDays),
    }
  })
}

function growthStatusShouldGrow(runBatch, batch, date) {
  if (runBatch.growthStatus !== 'planned') return false
  const plantingDate = toDateOnly(batch.plantingDate)
  return Boolean(plantingDate) && date >= plantingDate
}

// ---------------------------------------------------------------------------
// 事件与通知（只在事务提交后调用）
// ---------------------------------------------------------------------------

function emitFarmEvent(ownerUserId, event, payload) {
  try {
    if (ownerUserId != null) socket.emitToUser(ownerUserId, event, payload)
    socket.emitToAdmins(event, payload)
  } catch (error) {
    logger.error(`Socket 推送 ${event} 失败：${error.message}`)
  }
}

const lastProgressEmitAt = new Map()

function emitRunProgress(run, ownerUserId, force = false) {
  const plain = asPlain(run)
  const id = Number(plain.id)
  const now = Date.now()
  const last = lastProgressEmitAt.get(id) || 0
  if (!force && now - last < PROGRESS_EVENT_INTERVAL_MS) return false
  lastProgressEmitAt.set(id, now)
  emitFarmEvent(ownerUserId, 'simulation:progress', {
    runId: id,
    farmId: Number(plain.farmId),
    mode: plain.mode,
    progressDays: Number(plain.progressDays || 0),
    durationDays: plain.durationDays == null ? null : Number(plain.durationDays),
    currentDate: toDateOnly(plain.currentDate),
    status: plain.status,
  })
  return true
}

function emitWarningCreationEvents(events, ownerUserId) {
  for (const payload of events || []) {
    emitFarmEvent(ownerUserId, 'warning:new', payload)
    if (payload.handlingMode === 'auto') {
      if (payload.status === 'handled') {
        emitFarmEvent(ownerUserId, 'warning:handled', {
          warningId: payload.warningId,
          status: 'handled',
          handlingMode: 'auto',
          handledBy: payload.handledBy,
          handledAt: payload.handledAt,
          handlingAction: payload.handlingAction,
          affectsYield: payload.affectsYield,
        })
      } else if (payload.status === 'unhandled') {
        emitFarmEvent(ownerUserId, 'warning:update', {
          warningId: payload.warningId,
          status: 'unhandled',
          handlingMode: 'auto',
          handlingAction: payload.handlingAction,
          affectsYield: payload.affectsYield,
          unhandledCount: payload.unhandledCount ?? 0,
        })
      }
    }
  }
}

function emitWarningUpdateEvents(events, ownerUserId) {
  for (const payload of events || []) {
    emitFarmEvent(ownerUserId, 'warning:update', payload)
  }
}

function emitHazardReminderEvents(events, ownerUserId) {
  for (const payload of events || []) {
    emitFarmEvent(ownerUserId, 'warning:repopup', {
      ...payload,
      repopup: true,
    })
  }
}

async function notifyHazardReminderAdmins(step) {
  if (!step?.hazardReminders?.length) return
  await safeNotifyAdmins({
    type: 'warning_reminder',
    title: '自然灾害预警待处理',
    content: `农场「${step.farmName || `#${step.farmId}`}」有 ${step.hazardReminders.length} 条自然灾害预警将在次日发生，仍有预警未处理，请督促农场负责人及时处理。`,
    targetType: 'farm',
    targetId: Number(step.farmId),
  })
}

async function safeCreateNotification(payload) {
  try {
    return await notificationService.createNotification(payload)
  } catch (error) {
    logger.error(`创建通知失败：${error.message}`)
    return null
  }
}

async function safeNotifyAdmins(payload) {
  try {
    return await notificationService.notifyAdmins(payload)
  } catch (error) {
    logger.error(`通知管理员失败：${error.message}`)
    return []
  }
}

// ---------------------------------------------------------------------------
// 启动运行
// ---------------------------------------------------------------------------

async function startRun(farmIdInput, payload, user, options = {}) {
  const farmId = parseSimId(farmIdInput, '农场ID')
  const body = payload || {}
  const { ip = null } = options
  const mode = body.mode === undefined || body.mode === null || body.mode === '' ? 'auto' : body.mode
  if (!VALID_MODES.includes(mode)) {
    throw new AppError(40001, '模拟模式必须为 auto 或 manual', 400)
  }
  let durationDays = null
  const durationInput =
    body.durationDays !== undefined && body.durationDays !== null && body.durationDays !== ''
      ? body.durationDays
      : body.growthCycleDays
  if (mode === 'auto') {
    if (durationInput === undefined || durationInput === null || durationInput === '') {
      throw new AppError(40001, '必须填写模拟农作物的生长周期 durationDays', 400)
    }
    durationDays = Number(durationInput)
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
      throw new AppError(40001, `模拟生长周期必须是 1-${MAX_DURATION_DAYS} 的整数`, 400)
    }
  } else if (durationInput !== undefined && durationInput !== null && durationInput !== '') {
    durationDays = Number(durationInput)
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
      throw new AppError(40001, `模拟生长周期必须是 1-${MAX_DURATION_DAYS} 的整数`, 400)
    }
  }
  let randomSeed
  if (body.randomSeed === undefined || body.randomSeed === null || body.randomSeed === '') {
    randomSeed = crypto.randomBytes(4).readUInt32BE(0)
  } else {
    randomSeed = Number(body.randomSeed)
    if (!Number.isInteger(randomSeed) || randomSeed < 0 || randomSeed > 0xffffffff) {
      throw new AppError(40001, '随机种子必须为 0-4294967295 的整数', 400)
    }
  }
  const currentRuntime = await configService.getSimulationRuntimeConfig()

  const outcome = await sequelize.transaction(async (transaction) => {
    const farm = await Farm.findByPk(farmId, { transaction, lock: transaction.LOCK.UPDATE })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权操作该农场')
    if (farm.status !== 'active') {
      throw new AppError(40901, '农场已停用，不能开始模拟', 409, { farmStatus: farm.status })
    }
    if (farm.approvalStatus !== 'approved') {
      throw new AppError(40901, '农场尚未审批通过，不能开始模拟', 409, {
        approvalStatus: farm.approvalStatus,
      })
    }
    const readiness = await simulationPlanService.buildReadiness(farm, { transaction })
    if (!readiness.ready) {
      throw new AppError(
        40901,
        readiness.reasons[0] || '模拟前置条件未满足，不能开始模拟',
        409,
        { reasons: readiness.reasons, readiness },
      )
    }
    const running = await SimulationRun.findOne({
      where: { farmId: farm.id, status: { [Op.in]: ['running', 'paused'] } },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (running) {
      throw new AppError(40901, '该农场已有正在进行的模拟运行，请先结束或等待完成', 409, {
        runningRunId: Number(running.id),
      })
    }
    const latestVersion = await FarmConfigVersion.findOne({
      where: { farmId: farm.id },
      order: [
        ['versionNo', 'DESC'],
        ['id', 'DESC'],
      ],
      transaction,
    })
    const activeVersionId =
      farm.activeConfigVersionId == null ? null : Number(farm.activeConfigVersionId)
    const activeVersion = activeVersionId
      ? await FarmConfigVersion.findByPk(activeVersionId, { transaction })
      : null
    const currentVersion = activeVersion || latestVersion
    if (!currentVersion) {
      throw new AppError(40901, '该农场尚未建立唯一配置，不可开始模拟', 409)
    }
    const configRegions = await FarmConfigRegion.findAll({
      where: { configVersionId: currentVersion.id },
      transaction,
    })
    if (!configRegions.length) {
      throw new AppError(40901, '当前配置缺少区域与阈值快照，无法开始模拟', 409)
    }
    const regions = await FarmRegion.findAll({
      where: { farmId: farm.id },
      transaction,
    })
    const regionById = new Map(regions.map((row) => [Number(row.id), row]))
    const activeRegions = regions.filter((row) => row.status === 'active')
    const regionWithoutCrop = activeRegions.find((row) => row.cropId == null)
    if (regionWithoutCrop) {
      throw new AppError(
        40901,
        `农场区域「${regionWithoutCrop.displayName}」缺少作物，无法开始模拟`,
        409,
      )
    }
    const batches = await PlantingBatch.findAll({
      where: { farmId: farm.id, growthStatus: { [Op.in]: ['planned', 'growing'] } },
      order: [
        ['plantingDate', 'ASC'],
        ['id', 'ASC'],
      ],
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!batches.length) {
      throw new AppError(40901, '农场内没有 planned 或 growing 状态的批次，无法开始模拟', 409)
    }
    const configRegionBySource = new Map()
    for (const row of configRegions) {
      if (row.sourceRegionId != null) {
        configRegionBySource.set(Number(row.sourceRegionId), row)
      }
    }
    for (const batch of batches) {
      const region = regionById.get(Number(batch.regionId))
      if (!region || region.status !== 'active') {
        throw new AppError(
          40901,
          `批次「${batch.batchName}」所在区域无效或已停用，无法开始模拟`,
          409,
        )
      }
      if (region.cropId == null) {
        throw new AppError(
          40901,
          `批次「${batch.batchName}」所在区域缺少作物，无法开始模拟`,
          409,
        )
      }
      const configRegion = configRegionBySource.get(Number(region.id))
      if (!configRegion) {
        throw new AppError(
          40901,
          `当前配置缺少区域「${region.displayName}」的快照，请先完善配置`,
          409,
        )
      }
      const method = configRegion.plantingMethod || region.plantingMethod || null
      if (!VALID_METHOD_SET.has(method)) {
        throw new AppError(
          40901,
          `区域「${region.displayName}」缺少有效种植方式，无法开始模拟`,
          409,
        )
      }
    }
    const climateLocationId = currentVersion.climateLocationId ?? farm.climateLocationId ?? null
    const climateSnapshot = await buildClimateSnapshot(climateLocationId, transaction)
    climateSnapshot.runtimeConfig = normalizeRuntimeConfig(currentRuntime)
    const baseDate = farm.simulationCurrentDate
      ? shiftDateString(toDateOnly(farm.simulationCurrentDate), 1)
      : batches.reduce((earliest, batch) => {
          const date = toDateOnly(batch.plantingDate)
          return !earliest || date < earliest ? date : earliest
        }, null)

    const run = await SimulationRun.create(
      {
        farmId: farm.id,
        configVersionId: currentVersion.id,
        baseDate,
        currentDate: null,
        mode,
        initialMode: mode,
        randomSeed,
        durationDays,
        progressDays: 0,
        status: 'running',
        createdBy: currentUserId(user),
        createdPortal: isAdminUser(user) ? 'admin' : 'user',
        climateSnapshot,
        algorithmVersion: ALGORITHM_VERSION,
        startedAt: new Date(),
      },
      { transaction },
    )
    for (const batch of batches) {
      const area = Number(batch.area)
      const expectedYieldPerMu = Number(batch.expectedYieldPerMu)
      await SimulationRunBatch.create(
        {
          runId: run.id,
          batchId: batch.id,
          growthStatus: batch.growthStatus,
          riskStatus: batch.riskStatus,
          expectedHarvestDate: toDateOnly(batch.expectedHarvestDate),
          area,
          expectedYield: round2(expectedYieldPerMu * area),
          adjustedYield: null,
          lossRate: null,
          unhandledWarningCount: 0,
        },
        { transaction },
      )
    }
    return {
      run,
      farm,
      batchCount: batches.length,
      configVersionNo: currentVersion.versionNo,
      ownerUserId: Number(farm.ownerUserId),
    }
  })

  if (mode === 'auto') scheduleAutoWorker(outcome.run.id)
  emitRunProgress(outcome.run, outcome.ownerUserId, true)
  writeOperationLog({
    user,
    ip,
    module: '模拟运行',
    action: '启动模拟运行',
    targetType: 'simulation_run',
    targetId: outcome.run.id,
    detail: `启动模拟运行 #${outcome.run.id}（农场：${outcome.farm.name}，模式：${mode}，唯一配置：#${outcome.configVersionNo}，种子：${randomSeed}${
      durationDays != null ? `，目标天数：${durationDays}` : ''
    }，批次数：${outcome.batchCount}）`,
  })
  return serializeRun(outcome.run, {
    batchCount: outcome.batchCount,
    progressPct: computeProgressPct(outcome.run),
    reportId: null,
  })
}

async function pauseRun(runIdInput, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const { ip = null } = options
  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(run.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权操作该模拟运行')
    if (run.status === 'paused') {
      return { run, farm, unchanged: true }
    }
    if (run.status !== 'running') {
      throw new AppError(40901, '该模拟运行已结束，不能暂停', 409, { status: run.status })
    }
    await run.update({ status: 'paused' }, { transaction })
    return { run, farm, unchanged: false }
  })
  emitRunProgress(outcome.run, outcome.farm.ownerUserId, true)
  if (!outcome.unchanged) {
    writeOperationLog({
      user,
      ip,
      module: '模拟运行',
      action: '暂停模拟运行',
      targetType: 'simulation_run',
      targetId: runId,
      detail: `暂停运行 #${runId}，当前模拟日 ${toDateOnly(outcome.run.currentDate) || '-'}，已推进 ${Number(outcome.run.progressDays || 0)} 天`,
    })
  }
  return serializeRun(outcome.run, {
    progressPct: computeProgressPct(outcome.run),
    unchanged: outcome.unchanged,
  })
}

async function resumeRun(runIdInput, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const { ip = null } = options
  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(run.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权操作该模拟运行')
    if (run.status === 'running') {
      return { run, farm, unchanged: true }
    }
    if (run.status !== 'paused') {
      throw new AppError(40901, '该模拟运行当前状态不能继续', 409, { status: run.status })
    }
    await run.update({ status: 'running' }, { transaction })
    return { run, farm, unchanged: false }
  })
  if (!outcome.unchanged && outcome.run.mode === 'auto') scheduleAutoWorker(runId)
  emitRunProgress(outcome.run, outcome.farm.ownerUserId, true)
  if (!outcome.unchanged) {
    writeOperationLog({
      user,
      ip,
      module: '模拟运行',
      action: '继续模拟运行',
      targetType: 'simulation_run',
      targetId: runId,
      detail: `继续运行 #${runId}，从 ${toDateOnly(outcome.run.currentDate) || '-'} 继续，已推进 ${Number(outcome.run.progressDays || 0)} 天`,
    })
  }
  return serializeRun(outcome.run, {
    progressPct: computeProgressPct(outcome.run),
    unchanged: outcome.unchanged,
  })
}

async function updateRunDuration(runIdInput, payload, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const body = payload || {}
  const { ip = null } = options
  const durationInput =
    body.durationDays !== undefined && body.durationDays !== null && body.durationDays !== ''
      ? body.durationDays
      : body.growthCycleDays
  if (durationInput === undefined || durationInput === null || durationInput === '') {
    throw new AppError(40001, '请填写模拟农作物的生长周期 durationDays', 400)
  }
  const durationDays = Number(durationInput)
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > MAX_DURATION_DAYS) {
    throw new AppError(40001, `模拟生长周期必须是 1-${MAX_DURATION_DAYS} 的整数`, 400)
  }
  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(run.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权操作该模拟运行')
    if (run.status !== 'paused') {
      throw new AppError(40901, '请先暂停模拟后再修改生长周期', 409, { status: run.status })
    }
    await run.update({ durationDays }, { transaction })
    return { run, farm }
  })
  emitRunProgress(outcome.run, outcome.farm.ownerUserId, true)
  writeOperationLog({
    user,
    ip,
    module: '模拟运行',
    action: '修改模拟生长周期',
    targetType: 'simulation_run',
    targetId: runId,
    detail: `运行 #${runId} 的模拟生长周期改为 ${durationDays} 天`,
  })
  return serializeRun(outcome.run, {
    progressPct: computeProgressPct(outcome.run),
  })
}

async function resetRun(runIdInput, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const { ip = null } = options
  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(run.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权操作该模拟运行')
    if (!['running', 'paused'].includes(run.status)) {
      throw new AppError(40901, '只有运行中或已暂停的模拟可以重置', 409, {
        status: run.status,
      })
    }
    const report = await SimulationReport.findOne({
      where: { runId: run.id },
      transaction,
    })
    if (report) {
      throw new AppError(40901, '该模拟已生成报告，不能重置', 409, {
        reportId: Number(report.id),
      })
    }
    const runBatches = await SimulationRunBatch.findAll({
      where: { runId: run.id },
      attributes: ['batchId'],
      transaction,
    })
    const batchIds = [...new Set(runBatches.map((item) => Number(item.batchId)))]
    await EnvironmentObservation.destroy({
      where: { runId: run.id },
      transaction,
    })
    await SimulationWarning.destroy({
      where: { runId: run.id },
      transaction,
    })
    await FarmingRecord.destroy({
      where: { simulationRunId: run.id },
      transaction,
    })
    await SimulationRunBatch.destroy({
      where: { runId: run.id },
      transaction,
    })
    if (batchIds.length) {
      await PlantingBatch.update(
        { growthStatus: 'planned', riskStatus: 'normal' },
        {
          where: {
            id: { [Op.in]: batchIds },
            growthStatus: { [Op.ne]: 'harvested' },
          },
          transaction,
        },
      )
    }
    const previousRun = await SimulationRun.findOne({
      where: {
        farmId: farm.id,
        id: { [Op.ne]: run.id },
        status: 'completed',
        currentDate: { [Op.ne]: null },
      },
      order: [
        ['currentDate', 'DESC'],
        ['id', 'DESC'],
      ],
      attributes: ['currentDate'],
      transaction,
    })
    await farm.update(
      { simulationCurrentDate: previousRun?.currentDate ?? null },
      { transaction },
    )
    const now = new Date()
    await run.update(
      {
        status: 'voided',
        progressDays: 0,
        currentDate: null,
        finishedAt: now,
        lastError: null,
      },
      { transaction },
    )
    return { run, farm, resetBatchCount: batchIds.length }
  })
  emitRunProgress(outcome.run, outcome.farm.ownerUserId, true)
  writeOperationLog({
    user,
    ip,
    module: '模拟运行',
    action: '重置模拟运行',
    targetType: 'simulation_run',
    targetId: runId,
    detail: `重置运行 #${runId}：作废当前运行，清除本次环境、预警、批次快照与自动填报农事，重置批次 ${outcome.resetBatchCount} 个`,
  })
  return {
    reset: true,
    runId,
    status: 'voided',
    batchCount: outcome.resetBatchCount,
  }
}

// ---------------------------------------------------------------------------
// 运行列表 / 详情
// ---------------------------------------------------------------------------

async function listRuns(query = {}, user) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const empty = { list: [], total: 0, page, pageSize }
  const where = {}
  let scopedFarmIds = null
  if (!scopeService.isAdmin(user)) {
    scopedFarmIds = (await scopeService.getAccessibleFarmIds(user)).map(Number)
    if (!scopedFarmIds.length) return empty
  }
  const farmIdFilter = parseOptionalSimId(query.farmId, '农场ID')
  if (farmIdFilter) {
    if (scopedFarmIds && !scopedFarmIds.includes(farmIdFilter)) return empty
    where.farmId = farmIdFilter
  } else if (scopedFarmIds) {
    where.farmId = { [Op.in]: scopedFarmIds }
  }
  if (query.status !== undefined && query.status !== null && query.status !== '') {
    if (!VALID_RUN_STATUSES.includes(query.status)) {
      throw new AppError(40001, '运行状态筛选值不正确', 400)
    }
    where.status = query.status
  }
  if (query.mode !== undefined && query.mode !== null && query.mode !== '') {
    if (!VALID_MODES.includes(query.mode)) {
      throw new AppError(40001, '运行模式筛选值不正确', 400)
    }
    where.mode = query.mode
  }
  const exactDate = parseOptionalDateOnlyValue(query.date, '运行基准日期')
  if (exactDate) {
    where.baseDate = exactDate
  } else {
    const { startDate, endDate } = parseDateRangeQuery(query)
    Object.assign(where, dateFieldWhere('baseDate', startDate, endDate))
  }

  const result = await SimulationRun.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['id', 'DESC'],
    ],
  })
  const runs = result.rows
  if (!runs.length) return { ...empty, total: result.count }

  const runIds = runs.map((run) => Number(run.id))
  const farmIds = [...new Set(runs.map((run) => Number(run.farmId)))]
  const versionIds = [...new Set(runs.map((run) => Number(run.configVersionId)))]
  const creatorIds = [...new Set(runs.map((run) => Number(run.createdBy)))]

  const [farms, versions, reports, creators, batches] = await Promise.all([
    Farm.findAll({
      where: { id: { [Op.in]: farmIds } },
      attributes: ['id', 'name', 'ownerUserId'],
      include: [{ model: User, as: 'owner', attributes: ['id', 'username', 'realName'] }],
    }),
    FarmConfigVersion.findAll({
      where: { id: { [Op.in]: versionIds } },
      attributes: ['id', 'versionNo', 'status'],
    }),
    SimulationReport.findAll({
      where: { runId: { [Op.in]: runIds } },
      attributes: ['id', 'runId', 'reportNo', 'status', 'totalExpectedYield', 'totalAdjustedYield'],
    }),
    creatorIds.length
      ? User.findAll({
          where: { id: { [Op.in]: creatorIds } },
          attributes: ['id', 'username', 'realName'],
        })
      : [],
    SimulationRunBatch.findAll({
      where: { runId: { [Op.in]: runIds } },
      attributes: ['runId'],
    }),
  ])
  const farmById = new Map(farms.map((row) => [Number(row.id), row]))
  const versionById = new Map(versions.map((row) => [Number(row.id), row]))
  const reportByRunId = new Map(reports.map((row) => [Number(row.runId), row]))
  const creatorById = new Map(creators.map((row) => [Number(row.id), row]))
  const batchCountByRunId = new Map()
  for (const row of batches) {
    const key = Number(row.runId)
    batchCountByRunId.set(key, (batchCountByRunId.get(key) || 0) + 1)
  }

  const list = runs.map((run) => {
    const farm = farmById.get(Number(run.farmId))
    const owner = farm ? asPlain(farm).owner : null
    const version = versionById.get(Number(run.configVersionId))
    const report = reportByRunId.get(Number(run.id))
    const creator = creatorById.get(Number(run.createdBy))
    return serializeRun(run, {
      farmName: farm ? farm.name : null,
      ownerUserId: farm ? Number(farm.ownerUserId) : null,
      ownerName: owner ? owner.realName || owner.username : null,
      farm: farm
        ? {
            id: Number(farm.id),
            name: farm.name,
            ownerUserId: Number(farm.ownerUserId),
            ownerName: owner ? owner.realName || owner.username : null,
          }
        : null,
      configVersion: version
        ? {
            id: Number(version.id),
            versionNo: Number(version.versionNo),
            status: version.status,
          }
        : null,
      configVersionNo: version ? Number(version.versionNo) : null,
      createdByName: creator ? creator.realName || creator.username : null,
      reportId: report ? Number(report.id) : null,
      reportNo: report ? report.reportNo : null,
      reportStatus: report ? report.status : null,
      batchCount: batchCountByRunId.get(Number(run.id)) || 0,
      progressPct: computeProgressPct(run),
    })
  })
  return { list, total: result.count, page, pageSize }
}

async function getRunDetail(runIdInput, user) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const run = await SimulationRun.findByPk(runId)
  if (!run) throw new AppError(40401, '模拟运行不存在', 404)
  const farm = await Farm.findByPk(run.farmId)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该模拟运行')

  const [owner, creator, configVersion, runBatches, report, warningRows, observationRows] =
    await Promise.all([
      User.findByPk(farm.ownerUserId, { attributes: ['id', 'username', 'realName'] }),
      User.findByPk(run.createdBy, { attributes: ['id', 'username', 'realName'] }),
      FarmConfigVersion.findByPk(run.configVersionId, {
        attributes: ['id', 'versionNo', 'status', 'climateLocationId', 'submittedAt', 'reviewedAt'],
      }),
      SimulationRunBatch.findAll({
        where: { runId: run.id },
        order: [
          ['batchId', 'ASC'],
          ['id', 'ASC'],
        ],
      }),
      SimulationReport.findOne({ where: { runId: run.id } }),
      sequelize.query(
        'SELECT status, COUNT(*) AS total FROM simulation_warnings WHERE run_id = :runId GROUP BY status',
        { replacements: { runId: Number(run.id) }, type: QueryTypes.SELECT },
      ),
      sequelize.query(
        `SELECT metric_key AS metricKey, MAX(unit) AS unit, COUNT(*) AS total,
                MIN(value) AS min_val, MAX(value) AS max_val, AVG(value) AS avg_val
           FROM environment_observations
          WHERE run_id = :runId
          GROUP BY metric_key
          ORDER BY metric_key`,
        { replacements: { runId: Number(run.id) }, type: QueryTypes.SELECT },
      ),
    ])

  const warningSummary = { total: 0, pending: 0, handled: 0, unhandled: 0 }
  for (const row of warningRows) {
    const count = Number(row.total || 0)
    warningSummary.total += count
    if (warningSummary[row.status] !== undefined) warningSummary[row.status] = count
  }
  let observationTotal = 0
  const observationMetrics = observationRows.map((row) => {
    const count = Number(row.total || 0)
    observationTotal += count
    return {
      metricKey: row.metricKey,
      unit: row.unit,
      count,
      min: round2(row.min_val),
      max: round2(row.max_val),
      avg: round2(row.avg_val),
    }
  })
  const observationSummary = { total: observationTotal, metrics: observationMetrics }

  const batchIds = runBatches.map((row) => Number(row.batchId))
  const [batches, regions, crops] = await Promise.all([
    batchIds.length
      ? PlantingBatch.findAll({ where: { id: { [Op.in]: batchIds } } })
      : [],
    FarmRegion.findAll({ where: { farmId: farm.id } }),
    Crop.findAll({ attributes: ['id', 'name', 'variety'] }),
  ])
  const batchById = new Map(batches.map((row) => [Number(row.id), row]))
  const regionById = new Map(regions.map((row) => [Number(row.id), row]))
  const cropById = new Map(crops.map((row) => [Number(row.id), row]))

  const climateSnapshot = parseSnapshotField(run.climateSnapshot)
  const runtimeConfig = await resolveRuntimeConfigForRun(run, null)
  const baseDate = toDateOnly(run.baseDate)
  const currentDate = toDateOnly(run.currentDate)
  const durationDays = run.durationDays == null ? null : Number(run.durationDays)

  return {
    ...serializeRun(run),
    farm: {
      id: Number(farm.id),
      name: farm.name,
      ownerUserId: Number(farm.ownerUserId),
      ownerName: owner ? owner.realName || owner.username : null,
      climateLocationId: farm.climateLocationId == null ? null : Number(farm.climateLocationId),
      totalArea: numOrNull(farm.totalArea),
      status: farm.status,
      approvalStatus: farm.approvalStatus,
      simulationCurrentDate: toDateOnly(farm.simulationCurrentDate),
    },
    owner: userBrief(owner),
    creator: userBrief(creator),
    configVersion: configVersion
      ? {
          id: Number(configVersion.id),
          versionNo: Number(configVersion.versionNo),
          status: configVersion.status,
          climateLocationId:
            configVersion.climateLocationId == null
              ? null
              : Number(configVersion.climateLocationId),
          submittedAt: iso(configVersion.submittedAt),
          reviewedAt: iso(configVersion.reviewedAt),
        }
      : null,
    climateSnapshot,
    runtimeConfig,
    timeRange: {
      startDate: baseDate,
      endDate: currentDate,
      plannedEndDate:
        durationDays && baseDate ? shiftDateString(baseDate, durationDays - 1) : null,
      baseDate,
      currentDate,
    },
    batchCount: runBatches.length,
    progressPct: computeProgressPct(run),
    batches: runBatches.map((runBatch) => {
      const batch = batchById.get(Number(runBatch.batchId))
      const region = batch ? regionById.get(Number(batch.regionId)) : null
      const crop = batch ? cropById.get(Number(batch.cropId)) : null
      return serializeRunBatch(runBatch, {
        batchNo: batch ? batch.batchNo : null,
        batchName: batch ? batch.batchName : null,
        cropId: batch ? Number(batch.cropId) : null,
        cropName: crop ? crop.name : null,
        cropVariety: crop ? crop.variety : null,
        regionId: batch ? Number(batch.regionId) : null,
        regionName: region ? region.displayName : null,
        plantingDate: batch ? toDateOnly(batch.plantingDate) : null,
        plantingMethod: region ? region.plantingMethod : null,
      })
    }),
    report: report ? serializeReportBase(report) : null,
    warningSummary,
    observationsSummary: observationSummary,
  }
}

// ---------------------------------------------------------------------------
// 手动推进
// ---------------------------------------------------------------------------

async function advanceRun(runIdInput, payload, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const body = payload || {}
  const { ip = null } = options
  const days = Number(body.days)
  if (!Number.isInteger(days) || days < 1 || days > MAX_MANUAL_DAYS) {
    throw new AppError(40001, `推进天数必须为 1-${MAX_MANUAL_DAYS} 的整数`, 400)
  }
  const hasExpected = Object.prototype.hasOwnProperty.call(body, 'expectedCurrentDate')
  let expected = null
  if (hasExpected) {
    if (
      body.expectedCurrentDate !== null &&
      body.expectedCurrentDate !== undefined &&
      body.expectedCurrentDate !== ''
    ) {
      expected = parseDateOnlyValue(body.expectedCurrentDate, '当前模拟日期')
    }
  }

  const pre = await SimulationRun.findByPk(runId)
  if (!pre) throw new AppError(40401, '模拟运行不存在', 404)
  const preFarm = await Farm.findByPk(pre.farmId)
  if (!preFarm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, preFarm.ownerUserId, '无权操作该模拟运行')
  if (pre.status !== 'running') {
    throw new AppError(40901, '该模拟运行已结束，不能推进', 409, { status: pre.status })
  }
  if (pre.mode !== 'manual') {
    throw new AppError(40901, '自动模式运行由后台按推进天数执行，不能调用手动推进', 409, {
      mode: pre.mode,
    })
  }
  if (hasExpected) {
    const current = toDateOnly(pre.currentDate)
    if (current !== expected) {
      throw new AppError(40901, '模拟日期已变化，请刷新后重试', 409, {
        currentDate: current,
        expectedCurrentDate: expected,
      })
    }
  }

  const runtimeCurrent = await configService.getSimulationRuntimeConfig()
  let processed = 0
  let stoppedForWarning = false
  const newWarnings = []
  let ownerUserId = Number(preFarm.ownerUserId)

  for (let index = 0; index < days; index += 1) {
    const step = await processNextDayInternal(runId, {
      expectedMode: 'manual',
      checkExpectedDate: index === 0 && hasExpected,
      expectedCurrentDate: expected,
      preloadedRuntimeConfig: runtimeCurrent,
    })
    if (step.state === 'not_running') {
      if (index === 0) {
        throw new AppError(40901, '该模拟运行已结束，不能推进', 409, { status: step.status })
      }
      break
    }
    if (step.state === 'mode_mismatch') {
      if (index === 0) {
        throw new AppError(40901, '运行模式已切换，请刷新后重试', 409, { mode: step.mode })
      }
      break
    }
    if (step.state !== 'day_processed') break
    processed += 1
    ownerUserId = step.farmOwnerUserId
    emitWarningCreationEvents(step.newWarnings, ownerUserId)
    emitWarningUpdateEvents(step.eventDayFinalized, ownerUserId)
    if (step.hazardReminders?.length) {
      emitHazardReminderEvents(step.hazardReminders, ownerUserId)
      await notifyHazardReminderAdmins(step)
    }
    if (step.newWarnings.length > 0) {
      newWarnings.push(...step.newWarnings)
      stoppedForWarning = true
      break
    }
  }

  const run = await SimulationRun.findByPk(runId)
  if (processed > 0) emitRunProgress(run, ownerUserId, true)
  writeOperationLog({
    user,
    ip,
    module: '模拟运行',
    action: '推进模拟运行',
    targetType: 'simulation_run',
    targetId: runId,
    detail: `推进运行 #${runId} ${processed} 天，当前模拟日 ${toDateOnly(run.currentDate) || '-'}，新预警 ${newWarnings.length} 条${
      stoppedForWarning ? '（遇到新预警提前停止）' : ''
    }`,
  })
  return {
    id: Number(run.id),
    status: run.status,
    currentDate: toDateOnly(run.currentDate),
    progressDays: Number(run.progressDays || 0),
    mode: run.mode,
    daysProcessed: processed,
    stoppedForWarning,
    durationDays: run.durationDays == null ? null : Number(run.durationDays),
    requestedDays: days,
    newWarningCount: newWarnings.length,
    newWarningIds: newWarnings.map((item) => item.warningId),
  }
}

// ---------------------------------------------------------------------------
// 自动 / 手动模式切换
// ---------------------------------------------------------------------------

async function switchRunMode(runIdInput, payload, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const body = payload || {}
  const { ip = null } = options
  const mode = body.mode
  if (!VALID_MODES.includes(mode)) {
    throw new AppError(40001, '模式必须为 auto 或 manual', 400)
  }
  let days = null
  if (mode === 'auto') {
    const daysRaw = body.days !== undefined && body.days !== null && body.days !== ''
      ? body.days
      : body.durationDays
    if (daysRaw === undefined || daysRaw === null || daysRaw === '') {
      throw new AppError(40001, '切换到自动模式必须提供后续推进天数 days（或 durationDays）', 400)
    }
    days = Number(daysRaw)
    if (!Number.isInteger(days) || days < 1 || days > MAX_DURATION_DAYS) {
      throw new AppError(40001, `后续天数必须是 1-${MAX_DURATION_DAYS} 的整数`, 400)
    }
  }

  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(run.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权操作该模拟运行')
    if (run.status !== 'running') {
      throw new AppError(40901, '运行已结束，不能切换模式', 409, { status: run.status })
    }
    const oldMode = run.mode
    if (oldMode === mode) {
      return {
        run,
        changed: false,
        oldMode,
        ownerUserId: Number(farm.ownerUserId),
        addedDays: null,
      }
    }
    if (mode === 'manual') {
      run.mode = 'manual'
    } else {
      run.mode = 'auto'
      run.durationDays = Number(run.progressDays) + days
    }
    await run.save({ transaction })
    return {
      run,
      changed: true,
      oldMode,
      ownerUserId: Number(farm.ownerUserId),
      addedDays: mode === 'auto' ? days : null,
    }
  })

  if (outcome.changed && mode === 'auto') scheduleAutoWorker(runId)
  emitRunProgress(outcome.run, outcome.ownerUserId, true)
  writeOperationLog({
    user,
    ip,
    module: '模拟运行',
    action: '切换模拟模式',
    targetType: 'simulation_run',
    targetId: runId,
    detail: outcome.changed
      ? `运行 #${runId} 模式由 ${outcome.oldMode} 切换为 ${mode}${
          mode === 'auto'
            ? `，后续推进 ${outcome.addedDays} 天（目标 ${Number(outcome.run.durationDays)} 天）`
            : '，自动 Worker 在日边界停止'
        }`
      : `运行 #${runId} 模式保持 ${mode}`,
  })
  return serializeRun(outcome.run, {
    modeChanged: outcome.changed,
    progressPct: computeProgressPct(outcome.run),
  })
}

// ---------------------------------------------------------------------------
// 预警处理后的运行批次风险刷新（供 warningService 调用）
// ---------------------------------------------------------------------------

async function recalculateBatchRiskAfterWarningChange({ run, batchId, transaction }) {
  if (!run || run.status !== 'running' || batchId == null) return null
  const warnings = await SimulationWarning.findAll({
    where: { runId: run.id },
    transaction,
    lock: transaction.LOCK.UPDATE,
  })
  const batchWarnings = warnings.filter(
    (warning) => warning.batchId != null && Number(warning.batchId) === Number(batchId),
  )
  const runBatch = await SimulationRunBatch.findOne({
    where: { runId: run.id, batchId },
    transaction,
    lock: transaction.LOCK.UPDATE,
  })
  if (!runBatch) return null
  const riskStatus = computeRiskState(runBatch.riskStatus, batchWarnings)
  const unhandledCount = batchWarnings.filter((warning) => warning.status === 'unhandled').length
  if (
    riskStatus !== runBatch.riskStatus ||
    Number(runBatch.unhandledWarningCount) !== unhandledCount
  ) {
    runBatch.riskStatus = riskStatus
    runBatch.unhandledWarningCount = unhandledCount
    await runBatch.save({ transaction })
  }
  const batch = await PlantingBatch.findByPk(batchId, {
    transaction,
    lock: transaction.LOCK.UPDATE,
  })
  if (batch && batch.growthStatus !== 'harvested' && batch.riskStatus !== riskStatus) {
    await batch.update({ riskStatus }, { transaction })
  }
  return { riskStatus, unhandledWarningCount: unhandledCount }
}

// ---------------------------------------------------------------------------
// 结束运行并生成唯一报告草稿（手动结束与自动达到时长共用）
// ---------------------------------------------------------------------------

async function completeRunInternal(runId, options = {}) {
  const { auto = false, actor = null, ip = null } = options
  const currentRuntime = await configService.getSimulationRuntimeConfig()

  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    if (auto) {
      if (run.status === 'completed') {
        return { state: 'already_completed', runId: Number(run.id) }
      }
      if (run.status !== 'running' || run.mode !== 'auto') {
        return { state: 'not_applicable', runId: Number(run.id) }
      }
      if (
        run.durationDays == null ||
        Number(run.progressDays) < Number(run.durationDays)
      ) {
        return { state: 'not_reached', runId: Number(run.id) }
      }
    }
    const farm = await Farm.findByPk(run.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40901, '模拟运行关联的农场不存在', 409)
    if (!auto) {
      scopeService.ensureOwnerOrAdmin(actor, farm.ownerUserId, '无权操作该模拟运行')
      if (!['running', 'paused'].includes(run.status)) {
        throw new AppError(40901, '该模拟运行已结束，不能重复结束', 409, { status: run.status })
      }
      if (Number(run.progressDays) <= 0) {
        throw new AppError(40901, '当前尚未推进任何模拟日，不能结束运行', 409)
      }
    }
    const existingReport = await SimulationReport.findOne({
      where: { runId: run.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (existingReport) {
      if (auto) {
        if (run.status === 'running') {
          const lastDate =
            toDateOnly(run.currentDate) ||
            (Number(run.progressDays) > 0
              ? shiftDateString(toDateOnly(run.baseDate), Number(run.progressDays) - 1)
              : null)
          run.status = 'completed'
          run.finishedAt = run.finishedAt || new Date()
          run.lastError = null
          if (lastDate) {
            run.currentDate = lastDate
            farm.simulationCurrentDate = lastDate
          }
          await run.save({ transaction })
          await farm.save({ transaction })
        }
        return {
          state: 'already_completed',
          runId: Number(run.id),
          reportId: Number(existingReport.id),
        }
      }
      throw new AppError(40901, '该模拟运行已生成报告，不能重复结束', 409, {
        reportId: Number(existingReport.id),
      })
    }

    const runtimeConfig = await resolveRuntimeConfigForRun(run, currentRuntime)
    const ctx = await loadRunContext(run, farm, transaction)
    if (!ctx.batchContexts.length) {
      throw new AppError(40901, '模拟运行缺少批次快照，无法结束运行', 409)
    }
    const warnings = await SimulationWarning.findAll({
      where: { runId: run.id },
      transaction,
      lock: transaction.LOCK.UPDATE,
      order: [['id', 'ASC']],
    })
    const now = new Date()
    const pendingWarnings = warnings.filter((warning) => warning.status === 'pending')
    const finalizedPlain = engine.finalizePendingWarnings(warnings.map(asPlain), {
      handlingAction: '运行结束：系统自动转为未处理',
      handledAt: now,
    })
    const finalizedById = new Map(finalizedPlain.map((item) => [Number(item.id), item]))
    for (const warning of pendingWarnings) {
      const finalized = finalizedById.get(Number(warning.id))
      await warning.update(
        {
          status: 'unhandled',
          handlingMode: finalized?.handlingMode || 'auto',
          handledAt: warning.handledAt || now,
          handledBy: warning.handledBy ?? null,
          handlingAction: finalized?.handlingAction || '运行结束：系统自动转为未处理',
        },
        { transaction },
      )
    }

    const warningsByBatch = groupWarningsByBatch(finalizedPlain)
    const unhandledByBatch = new Map()
    for (const [batchId, list] of warningsByBatch) {
      unhandledByBatch.set(batchId, list.filter((item) => item.status === 'unhandled').length)
    }

    const lastSimDate =
      toDateOnly(run.currentDate) ||
      (Number(run.progressDays) > 0
        ? shiftDateString(toDateOnly(run.baseDate), Number(run.progressDays) - 1)
        : null)
    const effectiveCycle =
      run.durationDays == null ? Number(run.progressDays || 0) : Number(run.durationDays)
    let totalExpectedYield = 0
    let totalAdjustedYield = 0
    for (const bc of ctx.batchContexts) {
      const { runBatch, batch } = bc
      const batchWarnings = warningsByBatch.get(Number(runBatch.batchId)) || []
      let nextGrowth = runBatch.growthStatus
      if (batch.growthStatus === 'harvested') {
        nextGrowth = 'harvested'
      } else if (
        batch.growthStatus === 'planned' &&
        lastSimDate &&
        toDateOnly(batch.plantingDate) > lastSimDate
      ) {
        nextGrowth = 'planned'
      // 有效生长天数达到批次固化的作物生长周期即可采收（含等号）。
      // 开始/修改弹窗把该值描述为“模拟农作物的生长周期”，用户按作物周期填写时应正常成熟。
      } else if (effectiveCycle >= Number(batch.growthCycleDays)) {
        nextGrowth = 'harvestable'
      } else {
        nextGrowth = 'growing'
      }
      const canEstimateYield = nextGrowth === 'harvestable' || nextGrowth === 'harvested'
      let calc
      try {
        calc = engine.computeBatchYield({
          seed: Number(run.randomSeed),
          farmId: Number(run.farmId),
          regionId: Number(batch.regionId),
          batchId: Number(runBatch.batchId),
          expectedYieldPerMu: Number(batch.expectedYieldPerMu),
          area: Number(runBatch.area),
          warnings: batchWarnings,
          config: runtimeConfig,
        })
      } catch (error) {
        throw new AppError(40901, `产量计算失败：${error.message}`, 409)
      }
      const riskStatus = computeRiskState(runBatch.riskStatus, batchWarnings)
      await runBatch.update(
        {
          growthStatus: nextGrowth,
          expectedYield: calc.expectedYield,
          adjustedYield: canEstimateYield ? calc.adjustedYield : null,
          lossRate: canEstimateYield ? calc.lossRate : null,
          unhandledWarningCount: calc.unhandledWarningCount,
          riskStatus,
        },
        { transaction },
      )
      if (batch.growthStatus !== 'harvested') {
        const updates = {}
        if (batch.growthStatus !== nextGrowth) {
          updates.growthStatus = nextGrowth
        }
        if (batch.riskStatus !== riskStatus) updates.riskStatus = riskStatus
        if (Object.keys(updates).length > 0) await batch.update(updates, { transaction })
      }
      totalExpectedYield += Number(calc.expectedYield)
      if (canEstimateYield) totalAdjustedYield += Number(calc.adjustedYield)
    }
    totalExpectedYield = round2(totalExpectedYield)
    totalAdjustedYield = round2(totalAdjustedYield)

    const lastDate = lastSimDate
    if (lastDate) {
      run.currentDate = lastDate
      farm.simulationCurrentDate = lastDate
    }
    run.status = 'completed'
    run.finishedAt = now
    run.lastError = null
    await run.save({ transaction })
    await farm.save({ transaction })

    const reportNo = `SR-${toDateOnly(run.baseDate).replace(/-/g, '')}-${String(run.id).padStart(
      6,
      '0',
    )}`
    const report = await SimulationReport.create(
      {
        runId: run.id,
        reportNo,
        farmId: run.farmId,
        status: 'draft',
        summary: null,
        totalExpectedYield,
        totalAdjustedYield,
      },
      { transaction },
    )

    const pendingWarningEvents = pendingWarnings.map((warning) => {
      const finalized = finalizedById.get(Number(warning.id))
      const batchId = warning.batchId == null ? null : Number(warning.batchId)
      return {
        warningId: Number(warning.id),
        status: 'unhandled',
        handlingMode: finalized?.handlingMode || 'auto',
        handlingAction: finalized?.handlingAction || '运行结束：系统自动转为未处理',
        affectsYield: boolFlag(finalized?.affectsYield ?? warning.affectsYield),
        batchId,
        unhandledCount: batchId == null ? 0 : unhandledByBatch.get(batchId) || 0,
      }
    })

    return {
      state: 'completed',
      run,
      report,
      farmOwnerUserId: Number(farm.ownerUserId),
      farmName: farm.name,
      pendingWarnings: pendingWarningEvents,
      pendingWarningCount: pendingWarnings.length,
      totalExpectedYield,
      totalAdjustedYield,
    }
  })

  if (outcome.state !== 'completed') return outcome
  const ownerUserId = outcome.farmOwnerUserId
  emitFarmEvent(ownerUserId, 'simulation:completed', {
    runId: Number(outcome.run.id),
    farmId: Number(outcome.run.farmId),
    reportId: Number(outcome.report.id),
    currentDate: toDateOnly(outcome.run.currentDate),
    totalExpectedYield: outcome.totalExpectedYield,
    totalAdjustedYield: outcome.totalAdjustedYield,
    status: 'completed',
  })
  for (const event of outcome.pendingWarnings) {
    emitFarmEvent(ownerUserId, 'warning:update', event)
  }
  await safeCreateNotification({
    userId: ownerUserId,
    type: 'report_pending',
    title: '模拟运行完成，待提交报告',
    content: `农场「${outcome.farmName}」模拟运行 #${outcome.run.id} 已完成，报告 ${outcome.report.reportNo} 待补充摘要并提交审核。`,
    targetType: 'simulation_report',
    targetId: Number(outcome.report.id),
  })
  writeOperationLog({
    user: auto ? null : actor,
    ip,
    module: '模拟运行',
    action: auto ? '自动完成模拟运行' : '结束模拟运行',
    targetType: 'simulation_run',
    targetId: outcome.run.id,
    detail: `${auto ? '自动达到推进时长，' : ''}结束运行 #${outcome.run.id}，生成报告 ${
      outcome.report.reportNo
    }（预计总产量 ${outcome.totalExpectedYield} kg，调整总产量 ${
      outcome.totalAdjustedYield
    } kg，结束转未处理预警 ${outcome.pendingWarningCount} 条）`,
  })
  return outcome
}

async function finishRun(runIdInput, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const { ip = null } = options
  const outcome = await completeRunInternal(runId, { auto: false, actor: user, ip })
  if (outcome.state === 'not_reached') {
    throw new AppError(40901, '当前尚未推进任何模拟日，不能结束运行', 409)
  }
  if (outcome.state === 'not_applicable') {
    throw new AppError(40901, '该模拟运行当前状态不能结束', 409)
  }
  if (outcome.state === 'already_completed') {
    throw new AppError(40901, '该模拟运行已完成，不能重复结束', 409)
  }
  return {
    run: serializeRun(outcome.run, { progressPct: computeProgressPct(outcome.run) }),
    report: serializeReportBase(outcome.report),
    pendingWarningCount: outcome.pendingWarningCount,
    totalExpectedYield: outcome.totalExpectedYield,
    totalAdjustedYield: outcome.totalAdjustedYield,
  }
}

// ---------------------------------------------------------------------------
// 复算比对（只读业务表）
// ---------------------------------------------------------------------------

async function replayRun(runIdInput, user, options = {}) {
  const runId = parseSimId(runIdInput, '模拟运行ID')
  const { ip = null } = options
  const currentRuntime = await configService.getSimulationRuntimeConfig()

  const outcome = await sequelize.transaction(async (transaction) => {
    const run = await SimulationRun.findByPk(runId, { transaction })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(run.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权复算该模拟运行')
    const climateSnapshot = parseSnapshotField(run.climateSnapshot)
    if (!climateSnapshot || typeof climateSnapshot !== 'object') {
      throw new AppError(40901, '模拟运行缺少气候快照，无法复算', 409)
    }
    const runtimeConfig = await resolveRuntimeConfigForRun(run, currentRuntime)
    const ctx = await loadRunContext(run, farm, transaction, { locks: false })
    const progressDays = Number(run.progressDays || 0)
    const baseDate = toDateOnly(run.baseDate)
    const consecutiveDays = Math.max(1, Number(runtimeConfig.envWarningConsecutiveDays) || 3)
    const expectedObservations = new Map()
    const expectedWarnings = new Map()
    const historyByRegion = new Map()
    const growthOverride = new Map(
      ctx.batchContexts.map((bc) => [Number(bc.runBatch.batchId), 'growing']),
    )

    for (let offset = 0; offset < progressDays; offset += 1) {
      const date = shiftDateString(baseDate, offset)
      let sets
      try {
        sets = generateDayObservationSets(ctx, run, date, climateSnapshot)
      } catch (error) {
        throw new AppError(40901, `复算环境观测失败（${date}）：${error.message}`, 409)
      }
      for (const set of sets) {
        const metrics = set.environment.metrics.map((metric) => ({
          key: metric.key,
          value: Number(metric.value),
        }))
        appendHistoryDay(historyByRegion, set.regionId, { date, metrics }, consecutiveDays + 1)
        for (const metric of metrics) {
          expectedObservations.set(`${set.regionId}|${date}|${metric.key}`, {
            regionId: set.regionId,
            date,
            metricKey: metric.key,
            value: metric.value,
          })
        }
      }
      const naturalDrafts = buildNaturalHazardDrafts(ctx, run, date, climateSnapshot, {
        growthStatusByBatch: growthOverride,
      })
      const thresholdDrafts = buildThresholdDrafts(
        ctx,
        run,
        date,
        historyByRegion,
        runtimeConfig,
        { growthStatusByBatch: growthOverride },
      )
      for (const draft of [...naturalDrafts, ...thresholdDrafts]) {
        const key = warningDraftKey(draft)
        if (!expectedWarnings.has(key)) expectedWarnings.set(key, { ...draft, key })
      }
    }

    const [storedObservations, storedWarnings, report] = await Promise.all([
      EnvironmentObservation.findAll({
        where: { runId },
        attributes: ['regionId', 'simDate', 'metricKey', 'value', 'unit'],
        transaction,
      }),
      SimulationWarning.findAll({ where: { runId }, transaction }),
      SimulationReport.findOne({ where: { runId }, transaction }),
    ])

    const differences = []
    let differenceCount = 0
    const addDifference = (diff) => {
      differenceCount += 1
      if (differences.length < 100) differences.push(diff)
    }
    const summary = {
      observationMismatches: 0,
      missingObservations: 0,
      extraObservations: 0,
      warningMismatches: 0,
      missingWarnings: 0,
      extraWarnings: 0,
      yieldMismatches: 0,
      reportMismatches: 0,
      runMismatches: 0,
    }

    const storedObservationMap = new Map()
    for (const row of storedObservations) {
      storedObservationMap.set(`${Number(row.regionId)}|${toDateOnly(row.simDate)}|${row.metricKey}`, {
        value: Number(row.value),
        unit: row.unit,
      })
    }
    for (const [key, expected] of expectedObservations) {
      const stored = storedObservationMap.get(key)
      if (!stored) {
        summary.missingObservations += 1
        summary.observationMismatches += 1
        addDifference({
          type: 'observation',
          issue: 'missing',
          key,
          regionId: expected.regionId,
          date: expected.date,
          metricKey: expected.metricKey,
          expected: expected.value,
        })
        continue
      }
      storedObservationMap.delete(key)
      if (Math.abs(stored.value - expected.value) > 0.005) {
        summary.observationMismatches += 1
        addDifference({
          type: 'observation',
          issue: 'value',
          key,
          regionId: expected.regionId,
          date: expected.date,
          metricKey: expected.metricKey,
          stored: stored.value,
          expected: expected.value,
        })
      }
    }
    for (const [key] of storedObservationMap) {
      summary.extraObservations += 1
      addDifference({ type: 'observation', issue: 'extra', key })
    }

    const storedWarningMap = new Map()
    for (const row of storedWarnings) {
      const plain = asPlain(row)
      storedWarningMap.set(warningRowKey(plain), plain)
    }
    for (const [key, expected] of expectedWarnings) {
      const stored = storedWarningMap.get(key)
      if (!stored) {
        summary.missingWarnings += 1
        summary.warningMismatches += 1
        addDifference({
          type: 'warning',
          issue: 'missing',
          key,
          batchId: expected.batchId,
          warningType: expected.warningType,
          hazardType: expected.hazardType || null,
          metric: expected.metric || null,
          direction: expected.direction || null,
          eventDate: expected.eventDate,
          warningDate: expected.warningDate,
        })
        continue
      }
      storedWarningMap.delete(key)
      const mismatches = []
      if (expected.warningType === 'natural_hazard') {
        if (
          Math.abs(Number(stored.probabilityPct) - Number(expected.probabilityPct)) > 0.005
        ) {
          mismatches.push({
            field: 'probabilityPct',
            stored: numOrNull(stored.probabilityPct),
            expected: expected.probabilityPct,
          })
        }
        if (stored.severity !== expected.severity) {
          mismatches.push({
            field: 'severity',
            stored: stored.severity,
            expected: expected.severity,
          })
        }
      } else {
        if (Math.abs(Number(stored.triggerValue) - Number(expected.triggerValue)) > 0.005) {
          mismatches.push({
            field: 'triggerValue',
            stored: numOrNull(stored.triggerValue),
            expected: expected.triggerValue,
          })
        }
        if (stored.direction !== expected.direction) {
          mismatches.push({
            field: 'direction',
            stored: stored.direction,
            expected: expected.direction,
          })
        }
        if (stored.severity !== expected.severity) {
          mismatches.push({
            field: 'severity',
            stored: stored.severity,
            expected: expected.severity,
          })
        }
      }
      if (toDateOnly(stored.warningDate) !== expected.warningDate) {
        mismatches.push({
          field: 'warningDate',
          stored: toDateOnly(stored.warningDate),
          expected: expected.warningDate,
        })
      }
      if (Number(stored.leadDays || 0) !== Number(expected.leadDays || 0)) {
        mismatches.push({
          field: 'leadDays',
          stored: Number(stored.leadDays || 0),
          expected: Number(expected.leadDays || 0),
        })
      }
      if (mismatches.length > 0) {
        summary.warningMismatches += 1
        addDifference({ type: 'warning', issue: 'value', key, mismatches })
      }
    }
    for (const [key, stored] of storedWarningMap) {
      summary.extraWarnings += 1
      summary.warningMismatches += 1
      addDifference({
        type: 'warning',
        issue: 'extra',
        key,
        warningId: Number(stored.id),
        warningType: stored.warningType,
      })
    }

    let yieldChecked = 0
    if (run.status !== 'running') {
      const storedWarningPlains = storedWarnings.map(asPlain)
      let expectedTotal = 0
      let expectedTotalAdjusted = 0
      for (const bc of ctx.batchContexts) {
        const runBatch = bc.runBatch
        const batch = bc.batch
        let calc
        try {
          calc = engine.computeBatchYield({
            seed: Number(run.randomSeed),
            farmId: Number(run.farmId),
            regionId: Number(batch.regionId),
            batchId: Number(runBatch.batchId),
            expectedYieldPerMu: Number(batch.expectedYieldPerMu),
            area: Number(runBatch.area),
            warnings: storedWarningPlains,
            config: runtimeConfig,
          })
        } catch (error) {
          summary.yieldMismatches += 1
          addDifference({
            type: 'yield',
            issue: 'compute_failed',
            batchId: Number(runBatch.batchId),
            message: error.message,
          })
          continue
        }
        const canEstimateYield =
          runBatch.growthStatus === 'harvestable' || runBatch.growthStatus === 'harvested'
        yieldChecked += 1
        expectedTotal += Number(calc.expectedYield)
        if (canEstimateYield) expectedTotalAdjusted += Number(calc.adjustedYield)
        const fields = [
          ['expectedYield', calc.expectedYield],
          ['adjustedYield', canEstimateYield ? calc.adjustedYield : null],
          ['lossRate', canEstimateYield ? calc.lossRate : null],
          ['unhandledWarningCount', calc.unhandledWarningCount],
        ]
        for (const [field, expectedValue] of fields) {
          const storedValue = round2(runBatch[field])
          const expectedNumber = round2(expectedValue)
          if (
            storedValue === null
              ? expectedNumber !== null
              : Math.abs(storedValue - expectedNumber) > 0.005
          ) {
            summary.yieldMismatches += 1
            addDifference({
              type: 'yield',
              issue: 'value',
              batchId: Number(runBatch.batchId),
              field,
              stored: storedValue,
              expected: expectedNumber,
            })
          }
        }
      }
      expectedTotal = round2(expectedTotal)
      expectedTotalAdjusted = round2(expectedTotalAdjusted)
      if (report) {
        if (
          Math.abs(Number(report.totalExpectedYield) - expectedTotal) > 0.005
        ) {
          summary.reportMismatches += 1
          addDifference({
            type: 'report',
            issue: 'value',
            field: 'totalExpectedYield',
            stored: numOrNull(report.totalExpectedYield),
            expected: expectedTotal,
          })
        }
        if (
          Math.abs(Number(report.totalAdjustedYield) - expectedTotalAdjusted) > 0.005
        ) {
          summary.reportMismatches += 1
          addDifference({
            type: 'report',
            issue: 'value',
            field: 'totalAdjustedYield',
            stored: numOrNull(report.totalAdjustedYield),
            expected: expectedTotalAdjusted,
          })
        }
      }
    }

    if (progressDays > 0) {
      const expectedCurrentDate = shiftDateString(baseDate, progressDays - 1)
      if (toDateOnly(run.currentDate) !== expectedCurrentDate) {
        summary.runMismatches += 1
        addDifference({
          type: 'run',
          issue: 'currentDate',
          stored: toDateOnly(run.currentDate),
          expected: expectedCurrentDate,
        })
      }
    } else if (run.currentDate) {
      summary.runMismatches += 1
      addDifference({
        type: 'run',
        issue: 'currentDate',
        stored: toDateOnly(run.currentDate),
        expected: null,
      })
    }

    return {
      runId: Number(run.id),
      farmId: Number(run.farmId),
      status: run.status,
      mode: run.mode,
      initialMode: run.initialMode,
      algorithmVersion: run.algorithmVersion,
      engineAlgorithmVersion: engine.ALGORITHM_VERSION,
      randomSeed: Number(run.randomSeed),
      baseDate,
      currentDate: toDateOnly(run.currentDate),
      checkedDays: progressDays,
      checkedObservations: expectedObservations.size,
      checkedWarnings: expectedWarnings.size,
      checkedBatches: ctx.runBatches.length,
      yieldCheckedBatches: yieldChecked,
      reportChecked: Boolean(report && run.status !== 'running'),
      consistent: differenceCount === 0,
      differenceCount,
      differences,
      summary,
      runtimeConfig,
      note: '复算比对范围：环境观测、灾害/阈值预警序列、运行完成后的批次产量与报告合计；预警处理状态与人工操作作为已发生输入用于产量复算，不参与重放判定。',
    }
  })

  writeOperationLog({
    user,
    ip,
    module: '模拟运行',
    action: '复算模拟运行',
    targetType: 'simulation_run',
    targetId: outcome.runId,
    detail: `复算运行 #${outcome.runId}：${
      outcome.consistent ? '与存档结果一致' : `发现 ${outcome.differenceCount} 处差异`
    }（天数 ${outcome.checkedDays}，观测 ${outcome.checkedObservations}，预警 ${outcome.checkedWarnings}）`,
  })
  return outcome
}

// ---------------------------------------------------------------------------
// 自动模式进程内 Worker
// ---------------------------------------------------------------------------

const activeWorkers = new Set()
const scheduledWorkers = new Set()
let workerStopped = false
let workerResumeTimer = null

function workerDelay(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    if (typeof timer.unref === 'function') timer.unref()
  })
}

function yieldToEventLoop() {
  return new Promise((resolve) => setImmediate(resolve))
}

async function recordAutoWorkerError(runId, error) {
  const message = String(error?.message || error || '未知错误').slice(0, 500)
  logger.error(`模拟运行自动推进失败 #${runId}：${message}`)
  try {
    await SimulationRun.update(
      { lastError: message },
      { where: { id: runId, status: 'running' } },
    )
  } catch (updateError) {
    logger.error(`记录自动运行错误失败 #${runId}：${updateError.message}`)
  }
  writeOperationLog({
    module: '模拟运行',
    action: '自动推进失败',
    targetType: 'simulation_run',
    targetId: runId,
    detail: message,
    result: 'failure',
  })
}

async function finalizeAutoRunSafely(runId, retryDelay) {
  try {
    const result = await completeRunInternal(runId, { auto: true })
    if (result.state === 'not_reached') return { notReached: true }
    return { done: true, state: result.state }
  } catch (error) {
    await recordAutoWorkerError(runId, error)
    return { retry: true, delayMs: Math.min(retryDelay * 2, 30000) }
  }
}

async function runAutoWorker(runId) {
  if (activeWorkers.has(runId)) return
  activeWorkers.add(runId)
  let retryDelay = 1000
  try {
    while (!workerStopped) {
      let step
      try {
        step = await processNextDayInternal(runId, { expectedMode: 'auto' })
        retryDelay = 1000
      } catch (error) {
        await recordAutoWorkerError(runId, error)
        await workerDelay(retryDelay)
        retryDelay = Math.min(retryDelay * 2, 30000)
        continue
      }
      if (step.state === 'not_running' || step.state === 'mode_mismatch') break
      if (step.state === 'reached_duration') {
        const finalized = await finalizeAutoRunSafely(runId, Math.max(retryDelay, 1000))
        if (finalized.retry) {
          await workerDelay(finalized.delayMs)
          retryDelay = Math.min(Math.max(finalized.delayMs, 1000), 30000)
          continue
        }
        if (finalized.notReached) continue
        break
      }
      if (step.state === 'day_processed') {
        emitRunProgress(step.run, step.farmOwnerUserId, false)
        emitWarningCreationEvents(step.newWarnings, step.farmOwnerUserId)
        emitWarningUpdateEvents(step.eventDayFinalized, step.farmOwnerUserId)
        if (step.hazardReminders?.length) {
          emitHazardReminderEvents(step.hazardReminders, step.farmOwnerUserId)
          await notifyHazardReminderAdmins(step)
        }
        await yieldToEventLoop()
        if (AUTO_STEP_INTERVAL_MS > 0) await workerDelay(AUTO_STEP_INTERVAL_MS)
        continue
      }
      break
    }
  } finally {
    activeWorkers.delete(runId)
    if (!workerStopped) {
      try {
        const still = await SimulationRun.findByPk(runId, {
          attributes: ['id', 'status', 'mode'],
        })
        if (still && still.status === 'running' && still.mode === 'auto') {
          scheduleAutoWorker(runId, 50)
        }
      } catch (error) {
        logger.error(`检查自动运行状态失败 #${runId}：${error.message}`)
      }
    }
  }
}

function scheduleAutoWorker(runIdInput, delayMs = 0) {
  if (WORKER_DISABLED || workerStopped) return
  const runId = Number(runIdInput)
  if (!Number.isInteger(runId) || runId <= 0) return
  if (activeWorkers.has(runId) || scheduledWorkers.has(runId)) return
  scheduledWorkers.add(runId)
  const timer = setTimeout(() => {
    scheduledWorkers.delete(runId)
    runAutoWorker(runId).catch((error) => {
      logger.error(`模拟运行自动Worker异常 #${runId}：${error.message}`)
    })
  }, Math.max(0, Number(delayMs) || 0))
  if (typeof timer.unref === 'function') timer.unref()
}

async function resumeAutoWorkers() {
  if (WORKER_DISABLED || workerStopped) return
  try {
    const runs = await SimulationRun.findAll({
      where: { status: 'running', mode: 'auto' },
      attributes: ['id'],
    })
    for (const run of runs) scheduleAutoWorker(run.id)
  } catch (error) {
    logger.error(`恢复自动模拟运行失败，稍后重试：${error.message}`)
    if (!workerResumeTimer && !workerStopped) {
      workerResumeTimer = setTimeout(() => {
        workerResumeTimer = null
        resumeAutoWorkers().catch(() => {})
      }, 5000)
      if (typeof workerResumeTimer.unref === 'function') workerResumeTimer.unref()
    }
  }
}

function startSimulationWorker() {
  if (WORKER_DISABLED) return
  workerStopped = false
  if (workerResumeTimer) return
  workerResumeTimer = setTimeout(() => {
    workerResumeTimer = null
    resumeAutoWorkers().catch(() => {})
  }, 0)
  if (typeof workerResumeTimer.unref === 'function') workerResumeTimer.unref()
}

function stopSimulationWorker() {
  workerStopped = true
  if (workerResumeTimer) {
    clearTimeout(workerResumeTimer)
    workerResumeTimer = null
  }
}

module.exports = {
  // 生命周期
  startRun,
  listRuns,
  getRunDetail,
  advanceRun,
  pauseRun,
  resumeRun,
  updateRunDuration,
  resetRun,
  switchRunMode,
  finishRun,
  replayRun,
  completeRunInternal,
  // 预警处理后的风险刷新
  recalculateBatchRiskAfterWarningChange,
  // Worker
  startSimulationWorker,
  stopSimulationWorker,
  resumeAutoWorkers,
  scheduleAutoWorker,
  // 常量与工具（供 warningService / simulationReportService 复用）
  ALGORITHM_VERSION,
  isAdminUser,
  userRoles,
  currentUserId,
  actorUsername,
  toDateOnly,
  iso,
  round2,
  numOrNull,
  boolFlag,
  parseSimId,
  parseOptionalSimId,
  parseOptionalDateOnlyValue,
  parseDateRangeQuery,
  parseBooleanInput,
  serializeRun,
  serializeRunBatch,
  serializeReportBase,
  serializeWarningEvent,
  computeRiskState,
  groupWarningsByBatch,
  warningRowKey,
  userBrief,
  emitFarmEvent,
  safeCreateNotification,
  safeNotifyAdmins,
  writeOperationLog,
}

// 服务加载后自动恢复未完成的自动运行（无需修改 server.js）。
startSimulationWorker()

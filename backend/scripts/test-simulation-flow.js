'use strict'

/**
 * 模拟运行 / 预警 / 报告 端到端测试（真实 MySQL 2.1 库）。
 * - 使用独立测试用户、农场与配置数据；结束后清理。
 * - 通过独立 Express 测试应用挂载本模块路由（不修改 routes/index.js）。
 * - 覆盖：手动 start/advance/预警处理/finish/replay、报告补摘要/提醒/提交/冲突审核(merge/append/create)、
 *   自动模式 Worker 完成与报告草稿、报告销毁、驳回/重提/作废、预警催办。
 */

const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
process.env.SIMULATION_PROGRESS_EVENT_INTERVAL_MS = '50'
process.env.SIMULATION_STEP_INTERVAL_MS = '5'

const assert = require('node:assert/strict')
const express = require('express')
const bcrypt = require('bcryptjs')

const {
  sequelize,
  User,
  Role,
  UserRole,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  SimulationConfigMetric,
  SimulationDetector,
  PlantingBatch,
  SimulationRun,
  SimulationRunBatch,
  SimulationWarning,
  SimulationReport,
  EnvironmentObservation,
  ApprovalRequest,
  HarvestRecord,
  Crop,
  CropCondition,
  ClimateSeasonProfile,
  ClimateHazardProfile,
  Notification,
} = require('../models')
const engine = require('../services/simulationEngine')
const simulationRunRoutes = require('../routes/simulationRuns')
const simulationReportRoutes = require('../routes/simulationReports')
const warningRoutes = require('../routes/warnings')
const simulationReportService = require('../services/simulationReportService')
const simulationRunService = require('../services/simulationRunService')
const simulationPlanService = require('../services/simulationPlanService')
const errorHandler = require('../middleware/errorHandler')
const { signAccessToken } = require('../utils/jwt')

const BASE_DATE = '2027-06-15'
// 回归测试使用1天周期，确保模拟在最早预警/审批节点结束时已超过批次作物周期，
// 从而覆盖“可采收 -> 报告审批 -> 已采收”的2.1状态链路；真实业务使用作物标准周期。
const TEST_GROWTH_CYCLE_DAYS = 1
const CLIMATE_LOCATION_ID = 15 // 湛江：夏季台风/强降雨概率高
const CROP_ID = 1 // 水稻，140 天
const PASSWORD = 'Sim@123456'

const THRESHOLD_SPECS = {
  temperature: [20, 22, '℃'],
  humidity: [60, 70, '%'],
  light: [15000, 25000, 'lx'],
  oxygen: [20.5, 21.2, '%'],
  co2: [550, 650, 'ppm'],
  pressure: [100, 102, 'kPa'],
  ph: [6.2, 6.8, ''],
  wind_speed: [1.2, 1.8, 'm/s'],
  rainfall: [900, 1600, 'mm'],
}
const TEXT_METRICS = ['water', 'soil', 'nutrient']
const ALL_KEYS = [
  'temperature',
  'humidity',
  'light',
  'water',
  'soil',
  'nutrient',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
  'rainfall',
]
const CONTROLLED_ALERT_KEYS = [
  'temperature',
  'humidity',
  'light',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
]

function addDays(value, amount) {
  const date = new Date(`${value}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function keyFor(value) {
  return `simtest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}` +
    (value ? `_${value}` : '')
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

let server = null
let baseUrl = null
const cleanup = {
  userIds: [],
  farmId: null,
}
let passed = 0

function check(condition, message, extra) {
  if (!condition) {
    throw new Error(`断言失败：${message}${extra !== undefined ? ` :: ${JSON.stringify(extra)}` : ''}`)
  }
  passed += 1
}

function section(title) {
  console.log(`\n=== ${title} ===`)
}

async function startTestApp() {
  const app = express()
  app.use(express.json())
  app.use('/api/simulation-runs', simulationRunRoutes)
  app.use('/api/farms', simulationRunRoutes.farmRouter)
  app.use('/api/simulation-reports', simulationReportRoutes)
  app.use('/api/warnings', warningRoutes)
  app.use((_req, res) => {
    res.status(404).json({ code: 40401, message: '接口不存在', data: null })
  })
  app.use(errorHandler)
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve)
  })
  baseUrl = `http://127.0.0.1:${server.address().port}`
}

async function api(method, requestPath, token, body) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${baseUrl}${requestPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  let json = null
  try {
    json = await response.json()
  } catch (_error) {
    json = null
  }
  return {
    status: response.status,
    code: json ? json.code : null,
    message: json ? json.message : null,
    data: json ? json.data : null,
  }
}

async function ok(method, requestPath, token, body, label) {
  const result = await api(method, requestPath, token, body)
  if (result.status !== 200 || result.code !== 0) {
    throw new Error(
      `[${label || `${method} ${requestPath}`}] 期望成功，实际 HTTP ${result.status} code=${result.code} message=${result.message} data=${JSON.stringify(result.data)}`,
    )
  }
  return result.data
}

async function fail(method, requestPath, token, body, expectedStatus, expectedCode, label) {
  const result = await api(method, requestPath, token, body)
  if (result.status !== expectedStatus || result.code !== expectedCode) {
    throw new Error(
      `[${label || `${method} ${requestPath}`}] 期望 HTTP ${expectedStatus}/${expectedCode}，实际 HTTP ${result.status} code=${result.code} message=${result.message} data=${JSON.stringify(result.data)}`,
    )
  }
  passed += 1
  return result
}

async function buildClimateSnapshot() {
  const profiles = await ClimateSeasonProfile.findAll({
    where: { climateLocationId: CLIMATE_LOCATION_ID },
  })
  const hazards = await ClimateHazardProfile.findAll({
    where: { climateLocationId: CLIMATE_LOCATION_ID },
  })
  const profileBySeason = new Map(profiles.map((row) => [row.season, row]))
  const hazardBySeason = new Map(hazards.map((row) => [row.season, row]))
  const seasons = {}
  for (const season of engine.SEASONS) {
    const profile = profileBySeason.get(season)
    const hazard = hazardBySeason.get(season)
    const pressureRaw = Number(profile.pressureAvg)
    seasons[season] = {
      avgTemperature: Number(profile.avgTemperature),
      precipitation: Number(profile.precipitation),
      avgWindSpeed: Number(profile.avgWindSpeed),
      pressure: pressureRaw > 200 ? pressureRaw / 10 : pressureRaw,
      oxygen: Number(profile.oxygenPct),
      co2: Number(profile.co2Ppm),
      ph: Number(profile.ph),
      hazards: {
        typhoon: Number(hazard.typhoonPct),
        drought: Number(hazard.droughtPct),
        heavy_rain: Number(hazard.heavyRainPct),
        heavy_snow: Number(hazard.heavySnowPct),
        sandstorm: Number(hazard.sandstormPct),
        haze: Number(hazard.hazePct),
      },
    }
  }
  return { locationId: CLIMATE_LOCATION_ID, name: '湛江', seasons }
}

function metricRowsForMethod(method) {
  const isControlled = method === 'climate_controlled'
  const rows = []
  for (const conditionKey of ALL_KEYS) {
    if (TEXT_METRICS.includes(conditionKey)) {
      rows.push({
        conditionKey,
        lowerValue: null,
        upperValue: null,
        unit: null,
        rawValue: '测试说明',
        source: 'manual',
        alertEnabled: false,
      })
      continue
    }
    if (isControlled && THRESHOLD_SPECS[conditionKey]) {
      const [lower, upper, unit] = THRESHOLD_SPECS[conditionKey]
      rows.push({
        conditionKey,
        lowerValue: lower,
        upperValue: upper,
        unit,
        rawValue: null,
        source: 'manual',
        alertEnabled: CONTROLLED_ALERT_KEYS.includes(conditionKey),
      })
      continue
    }
    rows.push({
      conditionKey,
      lowerValue: null,
      upperValue: null,
      unit: THRESHOLD_SPECS[conditionKey] ? THRESHOLD_SPECS[conditionKey][2] : null,
      rawValue: null,
      source: 'manual',
      alertEnabled: false,
    })
  }
  return rows
}

async function setupTestData() {
  const roleAdmin = await Role.findOne({ where: { code: 'admin' } })
  const roleUser = await Role.findOne({ where: { code: 'user' } })
  const suffix = keyFor('flow')
  const passwordHash = bcrypt.hashSync(PASSWORD, 10)
  const owner = await User.create({
    username: `simo_${suffix}`.slice(0, 50),
    passwordHash,
    realName: '模拟测试用户',
    status: 'active',
    mustChangePassword: false,
    tokenVersion: 0,
  })
  cleanup.userIds.push(Number(owner.id))
  await UserRole.create({ userId: owner.id, roleId: roleUser.id })
  const admin = await User.create({
    username: `sima_${suffix}`.slice(0, 50),
    passwordHash,
    realName: '模拟测试管理员',
    status: 'active',
    mustChangePassword: false,
    tokenVersion: 0,
  })
  cleanup.userIds.push(Number(admin.id))
  await UserRole.create({ userId: admin.id, roleId: roleAdmin.id })

  const crop = await Crop.findByPk(CROP_ID)
  const cropConditions = await CropCondition.findAll({ where: { cropId: CROP_ID } })
  const climateSnapshot = await buildClimateSnapshot()
  const expectedHarvestDate = addDays(BASE_DATE, Number(crop.growthCycleDays) - 1)

  const data = await sequelize.transaction(async (transaction) => {
    const farm = await Farm.create(
      {
        ownerUserId: owner.id,
        name: `模拟测试农场-${suffix}`.slice(0, 100),
        climateLocationId: CLIMATE_LOCATION_ID,
        totalArea: 100,
        status: 'active',
        approvalStatus: 'approved',
        simulationCurrentDate: addDays(BASE_DATE, -1),
        createdBy: owner.id,
      },
      { transaction },
    )
    cleanup.farmId = Number(farm.id)
    const version = await FarmConfigVersion.create(
      {
        farmId: farm.id,
        versionNo: 1,
        climateLocationId: CLIMATE_LOCATION_ID,
        status: 'approved',
        referenceVersion: 'A-v1.4+B-v1.0',
        createdBy: owner.id,
        submittedBy: owner.id,
        submittedAt: new Date(),
        reviewedBy: admin.id,
        reviewedAt: new Date(),
        reviewComment: '测试数据直接生效',
      },
      { transaction },
    )
    await farm.update({ activeConfigVersionId: version.id }, { transaction })

    const regionSpecs = [
      { suffix: 'A', displayName: `测试露天区-${suffix}`, plantingMethod: 'open_field', area: 10 },
      {
        suffix: 'B',
        displayName: `测试受控区-${suffix}`,
        plantingMethod: 'climate_controlled',
        area: 10,
      },
      {
        suffix: 'C',
        displayName: `测试设施区-${suffix}`,
        plantingMethod: 'protected_cultivation',
        area: 10,
      },
    ]
    const batchIds = {}
    const batchContext = {}
    for (const spec of regionSpecs) {
      const region = await FarmRegion.create(
        {
          farmId: farm.id,
          cropId: CROP_ID,
          displayName: spec.displayName,
          area: spec.area,
          plantingMethod: spec.plantingMethod,
          status: 'active',
          sortNo: 0,
        },
        { transaction },
      )
      const configRegion = await FarmConfigRegion.create(
        {
          configVersionId: version.id,
          sourceRegionId: region.id,
          cropId: CROP_ID,
          displayName: spec.displayName,
          area: spec.area,
          plantingMethod: spec.plantingMethod,
          sortNo: 0,
        },
        { transaction },
      )
      await SimulationConfigMetric.bulkCreate(
        metricRowsForMethod(spec.plantingMethod).map((row) => ({
          ...row,
          configRegionId: configRegion.id,
        })),
        { transaction },
      )
      if (spec.plantingMethod !== 'open_field') {
        await SimulationDetector.create(
          {
            configVersionId: version.id,
            configRegionId: configRegion.id,
            detectorScope: 'region',
            detectorCode: `TEST-${spec.suffix}-${suffix}`.slice(0, 50),
            name: `测试区域侦测器-${spec.suffix}-${suffix}`.slice(0, 100),
            metricKey: null,
            status: 'active',
          },
          { transaction },
        )
      }
      const batch = await PlantingBatch.create(
        {
          regionId: region.id,
          farmId: farm.id,
          cropId: CROP_ID,
          batchNo: `SIMTEST-${suffix}-${spec.suffix}`.slice(0, 64),
          batchName: `模拟测试批次${spec.suffix}-${suffix}`.slice(0, 150),
          plantingDate: BASE_DATE,
          expectedHarvestDate,
          area: spec.area,
          growthStatus: 'planned',
          riskStatus: 'normal',
          ownerUserId: owner.id,
          growthCycleDays: TEST_GROWTH_CYCLE_DAYS,
          expectedYieldPerMu: crop.yieldMean,
          referenceVersion: 'A-v1.4+B-v1.0',
          createdBy: owner.id,
        },
        { transaction },
      )
      batchIds[spec.suffix] = Number(batch.id)
      batchContext[spec.suffix] = {
        regionId: Number(region.id),
        configRegionId: Number(configRegion.id),
        batchId: Number(batch.id),
        batchNo: batch.batchNo,
        method: spec.plantingMethod,
      }
    }
    await SimulationDetector.create(
      {
        configVersionId: version.id,
        configRegionId: null,
        detectorScope: 'external',
        detectorCode: `TEST-EXT-${suffix}`.slice(0, 50),
        name: `测试外部气候侦测器-${suffix}`.slice(0, 100),
        metricKey: null,
        status: 'active',
      },
      { transaction },
    )
    const { fingerprint } = await simulationPlanService.getCurrentPlanFingerprint(farm.id, {
      transaction,
      farm,
    })
    await ApprovalRequest.create(
      {
        requestType: 'simulation_approval',
        targetType: 'farm',
        targetId: farm.id,
        farmId: farm.id,
        submittedBy: owner.id,
        submittedAt: new Date(),
        status: 'approved',
        reviewedBy: admin.id,
        reviewedAt: new Date(),
        comment: '测试数据：模拟前置审批直接通过',
        fingerprint,
      },
      { transaction },
    )
    return { farm, version, batchIds, batchContext }
  })

  const ownerToken = signAccessToken({ id: Number(owner.id), tokenVersion: 0 })
  const adminToken = signAccessToken({ id: Number(admin.id), tokenVersion: 0 })
  return {
    owner,
    admin,
    ownerToken,
    adminToken,
    suffix,
    farm: data.farm,
    version: data.version,
    batchIds: data.batchIds,
    batchContext: data.batchContext,
    crop,
    cropConditions,
    climateSnapshot,
    expectedHarvestDate,
  }
}

function findSeedWithHazardsAndThresholds(context) {
  const controlledThresholds = CONTROLLED_ALERT_KEYS.map((key) => {
    const [lower, upper, unit] = THRESHOLD_SPECS[key]
    return {
      conditionKey: key,
      lowerValue: lower,
      upperValue: upper,
      unit,
      alertEnabled: true,
      source: 'manual',
    }
  })
  const regionB = context.batchContext.B
  const farmId = Number(context.farm.id)
  const searchEndWarning = addDays(BASE_DATE, 25)
  for (let seed = 1; seed <= 20000; seed += 1) {
    const events = engine.sampleHazardEventsForRange({
      seed,
      farmId,
      climateSnapshot: context.climateSnapshot,
      startDate: BASE_DATE,
      endDate: addDays(BASE_DATE, 40),
    })
    const hazard = events.find(
      (event) =>
        event.occurred &&
        event.warningDate &&
        event.warningDate >= BASE_DATE &&
        event.warningDate <= searchEndWarning &&
        event.eventDate >= BASE_DATE &&
        event.eventDate <= context.expectedHarvestDate,
    )
    if (!hazard) continue
    const history = []
    let thresholdOffset = null
    for (let offset = 0; offset <= 20; offset += 1) {
      const date = addDays(BASE_DATE, offset)
      const environment = engine.generateEnvironmentObservations({
        seed,
        farmId,
        regionId: regionB.regionId,
        date,
        method: 'climate_controlled',
        climateSnapshot: context.climateSnapshot,
        thresholds: controlledThresholds,
        cropConditions: context.cropConditions.map((row) => row.get({ plain: true })),
      })
      history.push({ date, metrics: environment.metrics })
      const evaluation = engine.evaluateThresholdWarnings({
        date,
        method: 'climate_controlled',
        observations: history.filter((day) => day.date >= BASE_DATE),
        thresholds: controlledThresholds,
        consecutiveDays: 3,
        farmId,
        regionId: regionB.regionId,
        batchId: regionB.batchId,
      })
      if (evaluation.alerts.length > 0) {
        thresholdOffset = offset
        break
      }
    }
    if (thresholdOffset === null) continue
    return { seed, hazard, thresholdOffset }
  }
  throw new Error('未找到同时满足自然灾害与阈值预警触发的种子')
}

async function waitForRunFinished(runId, token, timeoutMs = 40000) {
  const startedAt = Date.now()
  let last = null
  while (Date.now() - startedAt < timeoutMs) {
    last = await ok('GET', `/api/simulation-runs/${runId}`, token, undefined, '轮询自动运行')
    if (last.status !== 'running') return last
    await sleep(120)
  }
  throw new Error(
    `自动运行 #${runId} 未在 ${timeoutMs}ms 内完成：last=${JSON.stringify(last)}`,
  )
}

async function cleanupTestData() {
  console.log('\n=== 清理测试数据 ===')
  const farmId = cleanup.farmId
  const userIds = cleanup.userIds
  const runIds = []
  const reportIds = []
  const warningIds = []
  const batchIds = []
  const configVersionIds = []
  if (farmId) {
    const [runs] = await sequelize.query('SELECT id FROM simulation_runs WHERE farm_id = :farmId', {
      replacements: { farmId },
    })
    runIds.push(...runs.map((row) => Number(row.id)))
    if (runIds.length) {
      const [reports] = await sequelize.query(
        'SELECT id FROM simulation_reports WHERE farm_id = :farmId',
        { replacements: { farmId } },
      )
      reportIds.push(...reports.map((row) => Number(row.id)))
      const [warnings] = await sequelize.query(
        'SELECT id FROM simulation_warnings WHERE farm_id = :farmId',
        { replacements: { farmId } },
      )
      warningIds.push(...warnings.map((row) => Number(row.id)))
    }
    const [batches] = await sequelize.query(
      'SELECT id FROM planting_batches WHERE farm_id = :farmId',
      { replacements: { farmId } },
    )
    batchIds.push(...batches.map((row) => Number(row.id)))
    const [versions] = await sequelize.query(
      'SELECT id FROM farm_config_versions WHERE farm_id = :farmId',
      { replacements: { farmId } },
    )
    configVersionIds.push(...versions.map((row) => Number(row.id)))
  }

  async function run(sql, replacements) {
    try {
      await sequelize.query(sql, { replacements })
    } catch (error) {
      console.warn(`清理语句失败（忽略）：${sql.split('\n')[0]} -> ${error.message}`)
    }
  }
  if (reportIds.length) {
    await run(
      "DELETE FROM notifications WHERE target_type = 'simulation_report' AND target_id IN (:ids)",
      { ids: reportIds },
    )
  }
  if (warningIds.length) {
    await run(
      "DELETE FROM notifications WHERE target_type = 'simulation_warning' AND target_id IN (:ids)",
      { ids: warningIds },
    )
  }
  if (farmId) {
    await run("DELETE FROM notifications WHERE target_type = 'farm' AND target_id = :farmId", {
      farmId,
    })
  }
  if (userIds.length) {
    await run('DELETE FROM notifications WHERE user_id IN (:ids)', { ids: userIds })
    await run('DELETE FROM operation_logs WHERE user_id IN (:ids)', { ids: userIds })
  }
  if (runIds.length) {
    await run(
      "DELETE FROM operation_logs WHERE username = 'system' AND target_type = 'simulation_run' AND target_id IN (:ids)",
      { ids: runIds.map(String) },
    )
  }
  if (farmId) {
    await run(
      "DELETE FROM approval_requests WHERE farm_id = :farmId OR (target_type = 'simulation_report' AND target_id IN (SELECT id FROM simulation_reports WHERE farm_id = :farmId))",
      { farmId },
    )
    await run('DELETE FROM harvest_records WHERE batch_id IN (SELECT id FROM planting_batches WHERE farm_id = :farmId)', { farmId })
    await run(
      'DELETE FROM farming_record_operators WHERE farming_record_id IN (SELECT id FROM farming_records WHERE batch_id IN (SELECT id FROM planting_batches WHERE farm_id = :farmId))',
      { farmId },
    )
    await run(
      'DELETE FROM farming_records WHERE batch_id IN (SELECT id FROM planting_batches WHERE farm_id = :farmId)',
      { farmId },
    )
    await run('DELETE FROM environment_observations WHERE farm_id = :farmId', { farmId })
    await run('DELETE FROM simulation_warnings WHERE farm_id = :farmId', { farmId })
    await run('DELETE FROM simulation_reports WHERE farm_id = :farmId', { farmId })
    await run(
      'DELETE FROM simulation_run_batches WHERE run_id IN (SELECT id FROM simulation_runs WHERE farm_id = :farmId)',
      { farmId },
    )
    await run('DELETE FROM simulation_runs WHERE farm_id = :farmId', { farmId })
    await run(
      'DELETE FROM simulation_config_metrics WHERE config_region_id IN (SELECT id FROM farm_config_regions WHERE config_version_id IN (SELECT id FROM farm_config_versions WHERE farm_id = :farmId))',
      { farmId },
    )
    await run(
      'DELETE FROM farm_config_regions WHERE config_version_id IN (SELECT id FROM farm_config_versions WHERE farm_id = :farmId)',
      { farmId },
    )
    await run('UPDATE farms SET active_config_version_id = NULL WHERE id = :farmId', { farmId })
    await run('DELETE FROM planting_batches WHERE farm_id = :farmId', { farmId })
    await run('DELETE FROM farm_regions WHERE farm_id = :farmId', { farmId })
    await run('DELETE FROM farm_config_versions WHERE farm_id = :farmId', { farmId })
    await run('DELETE FROM farms WHERE id = :farmId', { farmId })
  }
  if (userIds.length) {
    await run('DELETE FROM user_roles WHERE user_id IN (:ids)', { ids: userIds })
    await run('DELETE FROM users WHERE id IN (:ids)', { ids: userIds })
  }
  console.log(
    `清理完成：farm=${farmId || '-'} runs=${runIds.length} reports=${reportIds.length} warnings=${warningIds.length} batches=${batchIds.length} users=${userIds.length}`,
  )
}

async function main() {
  await sequelize.authenticate()
  await startTestApp()
  const context = await setupTestData()
  const { ownerToken, adminToken, farm, batchIds, batchContext } = context
  const otherToken = signAccessToken({ id: 2, tokenVersion: 0 })
  const otherUser = await User.findByPk(2)
  if (!otherUser || Number(otherUser.tokenVersion || 0) !== 0) {
    throw new Error('user1 测试账号不可用（tokenVersion 变化）')
  }

  section('种子搜索（自然灾害 + 阈值预警）')
  const seedInfo = findSeedWithHazardsAndThresholds(context)
  console.log(
    `seed=${seedInfo.seed} hazard=${seedInfo.hazard.hazardType}@${seedInfo.hazard.warningDate}`,
  )

  section('手动运行：启动与校验')
  const started = await ok(
    'POST',
    `/api/farms/${farm.id}/simulation-runs`,
    ownerToken,
    { mode: 'manual', randomSeed: seedInfo.seed },
    '启动手动运行',
  )
  check(started.id > 0, '返回运行ID')
  check(started.status === 'running', '初始状态 running')
  check(started.mode === 'manual', '模式 manual')
  check(started.baseDate === BASE_DATE, '基准日为基准日期')
  check(started.currentDate === null, 'currentDate 初始为空')
  check(started.progressDays === 0, 'progressDays 初始 0')
  check(started.durationDays === null, '手动模式 durationDays 为空')
  const runId = Number(started.id)

  await fail(
    'POST',
    `/api/farms/${farm.id}/simulation-runs`,
    ownerToken,
    { mode: 'manual', randomSeed: 1 },
    409,
    40901,
    '同农场重复启动',
  )
  await fail(
    'POST',
    `/api/simulation-runs/${runId}/advance`,
    ownerToken,
    { days: 6, expectedCurrentDate: null },
    400,
    40001,
    '推进天数超限',
  )
  await fail(
    'PATCH',
    `/api/simulation-runs/${runId}/mode`,
    ownerToken,
    { mode: 'auto' },
    400,
    40001,
    '切自动未带天数',
  )
  await fail(
    'POST',
    `/api/simulation-runs/${runId}/advance`,
    otherToken,
    { days: 1, expectedCurrentDate: null },
    403,
    40301,
    '跨用户推进',
  )
  await fail(
    'GET',
    `/api/simulation-runs/${runId}`,
    otherToken,
    undefined,
    403,
    40301,
    '跨用户查看运行',
  )
  const otherList = await ok('GET', '/api/warnings?farmId=' + farm.id, otherToken, undefined, '跨用户预警列表')
  check(otherList.total === 0, '跨用户预警列表为空')
  const otherRuns = await ok('GET', `/api/simulation-runs?farmId=${farm.id}`, otherToken, undefined, '跨用户运行列表')
  check(otherRuns.total === 0, '跨用户运行列表为空')

  section('手动推进 + 预警处理')
  let advancedDays = 0
  let handledNatural = 0
  let unhandledThreshold = 0
  let pendingRemaining = 0
  const handledIds = []
  const unhandledIds = []
  const firstHandled = {}
  let lastDetail = null
  for (let round = 0; round < 30; round += 1) {
    lastDetail = await ok('GET', `/api/simulation-runs/${runId}`, ownerToken, undefined, '运行详情')
    if (lastDetail.progressDays >= 28) break
    const advance = await ok(
      'POST',
      `/api/simulation-runs/${runId}/advance`,
      ownerToken,
      { days: 2, expectedCurrentDate: lastDetail.currentDate },
      '手动推进',
    )
    check(advance.daysProcessed >= 1, '实际推进天数 >= 1')
    check(advance.daysProcessed <= 2, '实际推进天数不超过请求')
    advancedDays += advance.daysProcessed
    const pending = await ok(
      'GET',
      `/api/warnings?runId=${runId}&status=pending&pageSize=100`,
      ownerToken,
      undefined,
      '查询待处理预警',
    )
    let remainingThisRound = 0
    for (const warning of pending.list) {
      if (warning.warningType === 'natural_hazard' && warning.batchId === batchIds.A) {
        const handled = await ok(
          'POST',
          `/api/warnings/${warning.id}/handle`,
          ownerToken,
          { decision: 'handle', action: '已关闭通风口并复测' },
          '处理自然灾害预警',
        )
        check(handled.status === 'handled', '处理结果 handled')
        check(handled.handlingMode === 'manual', '处理模式 manual')
        check(handled.affectsYield === true, '处理后按已处理区间影响产量')
        await fail(
          'POST',
          `/api/warnings/${warning.id}/handle`,
          ownerToken,
          { decision: 'handle', action: '重复' },
          409,
          40901,
          '重复处理预警',
        )
        handledNatural += 1
        handledIds.push(Number(warning.id))
        firstHandled.id = Number(warning.id)
      } else if (
        warning.warningType === 'environment_threshold' &&
        warning.batchId === batchIds.B &&
        unhandledThreshold === 0
      ) {
        const handled = await ok(
          'POST',
          `/api/warnings/${warning.id}/handle`,
          ownerToken,
          { decision: 'unhandle', reason: '现场确认无法处理' },
          '标记阈值预警不处理',
        )
        check(handled.status === 'unhandled', '状态 unhandled')
        check(handled.affectsYield === true, '不处理影响产量')
        check(handled.handlingMode === 'manual', '处理模式 manual')
        unhandledThreshold += 1
        unhandledIds.push(Number(warning.id))
        firstHandled.thresholdId = Number(warning.id)
      } else {
        remainingThisRound += 1
      }
    }
    pendingRemaining = remainingThisRound
    if (handledNatural > 0 && unhandledThreshold > 0 && pendingRemaining > 0) break
  }
  check(lastDetail !== null, '手动推进后存在运行详情')
  check(handledNatural > 0, '至少处理一条自然灾害预警')
  check(unhandledThreshold > 0, '至少一条阈值预警标记不处理')
  console.log(
    `推进 ${advancedDays} 天；已处理自然灾 ${handledNatural}，未处理阈值 ${unhandledThreshold}，保留 pending ${pendingRemaining}`,
  )

  const warningList = await ok(
    'GET',
    `/api/warnings?runId=${runId}&warningType=natural_hazard&pageSize=100`,
    ownerToken,
    undefined,
    '自然灾害预警筛选',
  )
  check(
    warningList.list.length > 0 && warningList.list.every((item) => item.warningType === 'natural_hazard'),
    '预警类型筛选生效',
  )
  const warningDetail = await ok(
    'GET',
    `/api/warnings/${firstHandled.id}`,
    ownerToken,
    undefined,
    '预警详情',
  )
  check(warningDetail.run && warningDetail.run.randomSeed === seedInfo.seed, '预警详情含种子')
  check(warningDetail.run.algorithmVersion === 'sim-2.1.0', '预警详情含算法版本')
  check(warningDetail.handlingRecords.length === 1, '预警详情含处理记录')
  check(warningDetail.handlingRecords[0].handlingMode === 'manual', '处理记录模式 manual')

  section('结束运行与报告草稿')
  const finish = await ok(
    'POST',
    `/api/simulation-runs/${runId}/finish`,
    ownerToken,
    {},
    '结束运行',
  )
  check(finish.run.status === 'completed', '运行 completed')
  check(finish.report.status === 'draft', '报告 draft')
  check(finish.report.runId === runId, '报告关联运行')
  const reportId = Number(finish.report.id)
  check(finish.pendingWarningCount === pendingRemaining, '结束转未处理数与结束前 pending 数一致', {
    pending: finish.pendingWarningCount,
    remaining: pendingRemaining,
  })
  const runDetail = await ok('GET', `/api/simulation-runs/${runId}`, ownerToken, undefined, '结束后的运行详情')
  check(runDetail.status === 'completed', '运行详情 completed')
  check(runDetail.warningSummary.pending === 0, '无 pending 预警')
  check(runDetail.warningSummary.unhandled >= 2, '存在 unhandled 预警')
  check(runDetail.observationsSummary.total > 0, '存在环境观测')
  check(runDetail.report && runDetail.report.id === reportId, '运行详情含报告')
  const batchA = runDetail.batches.find((item) => item.batchId === batchIds.A)
  const batchB = runDetail.batches.find((item) => item.batchId === batchIds.B)
  const batchC = runDetail.batches.find((item) => item.batchId === batchIds.C)
  check(batchA.riskStatus === 'normal', '批次A 仅处理预警 -> normal', { risk: batchA.riskStatus })
  check(batchA.adjustedYield !== null, '批次A 结束写入调整产量')
  check(batchB.riskStatus === 'affected', '批次B 未处理阈值预警 -> affected', { risk: batchB.riskStatus })
  check(batchB.lossRate >= 50 && batchB.lossRate <= 70, '批次B 减产率在 50-70', { loss: batchB.lossRate })
  check(batchC.riskStatus === 'affected', '批次C pending 转 unhandled -> affected', { risk: batchC.riskStatus })
  check(batchC.unhandledWarningCount >= 1, '批次C 未处理预警计数 >= 1')
  check(
    round2(batchA.expectedYield + batchB.expectedYield + batchC.expectedYield) ===
      finish.report.totalExpectedYield,
    '报告预计合计等于批次预计合计',
  )
  check(
    round2(batchA.adjustedYield + batchB.adjustedYield + batchC.adjustedYield) ===
      finish.report.totalAdjustedYield,
    '报告调整合计等于批次调整合计',
  )
  const farmAfter = await Farm.findByPk(farm.id)
  check(
    String(farmAfter.simulationCurrentDate).slice(0, 10) === runDetail.currentDate,
    '农场模拟日期同步',
  )
  const remainingPending = await SimulationWarning.count({
    where: { runId, status: 'pending' },
  })
  check(remainingPending === 0, '结束后无 pending 预警')
  const autoUnhandledWarnings = await SimulationWarning.findAll({
    where: { runId, status: 'unhandled', handlingMode: 'auto' },
    order: [['id', 'ASC']],
  })
  const converted = autoUnhandledWarnings.find((warning) =>
    String(warning.handlingAction || '').includes('运行结束'),
  )
  if (pendingRemaining > 0) {
    check(Boolean(converted), '存在结束自动转 unhandled 的预警')
    check(
      converted && String(converted.handlingAction || '').includes('运行结束'),
      '结束转 unhandled 的处理说明含运行结束',
    )
  }
  await fail(
    'POST',
    `/api/simulation-runs/${runId}/finish`,
    ownerToken,
    {},
    409,
    40901,
    '重复结束运行',
  )
  await fail(
    'POST',
    `/api/simulation-runs/${runId}/advance`,
    ownerToken,
    { days: 1, expectedCurrentDate: runDetail.currentDate },
    409,
    40901,
    '已结束运行推进',
  )

  section('复算比对')
  const replay = await ok('POST', `/api/simulation-runs/${runId}/replay`, ownerToken, {}, '复算运行')
  check(replay.consistent === true, '复算结果一致', { summary: replay.summary, diffs: replay.differences.slice(0, 5) })
  check(replay.checkedDays === runDetail.progressDays, '复算天数一致')

  section('预警催办')
  const unhandledForRemind = await SimulationWarning.findOne({
    where: { runId, status: 'unhandled' },
    order: [['id', 'ASC']],
  })
  await fail(
    'POST',
    `/api/warnings/${unhandledForRemind.id}/remind`,
    adminToken,
    {},
    409,
    40901,
    '未超时限催办',
  )
  await fail(
    'POST',
    `/api/warnings/${unhandledForRemind.id}/remind`,
    ownerToken,
    {},
    403,
    40301,
    '非管理员催办预警',
  )
  const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000)
  await SimulationWarning.update(
    { createdAt: threeDaysAgo },
    { where: { id: unhandledForRemind.id }, silent: true },
  )
  const reminded = await ok(
    'POST',
    `/api/warnings/${unhandledForRemind.id}/remind`,
    adminToken,
    {},
    '管理员催办预警',
  )
  check(reminded.reminderCount === 1, '催办次数 1')
  check(reminded.status === 'unhandled', '催办不改状态')
  check(reminded.waitHours >= 48, '等待时长超过时限')
  await fail(
    'POST',
    `/api/warnings/${unhandledForRemind.id}/remind`,
    adminToken,
    {},
    409,
    40901,
    '重复催办未满时限',
  )
  const warnedDetail = await ok(
    'GET',
    `/api/warnings/${unhandledForRemind.id}`,
    ownerToken,
    undefined,
    '催办后预警详情',
  )
  check(warnedDetail.reminder.reminderCount === 1, '详情含催办次数')
  check(warnedDetail.reminder.lastRemindedBy === Number(context.admin.id), '详情含催办人')

  section('报告查询、摘要、提醒与提交')
  const reportList = await ok(
    'GET',
    `/api/simulation-reports?farmId=${farm.id}`,
    ownerToken,
    undefined,
    '报告列表',
  )
  check(reportList.total === 1 && reportList.list[0].id === reportId, '报告列表包含草稿')
  const unsubmittedAdmin = await ok(
    'GET',
    `/api/simulation-reports/unsubmitted?farmId=${farm.id}`,
    adminToken,
    undefined,
    '待提交清单',
  )
  check(unsubmittedAdmin.total === 1, '待提交清单含草稿报告')
  const unsubmittedOwner = await ok(
    'GET',
    '/api/simulation-reports/unsubmitted',
    ownerToken,
    undefined,
    '负责人待提交清单',
  )
  check(
    unsubmittedOwner.list.some((item) => item.id === reportId),
    '负责人待提交清单包含报告',
  )
  await fail(
    'GET',
    `/api/simulation-reports/${reportId}`,
    otherToken,
    undefined,
    403,
    40301,
    '跨用户查看报告',
  )
  const reportDetail = await ok(
    'GET',
    `/api/simulation-reports/${reportId}`,
    ownerToken,
    undefined,
    '报告详情',
  )
  check(reportDetail.run.randomSeed === seedInfo.seed, '报告详情含种子')
  check(reportDetail.run.algorithmVersion === 'sim-2.1.0', '报告详情含算法版本')
  check(reportDetail.warnings.length > 0, '报告详情含预警')
  check(reportDetail.batches.length === 3, '报告详情含 3 个批次')
  check(Array.isArray(reportDetail.observations) && reportDetail.observations.length > 0, '报告详情含观测摘要行')
  check(reportDetail.observationCount === runDetail.observationsSummary.total, '报告详情观测总数一致')
  check(reportDetail.approvals.length === 0, '提交前无审批记录')
  check(reportDetail.warningSummary.unhandled === runDetail.warningSummary.unhandled, '报告预警汇总一致')
  const keywordList = await ok(
    'GET',
    `/api/simulation-reports?farmId=${farm.id}&keyword=${encodeURIComponent(finish.report.reportNo)}`,
    ownerToken,
    undefined,
    '报告编号关键字筛选',
  )
  check(keywordList.total === 1, '报告关键字筛选命中 1 条')
  const remindedReportFirst = await ok(
    'POST',
    `/api/simulation-reports/${reportId}/remind`,
    adminToken,
    {},
    '提醒提交报告',
  )
  check(remindedReportFirst.status === 'draft', '报告提醒不改状态')
  const remindedReportSecond = await ok(
    'POST',
    `/api/simulation-reports/${reportId}/remind`,
    adminToken,
    {},
    '再次提醒提交报告',
  )
  check(Boolean(remindedReportSecond.lastRemindedAt), '重复提醒记录时间')
  await fail(
    'PUT',
    `/api/simulation-reports/${reportId}`,
    ownerToken,
    { summary: '测试摘要', totalAdjustedYield: 999 },
    400,
    40001,
    '修改摘要夹带数值字段',
  )
  const summaryUpdated = await ok(
    'PUT',
    `/api/simulation-reports/${reportId}`,
    ownerToken,
    { summary: '测试报告摘要：模拟运行正常。' },
    '补充报告摘要',
  )
  check(summaryUpdated.summary === '测试报告摘要：模拟运行正常。', '摘要已保存')
  await fail(
    'DELETE',
    `/api/simulation-reports/${reportId}`,
    adminToken,
    undefined,
    403,
    40301,
    '销毁用户端发起的草稿',
  )
  const afterDestroyAttempt = await SimulationReport.findByPk(reportId)
  check(Boolean(afterDestroyAttempt), '非法销毁未删除报告')

  // 为冲突审核准备：人工采收（A、B）
  const manualHarvestA = await HarvestRecord.create({
    batchId: batchIds.A,
    harvestDate: addDays(BASE_DATE, 100),
    harvestArea: 8,
    yield: 3000,
    harvesterId: context.owner.id,
    source: 'manual',
    remark: '人工采收A',
    createdBy: context.owner.id,
  })
  const manualHarvestB = await HarvestRecord.create({
    batchId: batchIds.B,
    harvestDate: addDays(BASE_DATE, 101),
    harvestArea: 8,
    yield: 3100,
    harvesterId: context.owner.id,
    source: 'manual',
    remark: '人工采收B',
    createdBy: context.owner.id,
  })

  const submitted = await ok(
    'POST',
    `/api/simulation-reports/${reportId}/submit`,
    ownerToken,
    {},
    '提交报告审核',
  )
  check(submitted.status === 'pending_review', '报告 pending_review')
  check(submitted.submittedBy === Number(context.owner.id), '记录提交人')
  check(submitted.approvalId > 0, '生成审批请求')
  const approvalId = Number(submitted.approvalId)
  await fail(
    'POST',
    `/api/simulation-reports/${reportId}/submit`,
    ownerToken,
    {},
    409,
    40901,
    '重复提交报告',
  )
  await fail(
    'PUT',
    `/api/simulation-reports/${reportId}`,
    ownerToken,
    { summary: '已提交后再改' },
    409,
    40901,
    '已提交报告修改摘要',
  )
  const pendingDetail = await ok(
    'GET',
    `/api/simulation-reports/${reportId}`,
    ownerToken,
    undefined,
    '待审核报告详情',
  )
  check(pendingDetail.status === 'pending_review', '详情状态 pending_review')
  check(pendingDetail.approvals.length === 1, '详情含一条审批记录')
  check(pendingDetail.harvestConflicts.length === 2, '详情冲突提示 2 个批次')
  check(
    pendingDetail.harvestConflicts.every(
      (item) => item.existingSource === 'manual' && item.existingYield !== null && item.existingRecord,
    ),
    '冲突信息含现有采收摘要字段',
  )
  await fail(
    'PUT',
    `/api/simulation-reports/${reportId}`,
    otherToken,
    { summary: '越权修改' },
    403,
    40301,
    '跨用户修改报告摘要',
  )

  section('报告审核：冲突清单与合并/追加/新增自动采收')
  const reportBeforeReview = await SimulationReport.findByPk(reportId)
  await fail(
    'POST',
    `/api/simulation-reports/${reportId}/review`,
    ownerToken,
    { decision: 'approve', comment: '越权审核' },
    403,
    40301,
    '非管理员审核',
  )
  const conflict = await fail(
    'POST',
    `/api/simulation-reports/${reportId}/review`,
    adminToken,
    { decision: 'approve', comment: '通过' },
    409,
    40901,
    '未给冲突策略审核',
  )
  check(Array.isArray(conflict.data.conflicts), '冲突响应含 conflicts 数组')
  check(conflict.data.conflicts.length === 2, '冲突清单 2 个批次')
  const conflictA = conflict.data.conflicts.find((item) => item.batchId === batchIds.A)
  const conflictB = conflict.data.conflicts.find((item) => item.batchId === batchIds.B)
  check(conflictA.allowedResolutions.includes('merge'), '批次A 允许 merge')
  check(conflictA.allowedResolutions.includes('append'), '批次A 允许 append')
  check(conflictB.allowedResolutions.includes('merge'), '批次B 允许 merge')
  const reportAfterConflict = await SimulationReport.findByPk(reportId)
  check(reportAfterConflict.status === 'pending_review', '冲突后报告状态不变')
  const harvestCountAfterConflict = await HarvestRecord.count({
    where: { batchId: batchIds.C },
  })
  check(harvestCountAfterConflict === 0, '冲突时未生成自动采收')

  const reviewed = await ok(
    'POST',
    `/api/simulation-reports/${reportId}/review`,
    adminToken,
    {
      decision: 'approve',
      comment: '通过，按冲突策略处理',
      harvestConflicts: [
        { batchId: batchIds.A, resolution: 'merge' },
        { batchId: batchIds.B, resolution: 'append' },
      ],
    },
    '审核通过报告',
  )
  check(reviewed.status === 'approved', '报告 approved')
  check(reviewed.autoHarvestCount === 3, '自动采收处理 3 个批次', { reviewed })
  check(reviewed.mergedCount === 1, '合并 1 个批次')
  check(reviewed.appendedCount === 1, '追加 1 个批次')
  check(reviewed.runStatus === 'completed', '通过后运行 completed')

  const harvestsA = await HarvestRecord.findAll({ where: { batchId: batchIds.A } })
  const harvestsB = await HarvestRecord.findAll({ where: { batchId: batchIds.B } })
  const harvestsC = await HarvestRecord.findAll({ where: { batchId: batchIds.C } })
  check(harvestsA.length === 1, '批次A 合并后仍 1 条采收')
  check(harvestsB.length === 2, '批次B 追加后 2 条采收')
  check(harvestsC.length === 1, '批次C 新增 1 条自动采收')
  const mergedA = harvestsA[0]
  const runBatchesAfter = await SimulationRunBatch.findAll({ where: { runId } })
  const runBatchA = runBatchesAfter.find((row) => Number(row.batchId) === batchIds.A)
  const runBatchB = runBatchesAfter.find((row) => Number(row.batchId) === batchIds.B)
  const runBatchC = runBatchesAfter.find((row) => Number(row.batchId) === batchIds.C)
  check(mergedA.source === 'simulation', '合并记录 source=simulation')
  check(Number(mergedA.simulationRunId) === runId, '合并记录写入运行ID')
  check(Number(mergedA.yield) === Number(runBatchA.adjustedYield), '合并记录产量取报告批次调整产量')
  check(Number(mergedA.harvestArea) === Number(runBatchA.area), '合并记录面积取运行批次面积')
  check(String(mergedA.remark || '').includes('合并前'), '合并记录保留原值 remark')
  check(String(mergedA.remark || '').includes('人工采收A'), '合并记录 remark 含原备注')
  check(mergedA.id === manualHarvestA.id, '合并更新原记录而非新增')
  const appendedB = harvestsB.find((row) => Number(row.id) !== Number(manualHarvestB.id))
  check(Boolean(appendedB), '批次B 追加新记录')
  check(Number(appendedB.simulationRunId) === runId, '追加记录写入运行ID')
  check(harvestsB.some((row) => row.source === 'manual'), '追加保留原人工记录')
  check(Number(appendedB.yield) === Number(runBatchB.adjustedYield), '追加记录产量取调整产量')
  check(Number(harvestsC[0].simulationRunId) === runId, '新增自动记录写入运行ID')
  check(Number(harvestsC[0].yield) === Number(runBatchC.adjustedYield), '新增自动记录产量取调整产量')
  check(harvestsC[0].source === 'simulation', '新增记录 source=simulation')
  check(
    harvestsC[0].harvestDate === addDays(BASE_DATE, Number(context.crop.growthCycleDays) - 1),
    '新增记录采收日期取预计采收日',
  )
  const batchAAfter = await PlantingBatch.findByPk(batchIds.A)
  const batchBAfter = await PlantingBatch.findByPk(batchIds.B)
  const batchCAfter = await PlantingBatch.findByPk(batchIds.C)
  check(batchAAfter.growthStatus === 'harvested', '批次A 生长状态 harvested')
  check(batchBAfter.growthStatus === 'harvested', '批次B 生长状态 harvested')
  check(batchCAfter.growthStatus === 'harvested', '批次C 生长状态 harvested')
  check(batchBAfter.riskStatus === 'affected', '批次B 风险保持 affected')
  check(batchCAfter.riskStatus === 'affected', '批次C 风险保持 affected')
  check(batchAAfter.riskStatus === 'normal', '批次A 风险保持 normal')
  const runBatchAStatus = await SimulationRunBatch.findByPk(runBatchA.id)
  check(runBatchAStatus.growthStatus === 'harvested', '运行批次A 生长状态 harvested')
  const approvalRow = await ApprovalRequest.findByPk(approvalId)
  check(approvalRow.status === 'approved', '审批记录 approved')
  check(Number(approvalRow.reviewedBy) === Number(context.admin.id), '审批记录审核人')
  const reportApproved = await SimulationReport.findByPk(reportId)
  check(reportApproved.status === 'approved', '报告落库 approved')
  await fail(
    'POST',
    `/api/simulation-reports/${reportId}/review`,
    adminToken,
    { decision: 'approve', comment: '重复审核' },
    409,
    40901,
    '重复审核报告',
  )
  await fail(
    'POST',
    `/api/simulation-reports/${reportId}/submit`,
    ownerToken,
    {},
    409,
    40901,
    '已通过报告重新提交',
  )
  const replayApproved = await ok(
    'POST',
    `/api/simulation-runs/${runId}/replay`,
    ownerToken,
    {},
    '通过后复算',
  )
  check(replayApproved.consistent === true, '报告通过后复算仍一致')

  section('自动模式：管理员发起、自动完成、销毁草稿')
  const farmCurrentAfterManual = (await Farm.findByPk(farm.id)).simulationCurrentDate
  const autoBase = addDays(String(farmCurrentAfterManual).slice(0, 10), 1)
  const batchD = await PlantingBatch.create({
    regionId: batchContext.B.regionId,
    farmId: farm.id,
    cropId: CROP_ID,
    batchNo: `SIMTEST-${context.suffix}-D`.slice(0, 64),
    batchName: `模拟测试批次D-${context.suffix}`.slice(0, 150),
    plantingDate: autoBase,
    expectedHarvestDate: addDays(autoBase, Number(context.crop.growthCycleDays) - 1),
    area: 5,
    growthStatus: 'planned',
    riskStatus: 'normal',
    ownerUserId: context.owner.id,
      growthCycleDays: TEST_GROWTH_CYCLE_DAYS,
    expectedYieldPerMu: context.crop.yieldMean,
    referenceVersion: 'A-v1.4+B-v1.0',
    createdBy: context.owner.id,
  })
  const autoStart = await ok(
    'POST',
    `/api/farms/${farm.id}/simulation-runs`,
    adminToken,
    { mode: 'auto', durationDays: 5, randomSeed: 7 },
    '管理员启动自动运行',
  )
  check(autoStart.status === 'running', '自动运行启动返回 running')
  check(autoStart.createdPortal === 'admin', '管理员发起 createdPortal=admin')
  check(autoStart.durationDays === 5, '自动运行记录目标天数')
  const autoRunId = Number(autoStart.id)
  const autoDone = await waitForRunFinished(autoRunId, adminToken)
  check(autoDone.status === 'completed', '自动运行完成', { last: autoDone })
  check(autoDone.progressDays === 5, '自动运行推进到目标天数')
  check(autoDone.currentDate === addDays(autoBase, 4), '自动运行当前日期正确')
  check(Boolean(autoDone.finishedAt), '自动运行写入结束时间')
  const autoReport = autoDone.report
  check(autoReport && autoReport.status === 'draft', '自动运行生成草稿报告')
  const autoReportId = Number(autoReport.id)
  const autoRunBatches = await SimulationRunBatch.findAll({ where: { runId: autoRunId } })
  check(
    autoRunBatches.length === 1 && Number(autoRunBatches[0].batchId) === Number(batchD.id),
    '自动运行包含新批次D',
  )
  check(autoRunBatches[0].adjustedYield !== null, '自动运行完成写入调整产量')
  const autoObservations = await EnvironmentObservation.count({ where: { runId: autoRunId } })
  check(autoObservations > 0, '自动运行生成环境观测')
  const autoWarnings = await SimulationWarning.findAll({ where: { runId: autoRunId } })
  check(
    autoWarnings.every((warning) => warning.status !== 'pending'),
    '自动运行预警均在生成时自动处理',
  )
  const adminDraftList = await ok(
    'GET',
    '/api/simulation-reports?status=draft&page=1&pageSize=50',
    adminToken,
    undefined,
    '管理员草稿报告列表',
  )
  const adminDraftRow = (adminDraftList.list || []).find(
    (row) => Number(row.id) === Number(autoReportId),
  )
  check(adminDraftRow && adminDraftRow.canDestroy === true, '管理员本人/管理端草稿 canDestroy=true')
  const autoReplay = await ok(
    'POST',
    `/api/simulation-runs/${autoRunId}/replay`,
    adminToken,
    {},
    '自动运行复算',
  )
  check(autoReplay.consistent === true, '自动运行复算一致（发布前）', {
    summary: autoReplay.summary,
    diffs: autoReplay.differences.slice(0, 5),
  })
  const autoRemind = await ok(
    'POST',
    `/api/simulation-reports/${autoReportId}/remind`,
    adminToken,
    {},
    '提醒自动报告',
  )
  check(autoRemind.status === 'draft', '自动报告提醒后仍 draft')
  await fail(
    'POST',
    `/api/simulation-reports/${autoReportId}/review`,
    adminToken,
    { decision: 'approve', comment: '草稿不可审核' },
    409,
    40901,
    '草稿报告审核',
  )
  const destroyed = await ok(
    'DELETE',
    `/api/simulation-reports/${autoReportId}`,
    adminToken,
    undefined,
    '管理员销毁管理员来源草稿',
  )
  check(destroyed.destroyed === true, '报告销毁标记')
  check(destroyed.runStatus === 'voided', '销毁后运行 voided')
  check((await SimulationReport.findByPk(autoReportId)) === null, '报告物理销毁')
  const autoRunAfterDestroy = await SimulationRun.findByPk(autoRunId)
  check(autoRunAfterDestroy.status === 'voided', '运行落库 voided')
  const batchDAfterDestroy = await PlantingBatch.findByPk(batchD.id)
  check(batchDAfterDestroy.growthStatus !== 'harvested', '草稿销毁不生成自动采收')

  section('自动模式：报告驳回、重提与作废')
  const autoBase2 = addDays(
    String((await Farm.findByPk(farm.id)).simulationCurrentDate).slice(0, 10),
    1,
  )
  const batchE = await PlantingBatch.create({
    regionId: batchContext.A.regionId,
    farmId: farm.id,
    cropId: CROP_ID,
    batchNo: `SIMTEST-${context.suffix}-E`.slice(0, 64),
    batchName: `模拟测试批次E-${context.suffix}`.slice(0, 150),
    plantingDate: autoBase2,
    expectedHarvestDate: addDays(autoBase2, Number(context.crop.growthCycleDays) - 1),
    area: 4,
    growthStatus: 'planned',
    riskStatus: 'normal',
    ownerUserId: context.owner.id,
      growthCycleDays: TEST_GROWTH_CYCLE_DAYS,
    expectedYieldPerMu: context.crop.yieldMean,
    referenceVersion: 'A-v1.4+B-v1.0',
    createdBy: context.owner.id,
  })
  const autoStart2 = await ok(
    'POST',
    `/api/farms/${farm.id}/simulation-runs`,
    ownerToken,
    { mode: 'auto', durationDays: 3, randomSeed: 11 },
    '负责人启动第二次自动运行',
  )
  check(autoStart2.createdPortal === 'user', '用户发起 createdPortal=user')
  const autoRunId2 = Number(autoStart2.id)
  const autoDone2 = await waitForRunFinished(autoRunId2, ownerToken)
  check(autoDone2.status === 'completed', '第二次自动运行完成', { last: autoDone2 })
  check(autoDone2.progressDays === 3, '第二次自动运行推进 3 天')
  const autoReportId2 = Number(autoDone2.report.id)
  const adminUserDraftList = await ok(
    'GET',
    '/api/simulation-reports?status=draft&page=1&pageSize=50',
    adminToken,
    undefined,
    '管理员查看用户端草稿列表',
  )
  const adminUserDraftRow = (adminUserDraftList.list || []).find(
    (row) => Number(row.id) === Number(autoReportId2),
  )
  check(
    adminUserDraftRow && adminUserDraftRow.canDestroy === false,
    '用户端发起的草稿对管理员 canDestroy=false',
  )
  const autoRunBatches2 = await SimulationRunBatch.findAll({ where: { runId: autoRunId2 } })
  check(
    !autoRunBatches2.some((row) => Number(row.batchId) === Number(batchD.id)) &&
      autoRunBatches2.some((row) => Number(row.batchId) === Number(batchE.id)),
    '第二次自动运行不包含已可采收的批次D，仅包含新批次E',
  )
  const autoSubmitted = await ok(
    'POST',
    `/api/simulation-reports/${autoReportId2}/submit`,
    ownerToken,
    {},
    '提交自动报告',
  )
  check(autoSubmitted.status === 'pending_review', '自动报告 pending_review')
  await fail(
    'POST',
    `/api/simulation-reports/${autoReportId2}/review`,
    adminToken,
    { decision: 'reject' },
    400,
    40001,
    '驳回未填原因',
  )
  const rejected = await ok(
    'POST',
    `/api/simulation-reports/${autoReportId2}/review`,
    adminToken,
    { decision: 'reject', comment: '摘要不完整，请补充' },
    '驳回报告',
  )
  check(rejected.status === 'rejected', '报告 rejected')
  check(rejected.runStatus === 'completed', '驳回后运行仍 completed')
  check(rejected.autoHarvestCount === 0, '驳回不生成自动采收')
  const harvestsAfterReject = await HarvestRecord.findAll({
    where: { batchId: [batchD.id, batchE.id] },
  })
  check(harvestsAfterReject.length === 0, '驳回未写入采收记录')
  const rejectedDetail = await ok(
    'GET',
    `/api/simulation-reports/${autoReportId2}`,
    ownerToken,
    undefined,
    '驳回报告详情',
  )
  check(rejectedDetail.status === 'rejected', '详情 rejected')
  check(rejectedDetail.reviewComment === '摘要不完整，请补充', '详情含驳回原因')
  check(rejectedDetail.approvals.length === 1, '驳回后审批记录 1 条')
  const resubmit = await ok(
    'PUT',
    `/api/simulation-reports/${autoReportId2}`,
    ownerToken,
    { summary: '补充后的摘要' },
    '驳回后补充摘要',
  )
  check(resubmit.summary === '补充后的摘要', '驳回后摘要可补充')
  const resubmitted = await ok(
    'POST',
    `/api/simulation-reports/${autoReportId2}/submit`,
    ownerToken,
    {},
    '驳回后重新提交',
  )
  check(resubmitted.status === 'pending_review', '重提 pending_review')
  check(Number(resubmitted.approvalId) !== Number(autoSubmitted.approvalId), '重提生成新审批记录')
  const approvals2 = await ApprovalRequest.findAll({
    where: { requestType: 'report_review', targetType: 'simulation_report', targetId: autoReportId2 },
    order: [['id', 'ASC']],
  })
  check(approvals2.length === 2, '历次审批记录均保留')
  check(approvals2[0].status === 'rejected' && approvals2[1].status === 'pending', '新旧审批状态正确')
  // 通过审批中心导出函数复核：reviewReportByApprovalId 直接以审批记录为入口。
  const approvalCenterUser = {
    user: { id: Number(context.admin.id), username: context.admin.username },
    permissions: ['data:view-all'],
  }
  const voidedReport = await simulationReportService.reviewReportByApprovalId(
    Number(approvals2[1].id),
    { decision: 'void', comment: '模拟结果异常，作废' },
    approvalCenterUser,
    { ip: null },
  )
  check(voidedReport.status === 'voided', '报告 voided')
  check(voidedReport.runStatus === 'voided', '作废后运行 voided')
  check(voidedReport.autoHarvestCount === 0, '作废不生成自动采收')
  check(voidedReport.approvalStatus === 'voided', '作废同步审批记录')
  const autoRunAfterVoid = await SimulationRun.findByPk(autoRunId2)
  check(autoRunAfterVoid.status === 'voided', '运行落库 voided')
  const reportAfterVoid = await SimulationReport.findByPk(autoReportId2)
  check(reportAfterVoid.status === 'voided', '报告保留并 voided')
  await fail(
    'POST',
    `/api/simulation-reports/${autoReportId2}/submit`,
    ownerToken,
    {},
    409,
    40901,
    '作废报告再提交',
  )
  await fail(
    'POST',
    `/api/simulation-reports/${autoReportId2}/review`,
    adminToken,
    { decision: 'approve', comment: '作废后再通过' },
    409,
    40901,
    '作废报告再审核',
  )
  const harvestsAfterVoid = await HarvestRecord.findAll({
    where: { batchId: [batchD.id, batchE.id] },
  })
  check(harvestsAfterVoid.length === 0, '作废不产生自动采收')
  const batchEAfterVoid = await PlantingBatch.findByPk(batchE.id)
  check(
    batchEAfterVoid.growthStatus === 'growing',
    '作废后可采收批次E 恢复为 growing，可继续下一轮',
  )

  section('自动运行 2 复算')
  const autoReplay2 = await ok(
    'POST',
    `/api/simulation-runs/${autoRunId2}/replay`,
    ownerToken,
    {},
    '作废后复算自动运行2',
  )
  check(autoReplay2.consistent === true, '自动运行2 复算一致', {
    summary: autoReplay2.summary,
    diffs: autoReplay2.differences.slice(0, 5),
  })

  section('Worker 恢复：扫描 running+auto 运行并继续至完成')
  // 模拟“服务重启后恢复”：直接落库一个 running+auto 运行，再调用启动扫描入口。
  const farmBeforeResume = await Farm.findByPk(farm.id)
  const resumeBaseDate = addDays(
    String(farmBeforeResume.simulationCurrentDate).slice(0, 10),
    1,
  )
  const templateRun = await SimulationRun.findByPk(autoRunId2)
  const resumeBatches = await PlantingBatch.findAll({
    where: { id: [batchD.id, batchE.id] },
    order: [['id', 'ASC']],
  })
  const recoverRun = await SimulationRun.create({
    farmId: farm.id,
    configVersionId: farm.activeConfigVersionId,
    baseDate: resumeBaseDate,
    currentDate: null,
    mode: 'auto',
    initialMode: 'auto',
    randomSeed: 21,
    durationDays: 2,
    progressDays: 0,
    status: 'running',
    createdBy: context.owner.id,
    createdPortal: 'user',
    climateSnapshot: templateRun.climateSnapshot,
    algorithmVersion: 'sim-2.1.0',
    startedAt: new Date(),
  })
  for (const batch of resumeBatches) {
    await SimulationRunBatch.create({
      runId: recoverRun.id,
      batchId: batch.id,
      growthStatus: batch.growthStatus,
      riskStatus: batch.riskStatus,
      expectedHarvestDate: batch.expectedHarvestDate,
      area: Number(batch.area),
      expectedYield: round2(Number(batch.expectedYieldPerMu) * Number(batch.area)),
      adjustedYield: null,
      lossRate: null,
      unhandledWarningCount: 0,
    })
  }
  await simulationRunService.resumeAutoWorkers()
  const recovered = await waitForRunFinished(Number(recoverRun.id), ownerToken)
  check(recovered.status === 'completed', '恢复扫描后自动运行完成', { last: recovered })
  check(recovered.progressDays === 2, '恢复扫描后推进到目标天数')
  check(recovered.report && recovered.report.status === 'draft', '恢复扫描后生成草稿报告')

  section('模式切换：自动→手动停止 Worker、手动→自动重新排队')
  const farmForMode = await Farm.findByPk(farm.id)
  const modeBase = addDays(String(farmForMode.simulationCurrentDate).slice(0, 10), 1)
  const batchF = await PlantingBatch.create({
    regionId: batchContext.C.regionId,
    farmId: farm.id,
    cropId: CROP_ID,
    batchNo: `SIMTEST-${context.suffix}-F`.slice(0, 64),
    batchName: `模拟测试批次F-${context.suffix}`.slice(0, 150),
    plantingDate: modeBase,
    expectedHarvestDate: addDays(modeBase, Number(context.crop.growthCycleDays) - 1),
    area: 3,
    growthStatus: 'planned',
    riskStatus: 'normal',
    ownerUserId: context.owner.id,
      growthCycleDays: TEST_GROWTH_CYCLE_DAYS,
    expectedYieldPerMu: context.crop.yieldMean,
    referenceVersion: 'A-v1.4+B-v1.0',
    createdBy: context.owner.id,
  })
  const autoToManualStart = await ok(
    'POST',
    `/api/farms/${farm.id}/simulation-runs`,
    adminToken,
    { mode: 'auto', durationDays: 60, randomSeed: 31 },
    '启动长时自动运行',
  )
  const switchedToManualRunId = Number(autoToManualStart.id)
  const switchedToManual = await ok(
    'PATCH',
    `/api/simulation-runs/${switchedToManualRunId}/mode`,
    ownerToken,
    { mode: 'manual' },
    '自动切手动',
  )
  check(switchedToManual.mode === 'manual', '切手动后模式 manual')
  const progressAtSwitch = switchedToManual.progressDays
  await sleep(600)
  const afterSwitch = await ok(
    'GET',
    `/api/simulation-runs/${switchedToManualRunId}`,
    ownerToken,
    undefined,
    '切手动后的运行详情',
  )
  check(afterSwitch.mode === 'manual', '运行模式保持 manual')
  check(
    afterSwitch.progressDays === progressAtSwitch,
    '切手动后自动 Worker 在日边界停止',
    { before: progressAtSwitch, after: afterSwitch.progressDays },
  )
  const advanceAfterSwitch = await ok(
    'POST',
    `/api/simulation-runs/${switchedToManualRunId}/advance`,
    ownerToken,
    { days: 1, expectedCurrentDate: afterSwitch.currentDate },
    '切手动后手动推进',
  )
  check(advanceAfterSwitch.daysProcessed >= 1, '切手动后可手动推进')
  await fail(
    'POST',
    `/api/simulation-runs/${switchedToManualRunId}/advance`,
    ownerToken,
    { days: 1, expectedCurrentDate: '2000-01-01' },
    409,
    40901,
    '过期 expectedCurrentDate 校验',
  )
  const finishSwitched = await ok(
    'POST',
    `/api/simulation-runs/${switchedToManualRunId}/finish`,
    ownerToken,
    {},
    '结束切手动后的运行',
  )
  check(finishSwitched.run.status === 'completed', '切手动后的运行可结束')
  check(finishSwitched.report.status === 'draft', '切手动后结束生成草稿')

  const batchG = await PlantingBatch.create({
    regionId: batchContext.A.regionId,
    farmId: farm.id,
    cropId: CROP_ID,
    batchNo: `SIMTEST-${context.suffix}-G`.slice(0, 64),
    batchName: `模拟测试批次G-${context.suffix}`.slice(0, 150),
    plantingDate: addDays(
      String((await Farm.findByPk(farm.id)).simulationCurrentDate).slice(0, 10),
      1,
    ),
    expectedHarvestDate: addDays(
      String((await Farm.findByPk(farm.id)).simulationCurrentDate).slice(0, 10),
      Number(context.crop.growthCycleDays),
    ),
    area: 2,
    growthStatus: 'planned',
    riskStatus: 'normal',
    ownerUserId: context.owner.id,
    growthCycleDays: TEST_GROWTH_CYCLE_DAYS,
    expectedYieldPerMu: context.crop.yieldMean,
    referenceVersion: 'A-v1.4+B-v1.0',
    createdBy: context.owner.id,
  })
  void batchG

  const manualToAutoStart = await ok(
    'POST',
    `/api/farms/${farm.id}/simulation-runs`,
    ownerToken,
    { mode: 'manual', randomSeed: 32 },
    '启动手动运行用于切自动',
  )
  const manualToAutoRunId = Number(manualToAutoStart.id)
  const manualAdvance = await ok(
    'POST',
    `/api/simulation-runs/${manualToAutoRunId}/advance`,
    ownerToken,
    { days: 1, expectedCurrentDate: null },
    '切自动前手动推进',
  )
  check(manualAdvance.daysProcessed >= 1, '切自动前已推进至少一天')
  const beforeAutoSwitch = await ok(
    'GET',
    `/api/simulation-runs/${manualToAutoRunId}`,
    ownerToken,
    undefined,
    '切自动前运行详情',
  )
  const switchedToAuto = await ok(
    'PATCH',
    `/api/simulation-runs/${manualToAutoRunId}/mode`,
    ownerToken,
    { mode: 'auto', durationDays: 2 },
    '手动切自动',
  )
  check(switchedToAuto.mode === 'auto', '切自动后模式 auto')
  check(
    switchedToAuto.durationDays === switchedToAuto.progressDays + 2,
    '切自动后目标天数=已推进天数+后续天数',
  )
  check(switchedToAuto.progressDays === beforeAutoSwitch.progressDays, '切模式不改已有进度')
  const autoCompletedAfterSwitch = await waitForRunFinished(manualToAutoRunId, ownerToken)
  check(autoCompletedAfterSwitch.status === 'completed', '切自动后 Worker 推进至完成')
  check(
    autoCompletedAfterSwitch.progressDays === switchedToAuto.durationDays,
    '切自动后推进到目标天数',
  )
  check(
    autoCompletedAfterSwitch.report && autoCompletedAfterSwitch.report.status === 'draft',
    '切自动后自动生成报告草稿',
  )

  section('结果汇总')
  console.log(`通过断言 ${passed} 项；手动运行 #${runId}、自动运行 #${autoRunId}、#${autoRunId2}；报告 #${reportId}`)
}

main()
  .then(async () => {
    console.log('\nE2E RESULT: PASS')
  })
  .catch((error) => {
    console.error('\nE2E RESULT: FAIL')
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    try {
      await cleanupTestData()
    } catch (error) {
      console.error('清理异常：', error)
      process.exitCode = 1
    }
    try {
      if (server) await new Promise((resolve) => server.close(resolve))
    } catch (_error) {
      // ignore
    }
    try {
      await sequelize.close()
    } catch (_error) {
      // ignore
    }
    setTimeout(() => process.exit(process.exitCode || 0), 300).unref()
  })

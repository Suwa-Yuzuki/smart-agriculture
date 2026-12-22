'use strict'

/**
 * 2.1 配置 / 审批 / 侦测器 / 时间推进控制 / 重置 / 审批与批次状态 端到端测试。
 *
 * 使用真实 MySQL、独立测试用户/农场，结束后清理测试数据。
 * 覆盖：
 * - 管理员新建农场直接建立唯一配置；普通用户农场申请通过后建立唯一配置；
 * - 区域按创建顺序统一 [A区]/[B区]/[C区]；
 * - 删除唯一配置不自动生成（可手动重建）；
 * - 外部气候侦测器 / 区域模拟侦测器：自动编码名称、唯一性与露天限制；
 * - 模拟前置审批：提交、待审、通过、区域变化后失效、重新提交；
 * - 开始模拟前置校验（区域、审批、外部/区域侦测器、批次）；
 * - 时间模拟：暂停、修改生长周期、继续、重置；
 * - 环境观测范围 environmentScope=external/facility；
 * - 文档B自动填报农事记录；推进天数达到作物生长周期（含相等）即可采收，报告审批后仅可采收批次变为已采收；
 * - 未处理自然预警在退出前可重新处理，事件日后拒绝处理。
 */

const path = require('node:path')
process.env.NODE_ENV = 'test'
process.env.SIMULATION_STEP_INTERVAL_MS = '30'
process.env.SIMULATION_PROGRESS_EVENT_INTERVAL_MS = '50'
require('dotenv').config({ path: path.join(__dirname, '..', '.env') })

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
  SimulationRun,
  SimulationRunBatch,
  SimulationWarning,
  SimulationReport,
  EnvironmentObservation,
  FarmingRecord,
  PlantingBatch,
  HarvestRecord,
  ApprovalRequest,
  Crop,
  CropOperationTemplate,
  Notification,
} = require('../models')
const apiRoutes = require('../routes')
const errorHandler = require('../middleware/errorHandler')
const simulationRunService = require('../services/simulationRunService')
const { signAccessToken } = require('../utils/jwt')

let server = null
let baseUrl = null
let passed = 0
const cleanup = {
  farmIds: [],
  userIds: [],
}

function addDays(value, amount) {
  const date = new Date(`${value}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function uniqueKey(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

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
  app.use(express.json({ limit: '2mb' }))
  app.use('/api', apiRoutes)
  app.use((_req, res) => {
    res.status(404).json({ code: 40401, message: '接口不存在', data: null })
  })
  app.use(errorHandler)
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  baseUrl = `http://127.0.0.1:${port}/api`
}

async function request(method, urlPath, token, body) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let payload = null
  try {
    payload = await response.json()
  } catch (_error) {
    payload = null
  }
  return { status: response.status, payload }
}

async function ok(method, urlPath, token, body, label) {
  const { status, payload } = await request(method, urlPath, token, body)
  if (status < 200 || status >= 300 || !payload || payload.code !== 0) {
    throw new Error(
      `[${label || `${method} ${urlPath}`}] 期望成功，实际 HTTP ${status} code=${payload?.code} message=${payload?.message} data=${JSON.stringify(payload?.data)}`,
    )
  }
  return payload.data
}

async function fail(method, urlPath, token, body, expectedStatus, expectedCode, label) {
  const { status, payload } = await request(method, urlPath, token, body)
  if (status !== expectedStatus || (expectedCode !== undefined && payload?.code !== expectedCode)) {
    throw new Error(
      `[${label || `${method} ${urlPath}`}] 期望 HTTP ${expectedStatus}/${expectedCode}，实际 HTTP ${status} code=${payload?.code} message=${payload?.message}`,
    )
  }
  return payload
}

async function waitForRunStatus(runId, token, predicate, timeoutMs = 20000) {
  const startedAt = Date.now()
  let last = null
  while (Date.now() - startedAt < timeoutMs) {
    last = await ok('GET', `/simulation-runs/${runId}`, token, undefined, '轮询模拟运行')
    if (predicate(last)) return last
    await sleep(100)
  }
  throw new Error(`运行 #${runId} 未在 ${timeoutMs}ms 内满足条件：${JSON.stringify(last)}`)
}

async function setupUsers() {
  const roleAdmin = await Role.findOne({ where: { code: 'admin' } })
  const roleUser = await Role.findOne({ where: { code: 'user' } })
  assert.ok(roleAdmin && roleUser, '角色 seed 必须存在')
  const suffix = uniqueKey('v21')
  const passwordHash = bcrypt.hashSync('V21@Test123456', 10)
  const owner = await User.create({
    username: `v21u_${suffix}`.slice(0, 50),
    passwordHash,
    realName: '2.1测试用户',
    status: 'active',
    mustChangePassword: false,
    tokenVersion: 0,
  })
  cleanup.userIds.push(Number(owner.id))
  await UserRole.create({ userId: owner.id, roleId: roleUser.id })
  const admin = await User.create({
    username: `v21a_${suffix}`.slice(0, 50),
    passwordHash,
    realName: '2.1测试管理员',
    status: 'active',
    mustChangePassword: false,
    tokenVersion: 0,
  })
  cleanup.userIds.push(Number(admin.id))
  await UserRole.create({ userId: admin.id, roleId: roleAdmin.id })
  return {
    owner,
    admin,
    ownerToken: signAccessToken({ id: owner.id, tokenVersion: 0 }),
    adminToken: signAccessToken({ id: admin.id, tokenVersion: 0 }),
    suffix,
  }
}

async function waitForPath(label, urlPath, token, predicate, timeoutMs = 20000) {
  const startedAt = Date.now()
  let last = null
  while (Date.now() - startedAt < timeoutMs) {
    last = await ok('GET', urlPath, token, undefined, label)
    if (predicate(last)) return last
    await sleep(100)
  }
  throw new Error(`${label} 未满足条件：${JSON.stringify(last)}`)
}

async function cleanupTestData() {
  const farmIds = cleanup.farmIds.filter(Boolean).map(Number)
  const userIds = cleanup.userIds.filter(Boolean).map(Number)
  const farmIdList = farmIds.length ? farmIds.join(',') : '0'
  const userIdList = userIds.length ? userIds.join(',') : '0'
  async function run(sql, replacements = {}) {
    try {
      await sequelize.query(sql, { replacements })
    } catch (error) {
      console.warn(`清理失败（忽略）：${sql.slice(0, 80)} -> ${error.message}`)
    }
  }
  if (farmIds.length) {
    const [runRows] = await sequelize.query(
      `SELECT id FROM simulation_runs WHERE farm_id IN (${farmIdList})`,
    )
    const runIdList = runRows.length ? runRows.map((row) => Number(row.id)).join(',') : '0'
    const [reportRows] = await sequelize.query(
      `SELECT id FROM simulation_reports WHERE farm_id IN (${farmIdList})`,
    )
    const reportIdList = reportRows.length ? reportRows.map((row) => Number(row.id)).join(',') : '0'
    const [warningRows] = await sequelize.query(
      `SELECT id FROM simulation_warnings WHERE farm_id IN (${farmIdList})`,
    )
    const warningIdList = warningRows.length
      ? warningRows.map((row) => Number(row.id)).join(',')
      : '0'
    await run(
      `DELETE FROM notifications WHERE user_id IN (${userIdList})
         OR (target_type = 'farm' AND target_id IN (${farmIdList}))
         OR (target_type = 'simulation_report' AND target_id IN (${reportIdList}))
         OR (target_type = 'simulation_warning' AND target_id IN (${warningIdList}))`,
    )
    await run(`DELETE FROM operation_logs WHERE user_id IN (${userIdList})`)
    if (runIdList !== '0') {
      await run(
        `DELETE FROM operation_logs WHERE username = 'system' AND target_type = 'simulation_run' AND target_id IN (${runIdList})`,
      )
    }
    await run(`DELETE FROM approval_requests WHERE farm_id IN (${farmIdList})`)
    await run(
      `DELETE FROM harvest_records WHERE batch_id IN (SELECT id FROM planting_batches WHERE farm_id IN (${farmIdList}))`,
    )
    await run(
      `DELETE FROM farming_record_operators WHERE farming_record_id IN (SELECT id FROM farming_records WHERE batch_id IN (SELECT id FROM planting_batches WHERE farm_id IN (${farmIdList})))`,
    )
    await run(
      `DELETE FROM farming_records WHERE batch_id IN (SELECT id FROM planting_batches WHERE farm_id IN (${farmIdList})) OR simulation_run_id IN (${runIdList})`,
    )
    await run(`DELETE FROM environment_observations WHERE farm_id IN (${farmIdList})`)
    await run(`DELETE FROM simulation_warnings WHERE farm_id IN (${farmIdList})`)
    await run(`DELETE FROM simulation_reports WHERE farm_id IN (${farmIdList})`)
    await run(`DELETE FROM simulation_run_batches WHERE run_id IN (${runIdList})`)
    await run(`DELETE FROM simulation_runs WHERE farm_id IN (${farmIdList})`)
    await run(
      `DELETE FROM simulation_detectors WHERE config_version_id IN (SELECT id FROM farm_config_versions WHERE farm_id IN (${farmIdList}))`,
    )
    await run(
      `DELETE FROM simulation_config_metrics WHERE config_region_id IN (SELECT id FROM farm_config_regions WHERE config_version_id IN (SELECT id FROM farm_config_versions WHERE farm_id IN (${farmIdList})))`,
    )
    await run(
      `DELETE FROM farm_config_regions WHERE config_version_id IN (SELECT id FROM farm_config_versions WHERE farm_id IN (${farmIdList}))`,
    )
    await run(`UPDATE farms SET active_config_version_id = NULL WHERE id IN (${farmIdList})`)
    await run(`DELETE FROM planting_batches WHERE farm_id IN (${farmIdList})`)
    await run(`DELETE FROM farm_regions WHERE farm_id IN (${farmIdList})`)
    await run(`DELETE FROM farm_config_versions WHERE farm_id IN (${farmIdList})`)
    await run(`DELETE FROM farms WHERE id IN (${farmIdList})`)
  }
  if (userIds.length) {
    await run(`DELETE FROM notifications WHERE user_id IN (${userIdList})`)
    await run(`DELETE FROM operation_logs WHERE user_id IN (${userIdList})`)
    await run(`DELETE FROM user_roles WHERE user_id IN (${userIdList})`)
    await run(`DELETE FROM users WHERE id IN (${userIdList})`)
  }
}

async function main() {
  await sequelize.authenticate()
  await startTestApp()
  const { owner, admin, ownerToken, adminToken, suffix } = await setupUsers()

  const cropLong = await Crop.findByPk(1)
  const cropShort = await Crop.findByPk(181)
  check(Boolean(cropLong && cropShort), '短周期/长周期作物用于 2.1 测试')
  check(Number(cropShort.growthCycleDays) <= 6, '短周期作物生长周期不超过6天', {
    days: cropShort.growthCycleDays,
  })
  const shortCycleDays = Number(cropShort.growthCycleDays)
  const plantingDate = '2027-07-01'

  section('管理员新建农场：直接建立唯一配置')
  const farmA = await ok(
    'POST',
    '/farms',
    adminToken,
    {
      name: `2.1测试农场-${suffix}`.slice(0, 100),
      ownerUserId: Number(owner.id),
      climateLocationId: 15,
      totalArea: 100,
    },
    '管理员新建农场',
  )
  cleanup.farmIds.push(Number(farmA.id))
  const farmARow = await Farm.findByPk(farmA.id)
  check(farmARow.approvalStatus === 'approved', '管理员新建农场直接通过')
  check(Boolean(farmARow.activeConfigVersionId), '管理员新建农场自动建立唯一配置')
  const initialVersions = await FarmConfigVersion.findAll({ where: { farmId: farmA.id } })
  check(initialVersions.length === 1, '初始仅一份配置')
  check(initialVersions[0].status === 'approved', '初始配置无需审批直接生效')

  section('普通用户农场申请通过后建立唯一配置')
  const farmB = await ok(
    'POST',
    '/farms',
    ownerToken,
    {
      name: `2.1申请测试农场-${suffix}`.slice(0, 100),
      climateLocationId: 15,
      totalArea: 30,
    },
    '普通用户新建农场申请',
  )
  cleanup.farmIds.push(Number(farmB.id))
  const farmBInitial = await Farm.findByPk(farmB.id)
  check(farmBInitial.approvalStatus === 'draft', '普通用户农场初始为 draft')
  check(
    (await FarmConfigVersion.count({ where: { farmId: farmB.id } })) === 0,
    '草稿农场不生成配置',
  )
  const submittedFarm = await ok(
    'POST',
    `/farms/${farmB.id}/submit`,
    ownerToken,
    undefined,
    '提交农场申请',
  )
  check(submittedFarm.approvalStatus === 'pending', '农场申请进入 pending')
  const pendingFarmApprovals = await ok(
    'GET',
    `/approvals?requestType=farm_application&status=pending&farmId=${farmB.id}`,
    adminToken,
    undefined,
    '管理员查询农场申请待办',
  )
  const pendingFarmApproval = pendingFarmApprovals.list.find(
    (item) => Number(item.targetId) === Number(farmB.id),
  )
  check(Boolean(pendingFarmApproval), '管理员待办包含新建农场申请')
  await ok(
    'POST',
    `/approvals/${pendingFarmApproval.id}/review`,
    adminToken,
    { decision: 'approve', comment: '2.1 测试通过' },
    '管理员通过农场申请',
  )
  const farmBApproved = await Farm.findByPk(farmB.id)
  check(farmBApproved.approvalStatus === 'approved', '农场申请通过')
  check(Boolean(farmBApproved.activeConfigVersionId), '农场申请通过后建立唯一配置')
  const farmBVersions = await FarmConfigVersion.findAll({ where: { farmId: farmB.id } })
  check(farmBVersions.length === 1 && farmBVersions[0].status === 'approved', '唯一配置已生效')

  section('删除唯一配置不自动生成；手动重建')
  await ok(
    'DELETE',
    `/farm-config-versions/${farmBApproved.activeConfigVersionId}`,
    ownerToken,
    undefined,
    '删除唯一配置',
  )
  check(
    (await FarmConfigVersion.count({ where: { farmId: farmB.id } })) === 0,
    '删除配置后未自动生成新配置',
  )
  const farmBAfterDelete = await Farm.findByPk(farmB.id)
  check(farmBAfterDelete.activeConfigVersionId === null, '删除后农场不再指向配置')
  const farmBRecreated = await ok(
    'POST',
    '/farm-config-versions',
    ownerToken,
    { farmId: Number(farmB.id) },
    '手动重新创建配置',
  )
  check(Number(farmBRecreated.farmId || farmB.id) === Number(farmB.id), '配置创建返回所属农场')
  check(
    (await FarmConfigVersion.count({ where: { farmId: farmB.id } })) === 1,
    '重新创建后仍仅一份配置',
  )

  section('区域按创建顺序统一 A区/B区/C区')
  const createRegion = async (cropId, plantingMethod, area = 10) =>
    ok(
      'POST',
      `/farms/${farmA.id}/regions`,
      ownerToken,
      { cropId: Number(cropId), area, plantingMethod },
      `新增区域-${plantingMethod}-${cropId}`,
    )
  const regionA = await createRegion(cropLong.id, 'open_field')
  const regionB = await createRegion(cropLong.id, 'open_field', 9)
  const regionC = await createRegion(cropShort.id, 'protected_cultivation')
  check(regionA.displayName.endsWith('[A区]'), '第一个区域为 [A区]', {
    name: regionA.displayName,
  })
  check(regionB.displayName.endsWith('[B区]'), '同作物第二个区域也为 [B区]', {
    name: regionB.displayName,
  })
  check(regionC.displayName.endsWith('[C区]'), '第三个区域为 [C区]', {
    name: regionC.displayName,
  })
  check(
    regionA.displayName.replace(/\[[A-Z]+区\]$/, '') ===
      regionB.displayName.replace(/\[[A-Z]+区\]$/, ''),
    '同名作物区域共用基名',
  )
  const configVersionCountAfterRegions = await FarmConfigVersion.count({
    where: { farmId: farmA.id },
  })
  check(configVersionCountAfterRegions === 1, '区域维护后仍仅一份配置')

  section('模拟前置审批与就绪校验')
  const readinessInitial = await ok(
    'GET',
    `/farms/${farmA.id}/simulation-readiness`,
    ownerToken,
    undefined,
    '初始就绪状态',
  )
  check(readinessInitial.ready === false, '初始不可开始模拟')
  check(readinessInitial.approvalState === 'none', '初始无模拟审批')
  check(readinessInitial.canSubmitApproval === true, '允许提交模拟审批')
  check(readinessInitial.detectors.external === null, '初始无外部侦测器')
  check(
    readinessInitial.detectors.missingRegionDetectorRegions.includes(regionC.displayName),
    '设施区域缺少区域侦测器被识别',
  )
  const approvalSubmit = await ok(
    'POST',
    `/farms/${farmA.id}/simulation-approval`,
    ownerToken,
    undefined,
    '提交模拟前置审批',
  )
  check(approvalSubmit.status === 'pending' && approvalSubmit.submitted === true, '审批提交为待审')
  await fail(
    'POST',
    `/farms/${farmA.id}/simulation-approval`,
    ownerToken,
    undefined,
    409,
    40901,
    '重复提交模拟审批',
  )
  const pendingApprovals = await ok(
    'GET',
    `/approvals?requestType=simulation_approval&status=pending&farmId=${farmA.id}`,
    adminToken,
    undefined,
    '管理员查询模拟审批',
  )
  const pendingApproval = pendingApprovals.list.find(
    (item) => Number(item.targetId) === Number(farmA.id),
  )
  check(Boolean(pendingApproval), '管理员待办包含模拟审批')
  check(
    Array.isArray(pendingApproval.regions) && pendingApproval.regions.length === 3,
    '模拟审批包含区域与种植方式摘要',
  )
  await ok(
    'POST',
    `/approvals/${pendingApproval.id}/review`,
    adminToken,
    { decision: 'approve', comment: '2.1 模拟前置审批通过' },
    '管理员通过模拟审批',
  )
  const agreed = await ok(
    'GET',
    `/farms/${farmA.id}/simulation-readiness`,
    ownerToken,
    undefined,
    '审批后就绪状态',
  )
  check(agreed.approvalState === 'approved', '模拟审批已生效')

  section('模拟侦测器：自动编码/名称、数量限制与露天规则')
  const configDetail = await ok(
    'GET',
    `/farm-config-versions/${farmARow.activeConfigVersionId}`,
    ownerToken,
    undefined,
    '读取唯一配置',
  )
  const configRegionA = configDetail.regions.find(
    (item) => Number(item.sourceRegionId) === Number(regionA.id),
  )
  const configRegionC = configDetail.regions.find(
    (item) => Number(item.sourceRegionId) === Number(regionC.id),
  )
  check(Boolean(configRegionA && configRegionC), '配置快照包含区域')
  const externalDetector = await ok(
    'POST',
    `/farm-config-versions/${farmARow.activeConfigVersionId}/detectors`,
    ownerToken,
    { scope: 'external' },
    '新增外部气候侦测器',
  )
  check(externalDetector.detectorScope === 'external', '外部侦测器范围正确')
  check(externalDetector.detectorCode.startsWith('DET-E'), '外部侦测器自动生成编码', {
    code: externalDetector.detectorCode,
  })
  check(Boolean(externalDetector.name), '外部侦测器自动生成名称')
  check(externalDetector.metricLabel === '全部监测指标', '外部侦测器自动包含全部指标')
  await fail(
    'POST',
    `/farm-config-versions/${farmARow.activeConfigVersionId}/detectors`,
    ownerToken,
    { scope: 'external' },
    409,
    40901,
    '重复外部气候侦测器',
  )
  const regionDetectorC = await ok(
    'POST',
    `/farm-config-versions/${farmARow.activeConfigVersionId}/detectors`,
    ownerToken,
    { configRegionId: Number(configRegionC.id) },
    '新增设施区域侦测器',
  )
  check(regionDetectorC.detectorScope === 'region', '区域侦测器范围正确')
  check(regionDetectorC.detectorCode.startsWith('DET-R'), '区域侦测器自动生成编码')
  check(
    Number(regionDetectorC.configRegionId) === Number(configRegionC.id),
    '区域侦测器绑定目标区域',
  )
  await fail(
    'POST',
    `/farm-config-versions/${farmARow.activeConfigVersionId}/detectors`,
    ownerToken,
    { configRegionId: Number(configRegionC.id) },
    409,
    40901,
    '区域重复侦测器',
  )
  await fail(
    'POST',
    `/farm-config-versions/${farmARow.activeConfigVersionId}/detectors`,
    ownerToken,
    { configRegionId: Number(configRegionA.id) },
    400,
    40001,
    '露天区域新增区域侦测器',
  )
  const detectorsAfter = await ok(
    'GET',
    `/farm-config-versions/${farmARow.activeConfigVersionId}`,
    ownerToken,
    undefined,
    '读取配置侦测器',
  )
  check(detectorsAfter.externalDetector.id === externalDetector.id, '外部侦测器唯一')
  check(Number(detectorsAfter.regions.find((item) => Number(item.id) === Number(configRegionC.id)).detectors.length) === 1, '区域C仅一个侦测器')
  check(
    (await FarmConfigVersion.count({ where: { farmId: farmA.id } })) === 1,
    '侦测器维护后仍仅一份配置',
  )

  section('区域变化使模拟审批失效，重新提交并审批')
  await ok(
    'PUT',
    `/farm-regions/${regionB.id}`,
    ownerToken,
    { area: 8.5 },
    '调整区域面积',
  )
  const stale = await ok(
    'GET',
    `/farms/${farmA.id}/simulation-readiness`,
    ownerToken,
    undefined,
    '区域变化后就绪状态',
  )
  check(stale.approvalState === 'stale', '区域变化后审批失效')
  await fail(
    'POST',
    `/farms/${farmA.id}/simulation-runs`,
    ownerToken,
    { durationDays: 7, randomSeed: 1 },
    409,
    40901,
    '审批失效时禁止开始模拟',
  )
  await ok(
    'POST',
    `/farms/${farmA.id}/simulation-approval`,
    ownerToken,
    undefined,
    '重新提交模拟审批',
  )
  const pendingAfterStale = await ok(
    'GET',
    `/approvals?requestType=simulation_approval&status=pending&farmId=${farmA.id}`,
    adminToken,
    undefined,
    '查询重新提交的模拟审批',
  )
  check(pendingAfterStale.list.length === 1, '重新提交后仅有1条待审模拟审批')
  await ok(
    'POST',
    `/approvals/${pendingAfterStale.list[0].id}/review`,
    adminToken,
    { decision: 'approve', comment: '2.1 重新审批通过' },
    '重新通过模拟审批',
  )
  const readyBeforeBatches = await ok(
    'GET',
    `/farms/${farmA.id}/simulation-readiness`,
    ownerToken,
    undefined,
    '审批后无批次就绪状态',
  )
  check(readyBeforeBatches.approvalState === 'approved', '重新审批已生效')
  check(readyBeforeBatches.ready === false, '无批次时不可开始')
  check(
    readyBeforeBatches.reasons.some((reason) => reason.includes('批次')),
    '无批次原因可见',
  )

  section('种植批次、开始模拟与时间推进')
  const batchA = await ok(
    'POST',
    '/planting-batches',
    ownerToken,
    {
      regionId: Number(regionA.id),
      plantingDate,
      ownerUserId: Number(owner.id),
      batchNo: `V21-${suffix}-A`.slice(0, 64),
      batchName: `2.1测试批次A-${suffix}`.slice(0, 150),
    },
    '创建长周期批次A',
  )
  const batchC = await ok(
    'POST',
    '/planting-batches',
    ownerToken,
    {
      regionId: Number(regionC.id),
      plantingDate,
      ownerUserId: Number(owner.id),
      batchNo: `V21-${suffix}-C`.slice(0, 64),
      batchName: `2.1测试批次C-${suffix}`.slice(0, 150),
    },
    '创建短周期批次C',
  )
  check(batchA.growthStatus === 'planned', '新批次初始计划中')
  check(Number(batchA.growthCycleDays) === Number(cropLong.growthCycleDays), '批次固化作物标准生长周期')
  const ready = await ok(
    'GET',
    `/farms/${farmA.id}/simulation-readiness`,
    ownerToken,
    undefined,
    '批次创建后完整就绪状态',
  )
  check(ready.ready === true, '配置、审批、侦测器、批次齐全后就绪', {
    reasons: ready.reasons,
  })
  const started = await ok(
    'POST',
    `/farms/${farmA.id}/simulation-runs`,
    ownerToken,
    { durationDays: shortCycleDays, randomSeed: 42 },
    `开始 ${shortCycleDays} 天模拟（等于短周期作物生长周期）`,
  )
  const runId = Number(started.id)
  check(started.mode === 'auto' && started.status === 'running', '开始模拟为自动运行')
  const completed = await waitForRunStatus(
    runId,
    ownerToken,
    (run) => run.status === 'completed',
    20000,
  )
  check(completed.progressDays === shortCycleDays, `推进到 ${shortCycleDays} 天`)
  const runtimeBatches = await SimulationRunBatch.findAll({
    where: { runId },
    order: [
      ['batchId', 'ASC'],
    ],
  })
  const runtimeA = runtimeBatches.find((row) => Number(row.batchId) === Number(batchA.id))
  const runtimeC = runtimeBatches.find((row) => Number(row.batchId) === Number(batchC.id))
  check(runtimeA && runtimeA.growthStatus === 'growing', '长周期批次保持生长中')
  check(
    runtimeC && runtimeC.growthStatus === 'harvestable',
    `推进天数等于作物周期${shortCycleDays}=${shortCycleDays}的批次变为可采收`,
  )
  check(runtimeA.adjustedYield === null, '生长中批次不估算调整产量')
  check(runtimeC.adjustedYield !== null, '可采收批次写入调整产量')
  const batchAAfterRun = await PlantingBatch.findByPk(batchA.id)
  const batchCAfterRun = await PlantingBatch.findByPk(batchC.id)
  check(batchAAfterRun.growthStatus === 'growing', '批次管理同步生长中')
  check(batchCAfterRun.growthStatus === 'harvestable', '批次管理同步可采收')
  const reportDraft = completed.report || (await SimulationReport.findOne({ where: { runId } }))
  check(reportDraft && reportDraft.status === 'draft', '模拟完成生成报告草稿')
  check(
    Number(reportDraft.totalAdjustedYield) === Number(runtimeC.adjustedYield),
    '报告调整总产量仅汇总可采收批次',
  )

  section('自动填报农事记录与环境监测范围')
  const autoFarming = await FarmingRecord.findAll({
    where: { simulationRunId: runId, sourceType: 'simulation' },
  })
  check(autoFarming.length >= 5, '模拟过程中自动填报农事记录', { count: autoFarming.length })
  check(
    autoFarming.every((record) => record.operationDate && record.sourceTemplateId),
    '自动填报记录包含作业日期与来源模板',
  )
  const observationsAll = await ok(
    'GET',
    `/environment-observations?runId=${runId}&page=1&pageSize=500`,
    ownerToken,
    undefined,
    '查询本次运行全部环境观测',
  )
  const observationsExternal = await ok(
    'GET',
    `/environment-observations?runId=${runId}&environmentScope=external&page=1&pageSize=500`,
    ownerToken,
    undefined,
    '查询外部环境观测',
  )
  const observationsFacility = await ok(
    'GET',
    `/environment-observations?runId=${runId}&environmentScope=facility&page=1&pageSize=500`,
    ownerToken,
    undefined,
    '查询设施环境观测',
  )
  check(observationsAll.total > 0, '运行生成了环境观测')
  check(
    observationsExternal.total > 0 &&
      observationsExternal.list.every((row) => row.plantingMethod === 'open_field'),
    'external 范围仅包含露天区域观测',
  )
  check(
    observationsFacility.total > 0 &&
      observationsFacility.list.every((row) => row.plantingMethod !== 'open_field'),
    'facility 范围仅包含非露天区域观测',
  )
  check(
    observationsExternal.total + observationsFacility.total === observationsAll.total,
    '外部与设施范围合计等于全部观测',
  )

  section('报告提交与管理端审批：仅可采收批次变为已采收')
  await ok(
    'PUT',
    `/simulation-reports/${reportDraft.id}`,
    ownerToken,
    { summary: '2.1 报告摘要：可采收批次已成熟。' },
    '保存报告摘要',
  )
  await ok(
    'POST',
    `/simulation-reports/${reportDraft.id}/submit`,
    ownerToken,
    {},
    '提交报告审核',
  )
  await ok(
    'POST',
    `/simulation-reports/${reportDraft.id}/review`,
    adminToken,
    { decision: 'approve', comment: '2.1 报告审核通过' },
    '管理员通过报告',
  )
  const batchAAfterReport = await PlantingBatch.findByPk(batchA.id)
  const batchCAfterReport = await PlantingBatch.findByPk(batchC.id)
  check(batchAAfterReport.growthStatus === 'growing', '生长中批次审批后仍为生长中')
  check(batchCAfterReport.growthStatus === 'harvested', '可采收批次审批后变为已采收')
  check(
    (await HarvestRecord.count({ where: { batchId: batchA.id } })) === 0,
    '生长中批次不自动采收',
  )
  check(
    (await HarvestRecord.count({ where: { batchId: batchC.id } })) === 1,
    '可采收批次自动生成采收记录',
  )
  await fail(
    'DELETE',
    `/farm-config-versions/${farmARow.activeConfigVersionId}`,
    ownerToken,
    undefined,
    409,
    40901,
    '存在批次时禁止删除配置',
  )

  section('暂停、修改生长周期、继续与完成')
  const currentAfterFirst = addDays(
    String((await Farm.findByPk(farmA.id)).simulationCurrentDate).slice(0, 10),
    1,
  )
  const batchD = await ok(
    'POST',
    '/planting-batches',
    ownerToken,
    {
      regionId: Number(regionC.id),
      plantingDate: currentAfterFirst,
      ownerUserId: Number(owner.id),
      batchNo: `V21-${suffix}-D`.slice(0, 64),
      batchName: `2.1测试批次D-${suffix}`.slice(0, 150),
    },
    '创建暂停测试批次D',
  )
  const started2 = await ok(
    'POST',
    `/farms/${farmA.id}/simulation-runs`,
    ownerToken,
    { durationDays: 200, randomSeed: 43 },
    '启动可控长时运行',
  )
  const runId2 = Number(started2.id)
  await waitForRunStatus(
    runId2,
    ownerToken,
    (run) => run.status === 'running' && Number(run.progressDays) >= 1,
    10000,
  )
  const paused = await ok(
    'POST',
    `/simulation-runs/${runId2}/pause`,
    ownerToken,
    undefined,
    '暂停运行',
  )
  check(paused.status === 'paused', '运行进入 paused')
  const nextDetail = await ok(
    'GET',
    `/simulation-runs/${runId2}`,
    ownerToken,
    undefined,
    '查看暂停详情',
  )
  check(nextDetail.status === 'paused', '暂停状态落库')
  check(Number(nextDetail.progressDays) >= 1, '暂停保留进度')
  const durationUpdated = await ok(
    'PATCH',
    `/simulation-runs/${runId2}/duration`,
    ownerToken,
    { durationDays: 7 },
    '修改生长周期',
  )
  check(durationUpdated.durationDays === 7, '生长周期已修改为7天')
  await ok(
    'POST',
    `/simulation-runs/${runId2}/resume`,
    ownerToken,
    undefined,
    '继续运行',
  )
  const completed2 = await waitForRunStatus(
    runId2,
    ownerToken,
    (run) => run.status === 'completed',
    20000,
  )
  check(completed2.progressDays === 7, '继续后按新周期推进到7天')
  const batchDAfterRun = await PlantingBatch.findByPk(batchD.id)
  const batchAAfterRun2 = await PlantingBatch.findByPk(batchA.id)
  check(batchDAfterRun.growthStatus === 'harvestable', '7>6 的新批次变为可采收')
  check(batchAAfterRun2.growthStatus === 'growing', '长周期批次保持生长中')

  section('重置模拟：清理本次产物并恢复批次状态')
  const currentAfterSecond = addDays(
    String((await Farm.findByPk(farmA.id)).simulationCurrentDate).slice(0, 10),
    1,
  )
  const batchE = await ok(
    'POST',
    '/planting-batches',
    ownerToken,
    {
      regionId: Number(regionB.id),
      plantingDate: currentAfterSecond,
      ownerUserId: Number(owner.id),
      batchNo: `V21-${suffix}-E`.slice(0, 64),
      batchName: `2.1测试批次E-${suffix}`.slice(0, 150),
    },
    '创建重置测试批次E',
  )
  const started3 = await ok(
    'POST',
    `/farms/${farmA.id}/simulation-runs`,
    ownerToken,
    { durationDays: 200, randomSeed: 44 },
    '启动重置测试运行',
  )
  const runId3 = Number(started3.id)
  await waitForRunStatus(
    runId3,
    ownerToken,
    (run) => run.status === 'running' && Number(run.progressDays) >= 2,
    10000,
  )
  await ok(
    'POST',
    `/simulation-runs/${runId3}/pause`,
    ownerToken,
    undefined,
    '暂停重置测试运行',
  )
  const observationsBeforeReset = await EnvironmentObservation.count({
    where: { runId: runId3 },
  })
  const autoBeforeReset = await FarmingRecord.count({ where: { simulationRunId: runId3 } })
  check(observationsBeforeReset > 0, '重置前存在环境观测')
  check(autoBeforeReset > 0, '重置前存在自动填报农事')
  const previousCompleted = await SimulationRun.findOne({
    where: { farmId: farmA.id, status: 'completed' },
    order: [
      ['currentDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  const resetResult = await ok(
    'POST',
    `/simulation-runs/${runId3}/reset`,
    ownerToken,
    undefined,
    '重置模拟',
  )
  check(resetResult.reset === true && resetResult.status === 'voided', '重置成功并作废本次运行')
  const runAfterReset = await SimulationRun.findByPk(runId3)
  check(runAfterReset.status === 'voided', '重置后运行 voided')
  check(Number(runAfterReset.progressDays) === 0, '重置后进度归零')
  check(
    (await EnvironmentObservation.count({ where: { runId: runId3 } })) === 0,
    '重置清除本次环境观测',
  )
  check(
    (await SimulationWarning.count({ where: { runId: runId3 } })) === 0,
    '重置清除本次预警',
  )
  check(
    (await FarmingRecord.count({ where: { simulationRunId: runId3 } })) === 0,
    '重置清除本次自动填报农事',
  )
  check(
    (await SimulationRunBatch.count({ where: { runId: runId3 } })) === 0,
    '重置清除本次批次快照',
  )
  const batchAAfterReset = await PlantingBatch.findByPk(batchA.id)
  const batchEAfterReset = await PlantingBatch.findByPk(batchE.id)
  const batchDAfterReset = await PlantingBatch.findByPk(batchD.id)
  check(batchAAfterReset.growthStatus === 'planned', '重置后本次批次A回到计划中')
  check(batchEAfterReset.growthStatus === 'planned', '重置后本次批次E回到计划中')
  check(batchDAfterReset.growthStatus === 'harvestable', '未参与本次运行的批次D保持可采收')
  const farmAfterReset = await Farm.findByPk(farmA.id)
  check(
    String(farmAfterReset.simulationCurrentDate).slice(0, 10) ===
      String(previousCompleted.currentDate).slice(0, 10),
    '重置后农场模拟日期回退到上一已完成运行',
  )

  section('自然灾害预警：D-1 提醒、灾害日锁定与忽略后重新处理')
  const warningBase = addDays(
    String(farmAfterReset.simulationCurrentDate).slice(0, 10),
    1,
  )
  const warningStart = await ok(
    'POST',
    `/farms/${farmA.id}/simulation-runs`,
    ownerToken,
    { mode: 'manual', randomSeed: 56 },
    '启动预警测试手动运行',
  )
  const warningRunId = Number(warningStart.id)
  check(
    warningStart.mode === 'manual' && warningStart.status === 'running',
    '预警测试手动运行已开始',
  )
  check(warningStart.baseDate === warningBase, '预警测试基准日正确')
  const pendingAtEvent = await SimulationWarning.create({
    runId: warningRunId,
    farmId: farmA.id,
    regionId: regionA.id,
    batchId: batchA.id,
    warningType: 'natural_hazard',
    hazardType: 'typhoon',
    eventDate: warningBase,
    warningDate: addDays(warningBase, -5),
    leadDays: 5,
    severity: 'high',
    status: 'pending',
    affectsYield: 1,
  })
  const dMinusOneWarning = await SimulationWarning.create({
    runId: warningRunId,
    farmId: farmA.id,
    regionId: regionA.id,
    batchId: batchA.id,
    warningType: 'natural_hazard',
    hazardType: 'heavy_rain',
    eventDate: addDays(warningBase, 1),
    warningDate: addDays(warningBase, -4),
    leadDays: 5,
    severity: 'medium',
    status: 'unhandled',
    handlingMode: 'manual',
    affectsYield: 1,
  })
  const advancedWarningDay = await ok(
    'POST',
    `/simulation-runs/${warningRunId}/advance`,
    ownerToken,
    { days: 1, expectedCurrentDate: null },
    '推进到自然灾害发生日',
  )
  check(advancedWarningDay.daysProcessed === 1, '手动推进一个模拟日')
  const pendingAfterEventDay = await SimulationWarning.findByPk(pendingAtEvent.id)
  check(
    pendingAfterEventDay.status === 'unhandled' &&
      pendingAfterEventDay.handlingMode === 'auto',
    '到达灾害发生日仍未处理的自然预警转为未处理',
  )
  check(
    String(pendingAfterEventDay.handlingAction || '').includes('自然灾害发生日'),
    '灾害日自动转未处理记录处理说明',
  )
  check(
    (await SimulationWarning.findByPk(dMinusOneWarning.id)).status === 'unhandled',
    'D-1 未处理自然灾害预警在灾害日前一日保持未处理',
  )
  const reminderNotification = await Notification.findOne({
    where: {
      userId: admin.id,
      type: 'warning_reminder',
      targetType: 'farm',
      targetId: farmA.id,
    },
  })
  check(Boolean(reminderNotification), 'D-1 自然灾害预警提醒管理员')
  const futureWarning = await SimulationWarning.create({
    runId: warningRunId,
    farmId: farmA.id,
    regionId: regionA.id,
    batchId: batchA.id,
    warningType: 'natural_hazard',
    hazardType: 'typhoon',
    eventDate: addDays(warningBase, 2),
    warningDate: addDays(warningBase, -3),
    leadDays: 5,
    severity: 'high',
    status: 'unhandled',
    handlingMode: 'manual',
    affectsYield: 1,
  })
  const reopened = await ok(
    'POST',
    `/warnings/${futureWarning.id}/handle`,
    ownerToken,
    { decision: 'handle', action: '再次处理预警' },
    '灾害前重新处理已忽略的自然预警',
  )
  check(reopened.status === 'handled', '忽略后的自然预警可重新处理')
  check(reopened.affectsYield === true, '处理后的自然预警仍按已处理区间影响产量')
  const expiredWarning = await SimulationWarning.create({
    runId: warningRunId,
    farmId: farmA.id,
    regionId: regionA.id,
    batchId: batchA.id,
    warningType: 'natural_hazard',
    hazardType: 'typhoon',
    eventDate: warningBase,
    warningDate: addDays(warningBase, -5),
    leadDays: 5,
    severity: 'high',
    status: 'unhandled',
    handlingMode: 'manual',
    affectsYield: 1,
  })
  await fail(
    'POST',
    `/warnings/${expiredWarning.id}/handle`,
    ownerToken,
    { decision: 'handle', action: '灾害日再次处理' },
    409,
    40901,
    '灾害发生日拒绝重新处理',
  )
  const pendingBeforeFinish = await SimulationWarning.create({
    runId: warningRunId,
    farmId: farmA.id,
    regionId: regionA.id,
    batchId: null,
    warningType: 'environment_threshold',
    metric: 'temperature',
    direction: 'high',
    eventDate: warningBase,
    warningDate: warningBase,
    severity: 'medium',
    status: 'pending',
    affectsYield: 1,
  })
  const finishedWarningRun = await ok(
    'POST',
    `/simulation-runs/${warningRunId}/finish`,
    ownerToken,
    {},
    '结束预警测试运行',
  )
  check(Number(finishedWarningRun.pendingWarningCount) >= 1, '结束运行会处理仍为 pending 的预警')
  const pendingAfterFinish = await SimulationWarning.findByPk(pendingBeforeFinish.id)
  check(
    pendingAfterFinish.status === 'unhandled' && pendingAfterFinish.handlingMode === 'auto',
    '运行结束将 pending 预警转为未处理',
  )
  check(
    String(pendingAfterFinish.handlingAction || '').includes('运行结束'),
    '运行结束转未处理的处理说明含运行结束',
  )
  check(
    finishedWarningRun.report && finishedWarningRun.report.status === 'draft',
    '结束预警测试运行后生成草稿报告',
  )

  section('人工采收与批次释放')
  const manualHarvest = await ok(
    'POST',
    '/harvest-records',
    ownerToken,
    {
      batchId: Number(batchD.id),
      harvestDate: batchD.expectedHarvestDate,
      harvestArea: Number(batchD.area),
      yield: 100,
      harvesterId: Number(owner.id),
      remark: '2.1 人工采收覆盖批次面积测试',
    },
    '登记覆盖批次面积的人工采收',
  )
  check(Number(manualHarvest.batchId) === Number(batchD.id), '人工采收关联批次D')
  const batchDAfterManualHarvest = await PlantingBatch.findByPk(batchD.id)
  check(
    batchDAfterManualHarvest.growthStatus === 'harvested',
    '人工采收累计面积覆盖批次后批次D转为 harvested',
  )
  await ok(
    'DELETE',
    `/harvest-records/${manualHarvest.id}`,
    ownerToken,
    undefined,
    '删除人工采收记录',
  )
  const batchDAfterHarvestDelete = await PlantingBatch.findByPk(batchD.id)
  check(
    batchDAfterHarvestDelete.growthStatus === 'harvestable',
    '人工采收删除后批次D恢复到运行快照的可采收状态',
  )

  section('结果汇总')
  console.log(
    `2.1 测试通过断言 ${passed} 项；农场 ${farmA.id}/${farmB.id}；运行 ${runId}/${runId2}/${runId3}`,
  )
}

main()
  .then(() => {
    console.log('\n2.1 E2E RESULT: PASS')
  })
  .catch((error) => {
    console.error('\n2.1 E2E RESULT: FAIL')
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    try {
      await cleanupTestData()
      console.log('2.1 测试数据清理完成')
    } catch (error) {
      console.error('2.1 清理异常：', error)
      process.exitCode = 1
    }
    try {
      simulationRunService.stopSimulationWorker()
    } catch (_error) {
      // ignore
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

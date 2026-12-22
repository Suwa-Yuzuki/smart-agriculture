'use strict'

/**
 * 模拟报告服务：查询、补充摘要、提交、审核（含自动采收冲突处理）、销毁与提醒。
 *
 * 报告数值在运行结束时冻结；仅 draft/rejected 可补充 summary。
 * 审核通过时在同一事务内生成/更新自动采收并标记批次为 harvested。
 */

const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  User,
  Crop,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  PlantingBatch,
  SimulationRun,
  SimulationRunBatch,
  SimulationWarning,
  SimulationReport,
  EnvironmentObservation,
  ApprovalRequest,
  HarvestRecord,
} = require('../models')
const notificationService = require('./notificationService')
const scopeService = require('./scopeService')
const runService = require('./simulationRunService')
const socket = require('../sockets')
const AppError = require('../utils/AppError')
const logger = require('../utils/logger')
const { parsePagination } = require('../utils/pagination')

const {
  isAdminUser,
  currentUserId,
  actorUsername,
  toDateOnly,
  iso,
  round2,
  numOrNull,
  boolFlag,
  parseSimId,
  parseOptionalSimId,
  parseDateRangeQuery,
  parseBooleanInput,
  serializeRun,
  serializeReportBase,
  serializeWarningEvent,
  emitFarmEvent,
  safeCreateNotification,
  safeNotifyAdmins,
  writeOperationLog,
  userBrief,
} = runService

const REPORT_STATUSES = ['draft', 'pending_review', 'approved', 'rejected', 'voided']
const REVIEW_LABELS = { approve: '通过', reject: '驳回', void: '作废' }
const REVIEW_STATUS = { approve: 'approved', reject: 'rejected', void: 'voided' }
const APPROVAL_STATUS = { approve: 'approved', reject: 'rejected', void: 'voided' }

function canDestroyDraft(report, run, user) {
  if (!isAdminUser(user) || !run || report.status !== 'draft') return false
  const actorId = currentUserId(user)
  return Number(run.createdBy) === Number(actorId) || run.createdPortal === 'admin'
}

/**
 * 报告作废后，本次运行内仍为 harvestable 的批次恢复为 growing，避免农场
 * 因单活动批次约束无法继续下一轮。已经人工采收/审核通过的 harvested 批次保持不变。
 */
async function releaseHarvestableRunBatches(runId, transaction) {
  const runBatches = await SimulationRunBatch.findAll({
    where: { runId, growthStatus: 'harvestable' },
    attributes: ['batchId'],
    transaction,
  })
  const batchIds = [...new Set(runBatches.map((row) => Number(row.batchId)).filter(Boolean))]
  if (!batchIds.length) return 0
  const batches = await PlantingBatch.findAll({
    where: { id: { [Op.in]: batchIds }, growthStatus: 'harvestable' },
    transaction,
    lock: transaction.LOCK.UPDATE,
  })
  for (const batch of batches) {
    await batch.update({ growthStatus: 'growing' }, { transaction })
  }
  return batches.length
}

function parseSnapshot(value) {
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

function createdAtWhere(query) {
  const { startDate, endDate } = parseDateRangeQuery(query)
  if (!startDate && !endDate) return null
  const where = {}
  if (startDate) where[Op.gte] = new Date(`${startDate}T00:00:00+08:00`)
  if (endDate) {
    const endExclusive = new Date(`${endDate}T00:00:00+08:00`)
    endExclusive.setTime(endExclusive.getTime() + 24 * 60 * 60 * 1000)
    where[Op.lt] = endExclusive
  }
  return where
}

function serializeHarvestRecord(row) {
  const plain = typeof row?.get === 'function' ? row.get({ plain: true }) : row
  return {
    id: Number(plain.id),
    batchId: Number(plain.batchId),
    harvestDate: toDateOnly(plain.harvestDate),
    harvestArea: numOrNull(plain.harvestArea),
    yield: numOrNull(plain.yield),
    harvesterId: plain.harvesterId == null ? null : Number(plain.harvesterId),
    source: plain.source,
    simulationRunId: plain.simulationRunId == null ? null : Number(plain.simulationRunId),
    remark: plain.remark == null ? null : plain.remark,
    createdBy: plain.createdBy == null ? null : Number(plain.createdBy),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeReportWarning(warning) {
  const plain = typeof warning?.get === 'function' ? warning.get({ plain: true }) : warning
  return {
    ...serializeWarningEvent(warning),
    thresholdSnapshot: parseSnapshot(plain.thresholdSnapshot),
    reminderCount: Number(plain.reminderCount || 0),
    lastRemindedAt: iso(plain.lastRemindedAt),
    lastRemindedBy: plain.lastRemindedBy == null ? null : Number(plain.lastRemindedBy),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function buildAllowedResolutions(existingRecords, runId) {
  if (!existingRecords.length) return []
  if (existingRecords.length === 1) {
    const sameRun = Number(existingRecords[0].simulationRunId) === Number(runId)
    return sameRun ? ['merge'] : ['merge', 'append']
  }
  return ['append']
}

function serializeConflictBatch(runBatch, batch, existingRecords, run) {
  const allowedResolutions = buildAllowedResolutions(existingRecords, run.id)
  const latest = existingRecords[existingRecords.length - 1] || null
  return {
    batchId: Number(runBatch.batchId),
    batchNo: batch ? batch.batchNo : null,
    batchName: batch ? batch.batchName : null,
    expectedHarvestDate: toDateOnly(runBatch.expectedHarvestDate),
    area: numOrNull(runBatch.area),
    adjustedYield: numOrNull(runBatch.adjustedYield),
    existingRecordIds: existingRecords.map((row) => Number(row.id)),
    records: existingRecords.map(serializeHarvestRecord),
    existingRecord: latest ? serializeHarvestRecord(latest) : null,
    existingSource: latest ? latest.source : null,
    existingYield: latest ? numOrNull(latest.yield) : null,
    source: latest ? latest.source : null,
    yield: latest ? numOrNull(latest.yield) : null,
    allowedResolutions,
  }
}

async function loadUsers(ids) {
  const unique = [...new Set(ids.filter((value) => value != null).map(Number))]
  if (!unique.length) return new Map()
  const users = await User.findAll({
    where: { id: { [Op.in]: unique } },
    attributes: ['id', 'username', 'realName'],
  })
  return new Map(users.map((user) => [Number(user.id), user]))
}

function userName(users, id) {
  if (id == null) return null
  const user = users.get(Number(id))
  return user ? user.realName || user.username : null
}

// ---------------------------------------------------------------------------
// 列表 / 待提交清单 / 详情
// ---------------------------------------------------------------------------

async function listReports(query = {}, user) {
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
    if (!REPORT_STATUSES.includes(query.status)) {
      throw new AppError(40001, '报告状态筛选值不正确', 400)
    }
    where.status = query.status
  }
  const runIdFilter = parseOptionalSimId(query.runId, '运行ID')
  if (runIdFilter) where.runId = runIdFilter
  const submittedByFilter = parseOptionalSimId(query.submittedBy, '提交人ID')
  if (submittedByFilter) where.submittedBy = submittedByFilter
  const reviewedByFilter = parseOptionalSimId(query.reviewedBy, '审核人ID')
  if (reviewedByFilter) where.reviewedBy = reviewedByFilter
  if (query.reportNo !== undefined && query.reportNo !== null && String(query.reportNo).trim() !== '') {
    where.reportNo = { [Op.like]: `%${String(query.reportNo).trim()}%` }
  }
  if (query.submitted !== undefined && query.submitted !== null && query.submitted !== '') {
    where.submittedAt = parseBooleanInput(query.submitted, 'submitted') ? { [Op.ne]: null } : { [Op.is]: null }
  }
  if (query.keyword !== undefined && query.keyword !== null && String(query.keyword).trim() !== '') {
    const keyword = String(query.keyword).trim()
    const like = `%${keyword}%`
    const matchingFarms = await Farm.findAll({
      where: { name: { [Op.like]: like } },
      attributes: ['id'],
    })
    const orConditions = [{ reportNo: { [Op.like]: like } }]
    if (matchingFarms.length > 0) {
      orConditions.push({ farmId: { [Op.in]: matchingFarms.map((row) => Number(row.id)) } })
    }
    where[Op.or] = orConditions
  }
  const createdWhere = createdAtWhere(query)
  if (createdWhere) where.createdAt = createdWhere

  const result = await SimulationReport.findAndCountAll({
    where,
    limit,
    offset,
    order: [['id', 'DESC']],
  })
  const rows = result.rows
  if (!rows.length) return { ...empty, total: result.count }

  const farmIds = [...new Set(rows.map((row) => Number(row.farmId)))]
  const runIds = [...new Set(rows.map((row) => Number(row.runId)))]
  const userIds = [
    ...new Set(
      rows
        .flatMap((row) => [row.submittedBy, row.reviewedBy, row.lastRemindedBy])
        .filter((value) => value != null)
        .map(Number),
    ),
  ]
  const [farms, runs, users] = await Promise.all([
    Farm.findAll({
      where: { id: { [Op.in]: farmIds } },
      attributes: ['id', 'name', 'ownerUserId'],
      include: [{ model: User, as: 'owner', attributes: ['id', 'username', 'realName'] }],
    }),
    SimulationRun.findAll({
      where: { id: { [Op.in]: runIds } },
      attributes: [
        'id',
        'farmId',
        'mode',
        'status',
        'baseDate',
        'currentDate',
        'progressDays',
        'durationDays',
        'randomSeed',
        'algorithmVersion',
        'finishedAt',
        'createdBy',
        'createdPortal',
      ],
    }),
    loadUsers(userIds),
  ])
  const farmById = new Map(farms.map((row) => [Number(row.id), row]))
  const runById = new Map(runs.map((row) => [Number(row.id), row]))

  const list = rows.map((row) => {
    const farm = farmById.get(Number(row.farmId))
    const owner = farm ? farm.owner : null
    const run = runById.get(Number(row.runId))
    return serializeReportBase(row, {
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
      submitterName: userName(users, row.submittedBy),
      reviewerName: userName(users, row.reviewedBy),
      lastReminderName: userName(users, row.lastRemindedBy),
      run: run
        ? {
            id: Number(run.id),
            mode: run.mode,
            status: run.status,
            baseDate: toDateOnly(run.baseDate),
            currentDate: toDateOnly(run.currentDate),
            progressDays: Number(run.progressDays || 0),
            durationDays: run.durationDays == null ? null : Number(run.durationDays),
            randomSeed: Number(run.randomSeed),
            algorithmVersion: run.algorithmVersion,
            finishedAt: iso(run.finishedAt),
            createdBy: run.createdBy == null ? null : Number(run.createdBy),
            createdPortal: run.createdPortal || null,
          }
        : null,
      runFinishedAt: run ? iso(run.finishedAt) : null,
      canDestroy: canDestroyDraft(row, run, user),
      lossRate:
        Number(row.totalExpectedYield) > 0
          ? round2(
              ((Number(row.totalExpectedYield) - Number(row.totalAdjustedYield)) /
                Number(row.totalExpectedYield)) *
                100,
            )
          : null,
    })
  })
  return { list, total: result.count, page, pageSize }
}

async function listUnsubmittedReports(query = {}, user) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const empty = { list: [], total: 0, page, pageSize }
  const where = { status: 'draft' }
  const runWhere = { status: 'completed' }
  const farmIdFilter = parseOptionalSimId(query.farmId, '农场ID')
  if (!scopeService.isAdmin(user)) {
    const scopedFarmIds = (await scopeService.getAccessibleFarmIds(user)).map(Number)
    if (!scopedFarmIds.length) return empty
    if (farmIdFilter && !scopedFarmIds.includes(farmIdFilter)) return empty
    const effectiveFarmIds = farmIdFilter ? [farmIdFilter] : scopedFarmIds
    where.farmId = { [Op.in]: effectiveFarmIds }
    runWhere.farmId = { [Op.in]: effectiveFarmIds }
  } else if (farmIdFilter) {
    where.farmId = farmIdFilter
    runWhere.farmId = farmIdFilter
  }
  const completedRuns = await SimulationRun.findAll({
    where: runWhere,
    attributes: [
      'id',
      'farmId',
      'mode',
      'status',
      'baseDate',
      'currentDate',
      'progressDays',
      'durationDays',
      'randomSeed',
      'algorithmVersion',
      'finishedAt',
      'createdBy',
      'createdPortal',
    ],
  })
  if (!completedRuns.length) return empty
  const runById = new Map(completedRuns.map((run) => [Number(run.id), run]))
  where.runId = { [Op.in]: [...runById.keys()] }

  const result = await SimulationReport.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['createdAt', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  const rows = result.rows
  if (!rows.length) return { ...empty, total: result.count }
  const farmIds = [...new Set(rows.map((row) => Number(row.farmId)))]
  const [farms, users] = await Promise.all([
    Farm.findAll({
      where: { id: { [Op.in]: farmIds } },
      attributes: ['id', 'name', 'ownerUserId'],
      include: [{ model: User, as: 'owner', attributes: ['id', 'username', 'realName'] }],
    }),
    loadUsers([
      ...rows.flatMap((row) => [row.lastRemindedBy, row.submittedBy]),
      // 农场负责人名称通过 farm.owner 获取
    ]),
  ])
  const farmById = new Map(farms.map((row) => [Number(row.id), row]))
  const now = Date.now()
  const list = rows.map((row) => {
    const farm = farmById.get(Number(row.farmId))
    const owner = farm ? farm.owner : null
    const run = runById.get(Number(row.runId))
    const finishedAt = run && run.finishedAt ? new Date(run.finishedAt) : null
    return serializeReportBase(row, {
      farmName: farm ? farm.name : null,
      ownerUserId: farm ? Number(farm.ownerUserId) : null,
      ownerName: owner ? owner.realName || owner.username : null,
      submitterName: userName(users, row.submittedBy),
      lastReminderName: userName(users, row.lastRemindedBy),
      run: run
        ? {
            id: Number(run.id),
            mode: run.mode,
            status: run.status,
            baseDate: toDateOnly(run.baseDate),
            currentDate: toDateOnly(run.currentDate),
            progressDays: Number(run.progressDays || 0),
            durationDays: run.durationDays == null ? null : Number(run.durationDays),
            randomSeed: Number(run.randomSeed),
            algorithmVersion: run.algorithmVersion,
            finishedAt: iso(run.finishedAt),
            createdBy: run.createdBy == null ? null : Number(run.createdBy),
            createdPortal: run.createdPortal || null,
          }
        : null,
      waitingDays: finishedAt ? Math.max(0, round2((now - finishedAt.getTime()) / 86400000)) : null,
      totalExpectedYield: numOrNull(row.totalExpectedYield) ?? 0,
      totalAdjustedYield: numOrNull(row.totalAdjustedYield) ?? 0,
      canDestroy: canDestroyDraft(row, run, user),
    })
  })
  return { list, total: result.count, page, pageSize }
}

async function getReportDetail(reportIdInput, user) {
  const reportId = parseSimId(reportIdInput, '模拟报告ID')
  const report = await SimulationReport.findByPk(reportId)
  if (!report) throw new AppError(40401, '模拟报告不存在', 404)
  const farm = await Farm.findByPk(report.farmId)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该模拟报告')

  const [run, runBatches, warnings, approvals, observationRows, harvestRows] =
    await Promise.all([
      SimulationRun.findByPk(report.runId),
      SimulationRunBatch.findAll({
        where: { runId: report.runId },
        order: [
          ['batchId', 'ASC'],
          ['id', 'ASC'],
        ],
      }),
      SimulationWarning.findAll({
        where: { runId: report.runId },
        order: [
          ['warningDate', 'ASC'],
          ['id', 'ASC'],
        ],
      }),
      ApprovalRequest.findAll({
        where: {
          requestType: 'report_review',
          targetType: 'simulation_report',
          targetId: report.id,
        },
        order: [
          ['submittedAt', 'ASC'],
          ['id', 'ASC'],
        ],
      }),
      sequelize.query(
        `SELECT metric_key AS metricKey, MAX(unit) AS unit, COUNT(*) AS total,
                MIN(value) AS min_val, MAX(value) AS max_val, AVG(value) AS avg_val
           FROM environment_observations
          WHERE run_id = :runId
          GROUP BY metric_key
          ORDER BY metric_key`,
        { replacements: { runId: Number(report.runId) }, type: QueryTypes.SELECT },
      ),
      (async () => {
        const batchIds = (
          await SimulationRunBatch.findAll({
            where: { runId: report.runId },
            attributes: ['batchId'],
          })
        ).map((row) => Number(row.batchId))
        if (!batchIds.length) return []
        return HarvestRecord.findAll({
          where: { batchId: { [Op.in]: batchIds } },
          order: [
            ['batchId', 'ASC'],
            ['id', 'ASC'],
          ],
        })
      })(),
    ])
  if (!run) throw new AppError(40401, '模拟运行不存在', 404)

  const [runConfigVersion, batches, regions, crops, users, latestObservations] = await Promise.all([
    FarmConfigVersion.findByPk(run.configVersionId, {
      attributes: ['id', 'versionNo', 'status', 'climateLocationId'],
    }),
    runBatches.length
      ? PlantingBatch.findAll({
          where: { id: { [Op.in]: runBatches.map((row) => Number(row.batchId)) } },
        })
      : [],
    FarmRegion.findAll({ where: { farmId: farm.id } }),
    Crop.findAll({ attributes: ['id', 'name', 'variety'] }),
    (async () => {
      const ids = [
        report.submittedBy,
        report.reviewedBy,
        report.lastRemindedBy,
        farm.ownerUserId,
        run.createdBy,
        ...approvals.flatMap((row) => [row.submittedBy, row.reviewedBy]),
      ].filter((value) => value != null)
      return loadUsers(ids)
    })(),
    EnvironmentObservation.findAll({
      where: { runId: report.runId },
      attributes: ['regionId', 'simDate', 'metricKey', 'value', 'unit'],
      order: [
        ['simDate', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: 20,
    }),
  ])
  const batchById = new Map(batches.map((row) => [Number(row.id), row]))
  const regionById = new Map(regions.map((row) => [Number(row.id), row]))
  const cropById = new Map(crops.map((row) => [Number(row.id), row]))
  const harvestByBatch = new Map()
  for (const row of harvestRows) {
    const key = Number(row.batchId)
    if (!harvestByBatch.has(key)) harvestByBatch.set(key, [])
    harvestByBatch.get(key).push(row)
  }

  const warningSummary = {
    total: warnings.length,
    pending: 0,
    handled: 0,
    unhandled: 0,
    unhandledYieldCount: 0,
  }
  for (const warning of warnings) {
    if (warningSummary[warning.status] !== undefined) warningSummary[warning.status] += 1
    if (warning.status === 'unhandled' && boolFlag(warning.affectsYield)) {
      warningSummary.unhandledYieldCount += 1
    }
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
  const observationsSummary = { total: observationTotal, metrics: observationMetrics }

  const serializeBatch = (runBatch) => {
    const batch = batchById.get(Number(runBatch.batchId))
    const region = batch ? regionById.get(Number(batch.regionId)) : null
    const crop = batch ? cropById.get(Number(batch.cropId)) : null
    const existing = harvestByBatch.get(Number(runBatch.batchId)) || []
    return {
      id: Number(runBatch.id),
      runId: Number(runBatch.runId),
      batchId: Number(runBatch.batchId),
      batchNo: batch ? batch.batchNo : null,
      batchName: batch ? batch.batchName : null,
      cropId: batch ? Number(batch.cropId) : null,
      cropName: crop ? crop.name : null,
      cropVariety: crop ? crop.variety : null,
      regionId: batch ? Number(batch.regionId) : null,
      regionName: region ? region.displayName : null,
      plantingDate: batch ? toDateOnly(batch.plantingDate) : null,
      expectedHarvestDate: toDateOnly(runBatch.expectedHarvestDate),
      growthStatus: runBatch.growthStatus,
      riskStatus: runBatch.riskStatus,
      area: numOrNull(runBatch.area),
      expectedYield: numOrNull(runBatch.expectedYield),
      adjustedYield: numOrNull(runBatch.adjustedYield),
      lossRate: numOrNull(runBatch.lossRate),
      unhandledWarningCount: Number(runBatch.unhandledWarningCount || 0),
      allowedResolutions: buildAllowedResolutions(existing, run.id),
      harvestRecords: existing.map(serializeHarvestRecord),
    }
  }

  const batchList = runBatches.map(serializeBatch)
  const harvestConflicts =
    report.status === 'pending_review'
      ? runBatches
          .filter((runBatch) => (harvestByBatch.get(Number(runBatch.batchId)) || []).length > 0)
          .map((runBatch) =>
            serializeConflictBatch(
              runBatch,
              batchById.get(Number(runBatch.batchId)),
              harvestByBatch.get(Number(runBatch.batchId)) || [],
              run,
            ),
          )
      : []

  const approvalList = approvals.map((row) => ({
    id: Number(row.id),
    requestType: row.requestType,
    targetType: row.targetType,
    targetId: Number(row.targetId),
    farmId: row.farmId == null ? null : Number(row.farmId),
    status: row.status,
    submittedBy: Number(row.submittedBy),
    submittedByName: userName(users, row.submittedBy),
    submittedAt: iso(row.submittedAt),
    reviewedBy: row.reviewedBy == null ? null : Number(row.reviewedBy),
    reviewedByName: userName(users, row.reviewedBy),
    reviewedAt: iso(row.reviewedAt),
    comment: row.comment == null ? null : row.comment,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }))
  const pendingApproval = [...approvalList].reverse().find((item) => item.status === 'pending')
  const currentApproval = pendingApproval || approvalList[approvalList.length - 1] || null

  const totalExpectedYield = numOrNull(report.totalExpectedYield) ?? 0
  const totalAdjustedYield = numOrNull(report.totalAdjustedYield) ?? 0
  const lossRate =
    totalExpectedYield > 0
      ? round2(((totalExpectedYield - totalAdjustedYield) / totalExpectedYield) * 100)
      : null

  return {
    ...serializeReportBase(report),
    farmName: farm.name,
    ownerUserId: Number(farm.ownerUserId),
    ownerName: userName(users, farm.ownerUserId),
    farm: {
      id: Number(farm.id),
      name: farm.name,
      ownerUserId: Number(farm.ownerUserId),
      ownerName: userName(users, farm.ownerUserId),
      climateLocationId: farm.climateLocationId == null ? null : Number(farm.climateLocationId),
      totalArea: numOrNull(farm.totalArea),
      status: farm.status,
      approvalStatus: farm.approvalStatus,
    },
    owner: userBrief(users.get(Number(farm.ownerUserId))),
    submitter: userBrief(users.get(Number(report.submittedBy))),
    submitterName: userName(users, report.submittedBy),
    reviewer: userBrief(users.get(Number(report.reviewedBy))),
    reviewerName: userName(users, report.reviewedBy),
    lastReminder: userBrief(users.get(Number(report.lastRemindedBy))),
    lastReminderName: userName(users, report.lastRemindedBy),
    run: {
      ...serializeRun(run),
      climateSnapshot: parseSnapshot(run.climateSnapshot),
      finishedAt: iso(run.finishedAt),
      creatorName: userName(users, run.createdBy),
      creator: userBrief(users.get(Number(run.createdBy))),
    },
    canDestroy: canDestroyDraft(report, run, user),
    configVersion: runConfigVersion
      ? {
          id: Number(runConfigVersion.id),
          versionNo: Number(runConfigVersion.versionNo),
          status: runConfigVersion.status,
          climateLocationId:
            runConfigVersion.climateLocationId == null
              ? null
              : Number(runConfigVersion.climateLocationId),
        }
      : null,
    batches: batchList,
    warnings: warnings.map(serializeReportWarning),
    warningSummary,
    observationsSummary,
    observations: latestObservations.map((row) => ({
      simDate: toDateOnly(row.simDate),
      date: toDateOnly(row.simDate),
      regionId: Number(row.regionId),
      regionName: regionById.get(Number(row.regionId))
        ? regionById.get(Number(row.regionId)).displayName
        : null,
      metricKey: row.metricKey,
      metric: row.metricKey,
      value: numOrNull(row.value),
      unit: row.unit,
    })),
    observationCount: observationsSummary.total,
    approvals: approvalList,
    approvalHistory: approvalList,
    currentApproval,
    harvestRecords: harvestRows.map(serializeHarvestRecord),
    harvestConflicts,
    totals: {
      totalExpectedYield,
      totalAdjustedYield,
      lossRate,
      batchCount: batchList.length,
    },
  }
}

// ---------------------------------------------------------------------------
// 补充摘要
// ---------------------------------------------------------------------------

async function updateReportSummary(reportIdInput, payload, user, options = {}) {
  const reportId = parseSimId(reportIdInput, '模拟报告ID')
  const { ip = null } = options
  const body = payload || {}
  const keys = Object.keys(body)
  if (!Object.prototype.hasOwnProperty.call(body, 'summary')) {
    throw new AppError(40001, '请提供需要补充的报告摘要 summary', 400)
  }
  const unexpected = keys.filter((key) => key !== 'summary')
  if (unexpected.length > 0) {
    throw new AppError(40001, '只允许补充报告摘要，不能修改模拟结果数值', 400)
  }
  let summary = body.summary
  if (summary === undefined) {
    throw new AppError(40001, '请提供需要补充的报告摘要 summary', 400)
  }
  if (summary === null) {
    summary = null
  } else if (typeof summary !== 'string') {
    throw new AppError(40001, '报告摘要必须为字符串', 400)
  } else {
    summary = summary.trim() === '' ? null : summary.trim()
    if (summary && summary.length > 10000) {
      throw new AppError(40001, '报告摘要不能超过 10000 个字符', 400)
    }
  }

  const outcome = await sequelize.transaction(async (transaction) => {
    const report = await SimulationReport.findByPk(reportId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!report) throw new AppError(40401, '模拟报告不存在', 404)
    const farm = await Farm.findByPk(report.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权修改该模拟报告')
    if (!['draft', 'rejected'].includes(report.status)) {
      throw new AppError(40901, '仅草稿或已驳回的报告可以补充摘要', 409, {
        status: report.status,
      })
    }
    const run = await SimulationRun.findByPk(report.runId, { transaction })
    if (!run || run.status !== 'completed') {
      throw new AppError(40901, '关联运行未完成，不能补充报告摘要', 409, {
        runStatus: run ? run.status : null,
      })
    }
    await report.update({ summary }, { transaction })
    return { report, farm }
  })

  writeOperationLog({
    user,
    ip,
    module: '模拟报告',
    action: '补充报告摘要',
    targetType: 'simulation_report',
    targetId: outcome.report.id,
    detail: `补充报告 ${outcome.report.reportNo}（农场「${outcome.farm.name}」）摘要`,
  })
  return serializeReportBase(outcome.report)
}

// ---------------------------------------------------------------------------
// 提交审核
// ---------------------------------------------------------------------------

async function submitReport(reportIdInput, user, options = {}) {
  const reportId = parseSimId(reportIdInput, '模拟报告ID')
  const { ip = null } = options
  const outcome = await sequelize.transaction(async (transaction) => {
    const report = await SimulationReport.findByPk(reportId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!report) throw new AppError(40401, '模拟报告不存在', 404)
    const farm = await Farm.findByPk(report.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    const run = await SimulationRun.findByPk(report.runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const actorId = currentUserId(user)
    const isOwner = Number(farm.ownerUserId) === Number(actorId)
    const isInitiator = Number(run.createdBy) === Number(actorId)
    if (!isOwner && !isInitiator && !isAdminUser(user)) {
      throw new AppError(40301, '仅农场负责人、运行发起人或管理员可提交报告', 403)
    }
    if (!['draft', 'rejected'].includes(report.status)) {
      throw new AppError(40901, '报告当前状态不可提交审核', 409, { status: report.status })
    }
    if (run.status !== 'completed') {
      throw new AppError(40901, '关联运行未完成或已作废，不能提交报告', 409, {
        runStatus: run.status,
      })
    }
    const existingPending = await ApprovalRequest.findOne({
      where: {
        requestType: 'report_review',
        targetType: 'simulation_report',
        targetId: report.id,
        status: 'pending',
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (existingPending) {
      throw new AppError(40901, '该报告已有待审核的审批记录，请勿重复提交', 409, {
        approvalId: Number(existingPending.id),
      })
    }
    const now = new Date()
    await report.update(
      {
        status: 'pending_review',
        submittedBy: actorId,
        submittedAt: now,
        reviewedBy: null,
        reviewedAt: null,
        reviewComment: null,
      },
      { transaction },
    )
    const approval = await ApprovalRequest.create(
      {
        requestType: 'report_review',
        targetType: 'simulation_report',
        targetId: report.id,
        farmId: report.farmId,
        submittedBy: actorId,
        submittedAt: now,
        status: 'pending',
        reviewedBy: null,
        reviewedAt: null,
        comment: null,
      },
      { transaction },
    )
    return { report, approval, farm, run, actorId, now }
  })

  const { report, approval, farm, run } = outcome
  await safeNotifyAdmins({
    type: 'approval_pending',
    title: '模拟报告待审核',
    content: `农场「${farm.name}」的报告 ${report.reportNo} 已提交审核，请管理员及时处理。`,
    targetType: 'simulation_report',
    targetId: Number(report.id),
  })
  try {
    socket.emitToAdmins('report:submitted', {
      reportId: Number(report.id),
      runId: Number(report.runId),
      farmId: Number(report.farmId),
      reportNo: report.reportNo,
      submittedBy: outcome.actorId,
      submittedAt: iso(outcome.now),
      approvalId: Number(approval.id),
    })
    socket.emitToAdmins('approval:update', {
      approvalId: Number(approval.id),
      requestType: 'report_review',
      targetType: 'simulation_report',
      targetId: Number(report.id),
      reportId: Number(report.id),
      farmId: Number(report.farmId),
      status: 'pending',
      action: 'created',
      submittedBy: outcome.actorId,
      submittedAt: iso(outcome.now),
    })
    if (outcome.actorId != null) {
      socket.emitToUser(outcome.actorId, 'approval:update', {
        approvalId: Number(approval.id),
        requestType: 'report_review',
        targetType: 'simulation_report',
        targetId: Number(report.id),
        reportId: Number(report.id),
        farmId: Number(report.farmId),
        status: 'pending',
        action: 'created',
        submittedBy: outcome.actorId,
        submittedAt: iso(outcome.now),
      })
    }
  } catch (error) {
    logger.error(`报告提交事件推送失败：${error.message}`)
  }
  writeOperationLog({
    user,
    ip,
    module: '模拟报告',
    action: '提交报告审核',
    targetType: 'simulation_report',
    targetId: report.id,
    detail: `提交报告 ${report.reportNo}（农场「${farm.name}」，运行 #${run.id}）审核，审批请求 #${approval.id}`,
  })
  return {
    ...serializeReportBase(report),
    approvalId: Number(approval.id),
    approvalStatus: approval.status,
    runStatus: run.status,
  }
}

// ---------------------------------------------------------------------------
// 审核（含通过时自动采收）
// ---------------------------------------------------------------------------

function normalizeReviewPayload(body) {
  const payload = body || {}
  const rawDecision = payload.decision ?? payload.action ?? payload.reviewAction
  let decision = null
  if (['approve', 'approved', 'pass', 'passed'].includes(rawDecision)) decision = 'approve'
  else if (['reject', 'rejected'].includes(rawDecision)) decision = 'reject'
  else if (['void', 'voided', 'invalidate'].includes(rawDecision)) decision = 'void'
  else {
    throw new AppError(40001, '审核决定必须为 approve、reject 或 void', 400)
  }
  const rawComment = payload.comment ?? payload.reason ?? payload.reviewComment ?? payload.remark
  const comment =
    rawComment === undefined || rawComment === null || String(rawComment).trim() === ''
      ? null
      : String(rawComment).trim()
  if ((decision === 'reject' || decision === 'void') && !comment) {
    throw new AppError(
      40001,
      decision === 'reject' ? '驳回报告必须填写原因 comment' : '作废报告必须填写原因 comment',
      400,
    )
  }
  if (comment && comment.length > 1000) {
    throw new AppError(40001, '审核意见不能超过 1000 个字符', 400)
  }
  const conflictSource =
    payload.harvestConflicts ??
    payload.conflicts ??
    payload.harvestResolutions ??
    payload.resolutions ??
    payload.conflictResolutions
  const resolutions = new Map()
  if (conflictSource !== undefined && conflictSource !== null) {
    if (!Array.isArray(conflictSource)) {
      throw new AppError(40001, 'harvestConflicts 必须为数组', 400)
    }
    for (const item of conflictSource) {
      if (!item || typeof item !== 'object') {
        throw new AppError(40001, '冲突处理项格式不正确', 400)
      }
      const batchId = parseSimId(item.batchId, '冲突批次ID')
      const resolution = item.resolution ?? item.strategy ?? item.conflictResolution
      if (resolution !== 'merge' && resolution !== 'append') {
        throw new AppError(40001, `批次 ${batchId} 的冲突处理策略必须为 merge 或 append`, 400)
      }
      if (resolutions.has(batchId)) {
        throw new AppError(40001, `批次 ${batchId} 重复给出冲突处理策略`, 400)
      }
      resolutions.set(batchId, resolution)
    }
  }
  return { decision, comment, resolutions }
}

async function performReview(reportId, payload, user, options = {}) {
  if (!isAdminUser(user)) {
    throw new AppError(40301, '仅管理员可审核模拟报告', 403)
  }
  const { ip = null, approvalId = null } = options
  const { decision, comment, resolutions } = normalizeReviewPayload(payload)

  const outcome = await sequelize.transaction(async (transaction) => {
    const report = await SimulationReport.findByPk(reportId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!report) throw new AppError(40401, '模拟报告不存在', 404)
    const farm = await Farm.findByPk(report.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    const run = await SimulationRun.findByPk(report.runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)

    let approval = null
    if (approvalId) {
      approval = await ApprovalRequest.findByPk(approvalId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!approval) throw new AppError(40401, '审批请求不存在', 404)
      if (
        approval.requestType !== 'report_review' ||
        approval.targetType !== 'simulation_report' ||
        Number(approval.targetId) !== Number(report.id)
      ) {
        throw new AppError(40901, '审批请求与模拟报告不匹配', 409, {
          approvalId: Number(approval.id),
          reportId: Number(report.id),
        })
      }
    } else {
      const pendingApprovals = await ApprovalRequest.findAll({
        where: {
          requestType: 'report_review',
          targetType: 'simulation_report',
          targetId: report.id,
          status: 'pending',
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
        order: [['id', 'DESC']],
      })
      approval = pendingApprovals[0] || null
      if (!approval) {
        throw new AppError(40901, '报告缺少待审核的审批记录，无法审核', 409, {
          reportId: Number(report.id),
        })
      }
    }
    if (approval.status !== 'pending') {
      throw new AppError(40901, '审批请求已处理，不能重复审核', 409, {
        approvalId: Number(approval.id),
        status: approval.status,
      })
    }
    if (report.status !== 'pending_review') {
      throw new AppError(40901, '报告当前状态不允许审核', 409, { status: report.status })
    }
    if (run.status !== 'completed') {
      throw new AppError(40901, '运行当前状态不允许审核报告', 409, { runStatus: run.status })
    }

    const actorId = currentUserId(user)
    const now = new Date()
    const reviewStatus = REVIEW_STATUS[decision]
    const approvalStatus = APPROVAL_STATUS[decision]
    let autoHarvestCount = 0
    let mergedCount = 0
    let appendedCount = 0
    const harvests = []

    if (decision === 'approve') {
      const runBatches = await SimulationRunBatch.findAll({
        where: { runId: run.id },
        transaction,
        lock: transaction.LOCK.UPDATE,
        order: [
          ['batchId', 'ASC'],
          ['id', 'ASC'],
        ],
      })
      if (!runBatches.length) {
        throw new AppError(40901, '报告缺少批次结果，无法通过', 409)
      }
      const harvestableRunBatches = runBatches.filter(
        (runBatch) => runBatch.growthStatus === 'harvestable',
      )
      const batchIds = runBatches.map((row) => Number(row.batchId))
      const batches = await PlantingBatch.findAll({
        where: { id: { [Op.in]: batchIds } },
        transaction,
        lock: transaction.LOCK.UPDATE,
        order: [['id', 'ASC']],
      })
      const batchById = new Map(batches.map((row) => [Number(row.id), row]))
      if (batches.length !== batchIds.length) {
        throw new AppError(40901, '报告批次数据不完整，无法通过', 409)
      }
      const existingHarvests = await HarvestRecord.findAll({
        where: { batchId: { [Op.in]: batchIds } },
        transaction,
        lock: transaction.LOCK.UPDATE,
        order: [
          ['batchId', 'ASC'],
          ['id', 'ASC'],
        ],
      })
      const harvestByBatch = new Map()
      for (const row of existingHarvests) {
        const key = Number(row.batchId)
        if (!harvestByBatch.has(key)) harvestByBatch.set(key, [])
        harvestByBatch.get(key).push(row)
      }

      const conflicts = []
      for (const runBatch of harvestableRunBatches) {
        const existing = harvestByBatch.get(Number(runBatch.batchId)) || []
        if (!existing.length) continue
        const batch = batchById.get(Number(runBatch.batchId))
        const conflict = serializeConflictBatch(runBatch, batch, existing, run)
        const requested = resolutions.get(Number(runBatch.batchId)) || null
        if (!requested) {
          conflicts.push(conflict)
        } else if (!conflict.allowedResolutions.includes(requested)) {
          conflicts.push({
            ...conflict,
            requestedResolution: requested,
            message:
              requested === 'merge' && conflict.allowedResolutions.indexOf('merge') < 0
                ? '该批次存在多条现有采收记录，不能合并，只能追加（append）'
                : `该批次不允许使用 ${requested} 策略`,
          })
        }
      }
      if (conflicts.length > 0) {
        throw new AppError(
          40901,
          '报告批次存在已有采收记录，请逐批选择冲突处理策略（merge/append）',
          409,
          {
            reportId: Number(report.id),
            runId: Number(run.id),
            conflicts,
            harvestConflicts: conflicts,
            allowedResolutions: ['merge', 'append'],
          },
        )
      }

      for (const runBatch of harvestableRunBatches) {
        const batch = batchById.get(Number(runBatch.batchId))
        const existing = harvestByBatch.get(Number(runBatch.batchId)) || []
        const resolution = existing.length ? resolutions.get(Number(runBatch.batchId)) : null
        const adjustedYield = numOrNull(runBatch.adjustedYield)
        if (adjustedYield === null) {
          throw new AppError(
            40901,
            `批次「${batch.batchName}」缺少调整后产量，无法生成自动采收`,
            409,
          )
        }
        const reportValues = {
          harvestDate: toDateOnly(runBatch.expectedHarvestDate) || toDateOnly(batch.expectedHarvestDate),
          harvestArea: round2(runBatch.area),
          yield: round2(adjustedYield),
          harvesterId: farm.ownerUserId,
          source: 'simulation',
          simulationRunId: run.id,
        }
        if (!existing.length) {
          const created = await HarvestRecord.create(
            {
              batchId: batch.id,
              ...reportValues,
              remark: `模拟报告#${report.id}审核通过自动生成`,
              createdBy: actorId,
            },
            { transaction },
          )
          autoHarvestCount += 1
          harvests.push({
            batchId: Number(batch.id),
            action: 'create',
            harvestRecordId: Number(created.id),
          })
        } else if (resolution === 'merge') {
          if (existing.length !== 1) {
            throw new AppError(40901, '仅恰好一条现有采收记录时允许合并', 409)
          }
          const record = existing[0]
          const previous = {
            source: record.source,
            simulationRunId:
              record.simulationRunId == null ? null : Number(record.simulationRunId),
            harvestDate: toDateOnly(record.harvestDate),
            harvestArea: numOrNull(record.harvestArea),
            yield: numOrNull(record.yield),
            remark: record.remark == null ? null : record.remark,
          }
          const remark = `模拟报告#${report.id}审核通过合并；合并前：来源=${previous.source}，运行=${
            previous.simulationRunId ?? '无'
          }，日期=${previous.harvestDate}，面积=${previous.harvestArea}，产量=${previous.yield}${
            previous.remark ? `，原备注=${previous.remark}` : ''
          }`.slice(0, 500)
          await record.update({ ...reportValues, remark }, { transaction })
          autoHarvestCount += 1
          mergedCount += 1
          harvests.push({
            batchId: Number(batch.id),
            action: 'merge',
            harvestRecordId: Number(record.id),
            previous,
          })
        } else if (resolution === 'append') {
          const created = await HarvestRecord.create(
            {
              batchId: batch.id,
              ...reportValues,
              remark: `模拟报告#${report.id}审核通过追加，保留原有采收记录`,
              createdBy: actorId,
            },
            { transaction },
          )
          autoHarvestCount += 1
          appendedCount += 1
          harvests.push({
            batchId: Number(batch.id),
            action: 'append',
            harvestRecordId: Number(created.id),
          })
        } else {
          throw new AppError(40901, '缺少冲突处理策略', 409)
        }
        await runBatch.update({ growthStatus: 'harvested' }, { transaction })
        await batch.update({ growthStatus: 'harvested' }, { transaction })
      }
    }

    await report.update(
      {
        status: reviewStatus,
        reviewedBy: actorId,
        reviewedAt: now,
        reviewComment: comment,
      },
      { transaction },
    )
    await approval.update(
      {
        status: approvalStatus,
        reviewedBy: actorId,
        reviewedAt: now,
        comment,
      },
      { transaction },
    )
    if (decision === 'void') {
      run.status = 'voided'
      await run.save({ transaction })
      await releaseHarvestableRunBatches(run.id, transaction)
    }
    return {
      report,
      approval,
      run,
      farm,
      decision,
      comment,
      actorId,
      now,
      reviewStatus,
      approvalStatus,
      autoHarvestCount,
      mergedCount,
      appendedCount,
      harvests,
    }
  })

  // ---- 提交后：通知、事件、日志 ----
  const { report, approval, run, farm } = outcome
  const label = REVIEW_LABELS[outcome.decision]
  const summaryLine = `报告 ${report.reportNo}（农场「${farm.name}」）已${label}${
    outcome.comment ? `，原因：${outcome.comment}` : ''
  }${outcome.decision === 'approve' ? `，生成/更新自动采收 ${outcome.autoHarvestCount} 条（合并 ${outcome.mergedCount}，追加 ${outcome.appendedCount}）` : ''}。`

  const eventPayload = {
    reportId: Number(report.id),
    runId: Number(report.runId),
    farmId: Number(report.farmId),
    reportNo: report.reportNo,
    status: outcome.reviewStatus,
    reviewedBy: outcome.actorId,
    reviewedAt: iso(outcome.now),
    comment: outcome.comment,
    reviewAction: outcome.decision,
    autoHarvestCount: outcome.autoHarvestCount,
    mergedCount: outcome.mergedCount,
    appendedCount: outcome.appendedCount,
    approvalId: Number(approval.id),
  }
  const approvalEvent = {
    approvalId: Number(approval.id),
    requestType: 'report_review',
    targetType: 'simulation_report',
    targetId: Number(report.id),
    reportId: Number(report.id),
    farmId: Number(report.farmId),
    status: outcome.approvalStatus,
    action: 'reviewed',
    submittedBy: report.submittedBy,
    reviewedBy: outcome.actorId,
    reviewedAt: iso(outcome.now),
    comment: outcome.comment,
  }
  try {
    const notified = new Set()
    if (report.submittedBy != null) notified.add(Number(report.submittedBy))
    if (farm.ownerUserId != null) notified.add(Number(farm.ownerUserId))
    for (const userId of notified) {
      if (userId !== outcome.actorId) socket.emitToUser(userId, 'report:reviewed', eventPayload)
      socket.emitToUser(userId, 'approval:update', approvalEvent)
    }
    socket.emitToAdmins('report:reviewed', eventPayload)
    socket.emitToAdmins('approval:update', approvalEvent)
  } catch (error) {
    logger.error(`报告审核事件推送失败：${error.message}`)
  }

  try {
    const adminIds = (await notificationService.getAdminUserIds()).map(Number)
    const byUser = new Map()
    const recipients = new Set()
    if (report.submittedBy != null) recipients.add(Number(report.submittedBy))
    if (farm.ownerUserId != null) recipients.add(Number(farm.ownerUserId))
    for (const userId of recipients) {
      if (userId === outcome.actorId) continue
      byUser.set(userId, {
        userId,
        type: 'report_reviewed',
        title: `模拟报告${label}`,
        content: summaryLine,
        targetType: 'simulation_report',
        targetId: Number(report.id),
      })
    }
    for (const adminId of adminIds) {
      if (adminId === outcome.actorId || byUser.has(adminId)) continue
      byUser.set(adminId, {
        userId: adminId,
        type: 'approval_result',
        title: `模拟报告审核结果：${label}`,
        content: summaryLine,
        targetType: 'simulation_report',
        targetId: Number(report.id),
      })
    }
    if (byUser.size > 0) {
      await notificationService.createNotifications([...byUser.values()])
    }
  } catch (error) {
    logger.error(`报告审核通知创建失败：${error.message}`)
  }

  writeOperationLog({
    user,
    ip,
    module: '模拟报告',
    action: '审核模拟报告',
    targetType: 'simulation_report',
    targetId: report.id,
    detail: `${label}报告 ${report.reportNo}（运行 #${run.id}）${
      outcome.comment ? `，意见：${outcome.comment}` : ''
    }${outcome.decision === 'approve' ? `，自动采收 ${outcome.autoHarvestCount} 条（合并 ${outcome.mergedCount}，追加 ${outcome.appendedCount}）` : ''}`,
  })

  return {
    id: Number(report.id),
    runId: Number(report.runId),
    reportNo: report.reportNo,
    status: outcome.reviewStatus,
    reviewedBy: outcome.actorId,
    reviewedAt: iso(outcome.now),
    reviewComment: outcome.comment,
    decision: outcome.decision,
    approvalId: Number(approval.id),
    approvalStatus: outcome.approvalStatus,
    runStatus: run.status,
    autoHarvestCount: outcome.autoHarvestCount,
    mergedCount: outcome.mergedCount,
    appendedCount: outcome.appendedCount,
    harvests: outcome.harvests,
  }
}

async function reviewReport(reportIdInput, payload, user, options = {}) {
  const reportId = parseSimId(reportIdInput, '模拟报告ID')
  return performReview(reportId, payload, user, { ...options, approvalId: options.approvalId || null })
}

/**
 * 供统一审批中心 `/approvals/:id/review` 直接调用。
 * 必须在审批服务自身事务之外调用（本函数自行开启事务并同步审批记录、报告、自动采收与批次状态）。
 * 返回结构与 reviewReport 一致。
 */
async function reviewReportByApprovalId(approvalIdInput, payload, user, options = {}) {
  const approvalId = parseSimId(approvalIdInput, '审批ID')
  const pre = await ApprovalRequest.findByPk(approvalId)
  if (!pre) throw new AppError(40401, '审批请求不存在', 404)
  if (pre.requestType !== 'report_review' || pre.targetType !== 'simulation_report') {
    throw new AppError(40001, '该审批请求不是模拟报告审核类型', 400, {
      requestType: pre.requestType,
      targetType: pre.targetType,
    })
  }
  return performReview(Number(pre.targetId), payload, user, { ...options, approvalId })
}

// ---------------------------------------------------------------------------
// 销毁（仅管理员草稿）
// ---------------------------------------------------------------------------

async function destroyReport(reportIdInput, user, options = {}) {
  if (!isAdminUser(user)) {
    throw new AppError(40301, '仅管理员可销毁模拟报告', 403)
  }
  const reportId = parseSimId(reportIdInput, '模拟报告ID')
  const { ip = null } = options
  const actorId = currentUserId(user)
  const outcome = await sequelize.transaction(async (transaction) => {
    const report = await SimulationReport.findByPk(reportId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!report) throw new AppError(40401, '模拟报告不存在', 404)
    const run = await SimulationRun.findByPk(report.runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    if (report.status !== 'draft') {
      throw new AppError(40901, '仅草稿状态的报告可以销毁', 409, { status: report.status })
    }
    if (Number(run.createdBy) !== Number(actorId) && run.createdPortal !== 'admin') {
      throw new AppError(40301, '仅可销毁由管理员本人或管理端发起的草稿报告', 403, {
        createdBy: Number(run.createdBy),
        createdPortal: run.createdPortal,
      })
    }
    const info = {
      reportId: Number(report.id),
      runId: Number(run.id),
      reportNo: report.reportNo,
      farmId: Number(report.farmId),
      status: report.status,
    }
    await report.destroy({ transaction })
    run.status = 'voided'
    await run.save({ transaction })
    return info
  })
  writeOperationLog({
    user,
    ip,
    module: '模拟报告',
    action: '销毁模拟报告',
    targetType: 'simulation_report',
    targetId: outcome.reportId,
    detail: `销毁草稿报告 ${outcome.reportNo}（运行 #${outcome.runId}），关联运行置为 voided`,
  })
  return {
    id: outcome.reportId,
    runId: outcome.runId,
    reportNo: outcome.reportNo,
    destroyed: true,
    runStatus: 'voided',
  }
}

// ---------------------------------------------------------------------------
// 未提交提醒
// ---------------------------------------------------------------------------

async function remindReport(reportIdInput, user, options = {}) {
  if (!isAdminUser(user)) {
    throw new AppError(40301, '仅管理员可提醒提交报告', 403)
  }
  const reportId = parseSimId(reportIdInput, '模拟报告ID')
  const { ip = null } = options
  const outcome = await sequelize.transaction(async (transaction) => {
    const report = await SimulationReport.findByPk(reportId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!report) throw new AppError(40401, '模拟报告不存在', 404)
    const run = await SimulationRun.findByPk(report.runId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!run) throw new AppError(40401, '模拟运行不存在', 404)
    const farm = await Farm.findByPk(report.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    if (report.status !== 'draft') {
      throw new AppError(40901, '仅草稿状态的报告可以提醒提交', 409, { status: report.status })
    }
    if (run.status !== 'completed') {
      throw new AppError(40901, '仅已完成的运行可以提醒提交报告', 409, { runStatus: run.status })
    }
    const now = new Date()
    const actorId = currentUserId(user)
    await report.update({ lastRemindedAt: now, lastRemindedBy: actorId }, { transaction })
    return {
      report,
      run,
      farm,
      now,
      actorId,
      ownerUserId: Number(farm.ownerUserId),
    }
  })
  const { report, run, farm } = outcome
  await safeCreateNotification({
    userId: outcome.ownerUserId,
    type: 'report_submit_reminder',
    title: '待提交报告提醒',
    content: `农场「${farm.name}」模拟运行 #${run.id} 已完成，报告 ${report.reportNo} 尚未提交审核，请补充摘要后尽快提交。`,
    targetType: 'simulation_report',
    targetId: Number(report.id),
  })
  writeOperationLog({
    user,
    ip,
    module: '模拟报告',
    action: '提醒提交报告',
    targetType: 'simulation_report',
    targetId: report.id,
    detail: `提醒提交草稿报告 ${report.reportNo}（运行 #${run.id}，农场「${farm.name}」）`,
  })
  return {
    id: Number(report.id),
    runId: Number(run.id),
    reportNo: report.reportNo,
    farmId: Number(report.farmId),
    farmName: farm.name,
    ownerUserId: outcome.ownerUserId,
    status: report.status,
    lastRemindedAt: iso(outcome.now),
    lastRemindedBy: outcome.actorId,
    runFinishedAt: iso(run.finishedAt),
    notified: true,
  }
}

module.exports = {
  listReports,
  listUnsubmittedReports,
  getReportDetail,
  updateReportSummary,
  submitReport,
  reviewReport,
  reviewReportByApprovalId,
  destroyReport,
  remindReport,
  normalizeReviewPayload,
  serializeHarvestRecord,
  serializeReportWarning,
}

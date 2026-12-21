'use strict'

/**
 * 模拟预警服务：查询、手动处理、催办。
 * 预警仅由运行推进/结束生成；处理只允许 pending -> handled/unhandled，终态不可回退。
 */

const { Op } = require('sequelize')
const {
  sequelize,
  Farm,
  FarmRegion,
  PlantingBatch,
  SimulationRun,
  SimulationWarning,
  User,
} = require('../models')
const engine = require('./simulationEngine')
const configService = require('./configService')
const notificationService = require('./notificationService')
const scopeService = require('./scopeService')
const runService = require('./simulationRunService')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')

const {
  isAdminUser,
  currentUserId,
  actorUsername,
  toDateOnly,
  iso,
  numOrNull,
  boolFlag,
  parseSimId,
  parseOptionalSimId,
  parseOptionalDateOnlyValue,
  parseDateRangeQuery,
  parseBooleanInput,
  emitFarmEvent,
  safeCreateNotification,
  safeNotifyAdmins,
  writeOperationLog,
  serializeWarningEvent,
  userBrief,
} = runService

const WARNING_TYPES = ['natural_hazard', 'environment_threshold']
const WARNING_STATUSES = ['pending', 'handled', 'unhandled']
const SEVERITIES = ['low', 'medium', 'high']
const HANDLING_MODES = ['auto', 'manual']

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

function serializeWarning(row, extra = {}) {
  const plain = typeof row?.get === 'function' ? row.get({ plain: true }) : row
  return {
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
    eventDate: toDateOnly(plain.eventDate),
    warningDate: toDateOnly(plain.warningDate),
    leadDays: Number(plain.leadDays || 0),
    probabilityPct: numOrNull(plain.probabilityPct),
    severity: plain.severity,
    triggerValue: numOrNull(plain.triggerValue),
    thresholdSnapshot: parseSnapshot(plain.thresholdSnapshot),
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
    reminderCount: Number(plain.reminderCount || 0),
    lastRemindedAt: iso(plain.lastRemindedAt),
    lastRemindedBy: plain.lastRemindedBy == null ? null : Number(plain.lastRemindedBy),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
    ...extra,
  }
}

function assertEnumFilter(value, allowed, label) {
  if (value === undefined || value === null || value === '') return null
  if (!allowed.includes(value)) {
    throw new AppError(40001, `${label}筛选值不正确`, 400)
  }
  return value
}

async function listWarnings(query = {}, user) {
  const { page, pageSize, offset, limit } = parsePagination(query, { maxPageSize: 500 })
  const empty = { list: [], total: 0, page, pageSize }
  const config = await configService.getSystemConfigs()
  const reminderHours = Math.max(1, Number(config.warningReminderHours) || 48)
  const reminderIntervalMs = reminderHours * 60 * 60 * 1000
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
  const runIdFilter = parseOptionalSimId(query.runId, '运行ID')
  if (runIdFilter) where.runId = runIdFilter
  const regionIdFilter = parseOptionalSimId(query.regionId, '区域ID')
  if (regionIdFilter) where.regionId = regionIdFilter
  const batchIdFilter = parseOptionalSimId(query.batchId, '批次ID')
  if (batchIdFilter) where.batchId = batchIdFilter

  const warningType = assertEnumFilter(query.warningType, WARNING_TYPES, '预警类型')
  if (warningType) where.warningType = warningType
  const status = assertEnumFilter(query.status, WARNING_STATUSES, '预警状态')
  if (status) where.status = status
  const hazardType = assertEnumFilter(query.hazardType, engine.HAZARD_TYPES, '灾害类型')
  if (hazardType) where.hazardType = hazardType
  const metric = assertEnumFilter(query.metric, engine.METRIC_KEYS, '预警指标')
  if (metric) where.metric = metric
  const severity = assertEnumFilter(query.severity, SEVERITIES, '严重度')
  if (severity) where.severity = severity
  const handlingMode = assertEnumFilter(query.handlingMode, HANDLING_MODES, '处理模式')
  if (handlingMode) where.handlingMode = handlingMode
  if (query.affectsYield !== undefined && query.affectsYield !== null && query.affectsYield !== '') {
    where.affectsYield = parseBooleanInput(query.affectsYield, 'affectsYield') ? 1 : 0
  }

  const exactDate = parseOptionalDateOnlyValue(query.date, '预警日期')
  if (exactDate) where.warningDate = exactDate
  const { startDate, endDate } = parseDateRangeQuery(query)
  if (!exactDate && (startDate || endDate)) {
    if (startDate && endDate) where.warningDate = { [Op.between]: [startDate, endDate] }
    else if (startDate) where.warningDate = { [Op.gte]: startDate }
    else where.warningDate = { [Op.lte]: endDate }
  }
  const { startDate: eventStartDate, endDate: eventEndDate } = parseDateRangeQuery(
    query,
    'eventStartDate',
    'eventEndDate',
    '事件开始日期',
    '事件结束日期',
  )
  if (eventStartDate && eventEndDate) where.eventDate = { [Op.between]: [eventStartDate, eventEndDate] }
  else if (eventStartDate) where.eventDate = { [Op.gte]: eventStartDate }
  else if (eventEndDate) where.eventDate = { [Op.lte]: eventEndDate }

  const result = await SimulationWarning.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['warningDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  const rows = result.rows
  if (!rows.length) return { ...empty, total: result.count }

  const farmIds = [...new Set(rows.map((row) => Number(row.farmId)))]
  const regionIds = [...new Set(rows.filter((row) => row.regionId != null).map((row) => Number(row.regionId)))]
  const batchIds = [...new Set(rows.filter((row) => row.batchId != null).map((row) => Number(row.batchId)))]
  const userIds = [
    ...new Set(
      rows
        .flatMap((row) => [row.handledBy, row.lastRemindedBy])
        .filter((value) => value != null)
        .map((value) => Number(value)),
    ),
  ]
  const [farms, regions, batches, users] = await Promise.all([
    Farm.findAll({ where: { id: { [Op.in]: farmIds } }, attributes: ['id', 'name', 'ownerUserId'] }),
    regionIds.length
      ? FarmRegion.findAll({
          where: { id: { [Op.in]: regionIds } },
          attributes: ['id', 'displayName', 'plantingMethod', 'cropId'],
        })
      : [],
    batchIds.length
      ? PlantingBatch.findAll({
          where: { id: { [Op.in]: batchIds } },
          attributes: ['id', 'batchNo', 'batchName', 'plantingDate', 'growthStatus'],
        })
      : [],
    userIds.length
      ? User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'username', 'realName'] })
      : [],
  ])
  const farmById = new Map(farms.map((row) => [Number(row.id), row]))
  const regionById = new Map(regions.map((row) => [Number(row.id), row]))
  const batchById = new Map(batches.map((row) => [Number(row.id), row]))
  const userById = new Map(users.map((row) => [Number(row.id), row]))
  const nowMs = Date.now()

  const list = rows.map((row) => {
    const farm = farmById.get(Number(row.farmId))
    const region = row.regionId != null ? regionById.get(Number(row.regionId)) : null
    const batch = row.batchId != null ? batchById.get(Number(row.batchId)) : null
    const handler = row.handledBy != null ? userById.get(Number(row.handledBy)) : null
    const reminder = row.lastRemindedBy != null ? userById.get(Number(row.lastRemindedBy)) : null
    const createdAtMs = row.createdAt ? new Date(row.createdAt).getTime() : nowMs
    const lastRemindedMs = row.lastRemindedAt ? new Date(row.lastRemindedAt).getTime() : null
    const remindedRecently = Boolean(
      lastRemindedMs !== null && nowMs - lastRemindedMs < reminderIntervalMs,
    )
    const remindAvailable =
      row.status !== 'handled' &&
      nowMs - createdAtMs >= reminderIntervalMs &&
      !remindedRecently
    const nextRemindBase = lastRemindedMs !== null ? lastRemindedMs : createdAtMs
    return serializeWarning(row, {
      farmName: farm ? farm.name : null,
      ownerUserId: farm ? Number(farm.ownerUserId) : null,
      regionName: region ? region.displayName : null,
      regionPlantingMethod: region ? region.plantingMethod : null,
      batchName: batch ? batch.batchName : null,
      batchNo: batch ? batch.batchNo : null,
      handledByName: handler ? handler.realName || handler.username : null,
      lastRemindedByName: reminder ? reminder.realName || reminder.username : null,
      reminderHours,
      remindAvailable,
      remindedRecently,
      nextRemindAt: iso(new Date(nextRemindBase + reminderIntervalMs)),
    })
  })
  return { list, total: result.count, page, pageSize }
}

async function getWarningDetail(warningIdInput, user) {
  const warningId = parseSimId(warningIdInput, '预警ID')
  const warning = await SimulationWarning.findByPk(warningId)
  if (!warning) throw new AppError(40401, '预警不存在', 404)
  const farm = await Farm.findByPk(warning.farmId)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该预警')
  const config = await configService.getSystemConfigs()
  const reminderHours = Math.max(1, Number(config.warningReminderHours) || 48)
  const reminderIntervalMs = reminderHours * 60 * 60 * 1000
  const nowMs = Date.now()
  const createdAtMs = warning.createdAt ? new Date(warning.createdAt).getTime() : nowMs
  const lastRemindedMs = warning.lastRemindedAt ? new Date(warning.lastRemindedAt).getTime() : nowMs
  const remindedRecently = Boolean(
    warning.lastRemindedAt && nowMs - new Date(warning.lastRemindedAt).getTime() < reminderIntervalMs,
  )

  const [run, region, batch, handler, reminderUser, owner, creator] = await Promise.all([
    warning.runId != null
      ? SimulationRun.findByPk(warning.runId, {
          attributes: [
            'id',
            'farmId',
            'configVersionId',
            'mode',
            'initialMode',
            'status',
            'baseDate',
            'currentDate',
            'progressDays',
            'durationDays',
            'randomSeed',
            'algorithmVersion',
            'createdBy',
            'createdPortal',
            'startedAt',
            'finishedAt',
          ],
        })
      : null,
    warning.regionId != null
      ? FarmRegion.findByPk(warning.regionId, {
          attributes: ['id', 'displayName', 'plantingMethod', 'carrierFacility', 'cropId', 'status'],
        })
      : null,
    warning.batchId != null
      ? PlantingBatch.findByPk(warning.batchId, {
          attributes: [
            'id',
            'batchNo',
            'batchName',
            'regionId',
            'cropId',
            'plantingDate',
            'expectedHarvestDate',
            'area',
            'growthStatus',
            'riskStatus',
          ],
        })
      : null,
    warning.handledBy != null
      ? User.findByPk(warning.handledBy, { attributes: ['id', 'username', 'realName'] })
      : null,
    warning.lastRemindedBy != null
      ? User.findByPk(warning.lastRemindedBy, { attributes: ['id', 'username', 'realName'] })
      : null,
    User.findByPk(farm.ownerUserId, { attributes: ['id', 'username', 'realName'] }),
    warning.runId != null
      ? SimulationRun.findByPk(warning.runId, { attributes: ['createdBy'] })
      : null,
  ])
  const runCreator =
    creator && creator.createdBy != null
      ? await User.findByPk(creator.createdBy, { attributes: ['id', 'username', 'realName'] })
      : null

  const handled = warning.handledBy != null || warning.handledAt != null || warning.handlingMode != null
  const handlingRecords = handled
    ? [
        {
          status: warning.status,
          handlingMode: warning.handlingMode || null,
          handledBy: warning.handledBy == null ? null : Number(warning.handledBy),
          handledByName: handler ? handler.realName || handler.username : null,
          handledAt: iso(warning.handledAt),
          handlingAction: warning.handlingAction || null,
          affectsYield: boolFlag(warning.affectsYield),
        },
      ]
    : []

  return {
    ...serializeWarning(warning, {
      farmName: farm.name,
      ownerUserId: Number(farm.ownerUserId),
      regionName: region ? region.displayName : null,
      batchName: batch ? batch.batchName : null,
      handledByName: handler ? handler.realName || handler.username : null,
      lastRemindedByName: reminderUser ? reminderUser.realName || reminderUser.username : null,
    }),
    farm: {
      id: Number(farm.id),
      name: farm.name,
      ownerUserId: Number(farm.ownerUserId),
      ownerName: owner ? owner.realName || owner.username : null,
      climateLocationId: farm.climateLocationId == null ? null : Number(farm.climateLocationId),
    },
    region: region
      ? {
          id: Number(region.id),
          displayName: region.displayName,
          plantingMethod: region.plantingMethod,
          carrierFacility: region.carrierFacility,
          cropId: region.cropId == null ? null : Number(region.cropId),
          status: region.status,
        }
      : null,
    batch: batch
      ? {
          id: Number(batch.id),
          batchNo: batch.batchNo,
          batchName: batch.batchName,
          regionId: Number(batch.regionId),
          cropId: Number(batch.cropId),
          plantingDate: toDateOnly(batch.plantingDate),
          expectedHarvestDate: toDateOnly(batch.expectedHarvestDate),
          area: numOrNull(batch.area),
          growthStatus: batch.growthStatus,
          riskStatus: batch.riskStatus,
        }
      : null,
    run: run
      ? {
          id: Number(run.id),
          farmId: Number(run.farmId),
          configVersionId: Number(run.configVersionId),
          mode: run.mode,
          initialMode: run.initialMode,
          status: run.status,
          baseDate: toDateOnly(run.baseDate),
          currentDate: toDateOnly(run.currentDate),
          progressDays: Number(run.progressDays || 0),
          durationDays: run.durationDays == null ? null : Number(run.durationDays),
          randomSeed: Number(run.randomSeed),
          algorithmVersion: run.algorithmVersion,
          createdBy: Number(run.createdBy),
          createdByName: runCreator ? runCreator.realName || runCreator.username : null,
          createdPortal: run.createdPortal,
          startedAt: iso(run.startedAt),
          finishedAt: iso(run.finishedAt),
        }
      : null,
    thresholdSnapshot: parseSnapshot(warning.thresholdSnapshot),
    handlingRecords,
    reminder: {
      reminderCount: Number(warning.reminderCount || 0),
      lastRemindedAt: iso(warning.lastRemindedAt),
      lastRemindedBy: warning.lastRemindedBy == null ? null : Number(warning.lastRemindedBy),
      lastRemindedByName: reminderUser ? reminderUser.realName || reminderUser.username : null,
      reminderHours,
      remindedRecently,
      remindAvailable:
        warning.status !== 'handled' &&
        nowMs - createdAtMs >= reminderIntervalMs &&
        !remindedRecently,
      nextRemindAt: iso(
        new Date((warning.lastRemindedAt ? lastRemindedMs : createdAtMs) + reminderIntervalMs),
      ),
    },
  }
}

function normalizeHandlePayload(body, warning) {
  const payload = body || {}
  const rawDecision = payload.decision ?? payload.status ?? payload.handleResult
  let decision = null
  if (rawDecision === 'handle' || rawDecision === 'handled' || rawDecision === '处理') {
    decision = 'handle'
  } else if (
    rawDecision === 'unhandle' ||
    rawDecision === 'unhandled' ||
    rawDecision === '不处理'
  ) {
    decision = 'unhandle'
  } else {
    throw new AppError(40001, '处理决定必须为 handle（处理）或 unhandle（不处理）', 400)
  }
  const candidates =
    decision === 'handle'
      ? [payload.action, payload.handlingAction, payload.measure, payload.note, payload.remark, payload.reason]
      : [payload.reason, payload.action, payload.handlingAction, payload.remark, payload.comment, payload.note]
  let text = ''
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) continue
    const value = String(candidate).trim()
    if (value) {
      text = value
      break
    }
  }
  if (!text) {
    text = decision === 'handle' ? '已按预警建议采取处理措施' : '用户选择忽略预警'
  }
  if (text.length > 500) {
    throw new AppError(40001, '处理说明不能超过 500 个字符', 400)
  }
  let affectsYield = null
  if (payload.affectsYield !== undefined && payload.affectsYield !== null) {
    affectsYield = parseBooleanInput(payload.affectsYield, 'affectsYield')
  }
  if (affectsYield === null) affectsYield = true
  return { decision, text, affectsYield }
}

async function handleWarning(warningIdInput, payload, user, options = {}) {
  const warningId = parseSimId(warningIdInput, '预警ID')
  const { ip = null } = options
  const pre = await SimulationWarning.findByPk(warningId)
  if (!pre) throw new AppError(40401, '预警不存在', 404)
  const { decision, text, affectsYield } = normalizeHandlePayload(payload, pre)

  const outcome = await sequelize.transaction(async (transaction) => {
    let run = null
    if (pre.runId != null) {
      run = await SimulationRun.findByPk(pre.runId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
    }
    const warning = await SimulationWarning.findByPk(warningId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!warning) throw new AppError(40401, '预警不存在', 404)
    const farm = await Farm.findByPk(warning.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权处理该预警')
    if (warning.status === 'handled') {
      throw new AppError(40901, '该预警已处理，不能重复处理', 409, {
        status: warning.status,
      })
    }
    if (warning.status === 'unhandled') {
      const canReopen =
        warning.warningType === 'natural_hazard' &&
        run &&
        ['running', 'paused'].includes(run.status) &&
        run.currentDate &&
        toDateOnly(run.currentDate) < toDateOnly(warning.eventDate)
      if (!canReopen) {
        throw new AppError(
          40901,
          '该预警已标记为不处理，且当前已不能重新处理',
          409,
          { status: warning.status },
        )
      }
    }
    const actorId = currentUserId(user)
    const now = new Date()
    const nextStatus = decision === 'handle' ? 'handled' : 'unhandled'
    await warning.update(
      {
        status: nextStatus,
        handlingMode: 'manual',
        handledBy: actorId,
        handledAt: now,
        handlingAction: text,
        affectsYield: affectsYield ? 1 : 0,
      },
      { transaction },
    )
    let risk = null
    if (run && ['running', 'paused'].includes(run.status) && warning.batchId != null) {
      risk = await runService.recalculateBatchRiskAfterWarningChange({
        run,
        batchId: warning.batchId,
        transaction,
      })
    }
    return {
      warning,
      farm,
      run,
      actorId,
      now,
      risk,
      ownerUserId: Number(farm.ownerUserId),
    }
  })

  const warning = outcome.warning
  const eventPayload = {
    warningId: Number(warning.id),
    runId: warning.runId == null ? null : Number(warning.runId),
    farmId: Number(warning.farmId),
    regionId: warning.regionId == null ? null : Number(warning.regionId),
    batchId: warning.batchId == null ? null : Number(warning.batchId),
    warningType: warning.warningType,
    status: warning.status,
    handlingMode: 'manual',
    handledBy: outcome.actorId,
    handledAt: iso(outcome.now),
    handlingAction: text,
    affectsYield: Boolean(affectsYield),
    unhandledCount: outcome.risk ? outcome.risk.unhandledWarningCount : undefined,
  }
  emitFarmEvent(
    outcome.ownerUserId,
    decision === 'handle' ? 'warning:handled' : 'warning:update',
    eventPayload,
  )

  if (outcome.actorId !== outcome.ownerUserId) {
    await safeCreateNotification({
      userId: outcome.ownerUserId,
      type: 'warning_update',
      title: decision === 'handle' ? '预警已处理' : '预警已标记为未处理',
      content: `农场「${outcome.farm.name}」预警 #${warning.id} 已被管理员${
        decision === 'handle' ? '处理' : '标记为不处理'
      }：${text}`,
      targetType: 'simulation_warning',
      targetId: Number(warning.id),
    })
  } else if (decision === 'unhandle') {
    await safeNotifyAdmins({
      type: 'warning_update',
      title: '农场预警未处理',
      content: `农场「${outcome.farm.name}」预警 #${warning.id} 被标记为不处理：${text}`,
      targetType: 'simulation_warning',
      targetId: Number(warning.id),
    })
  }

  writeOperationLog({
    user,
    ip,
    module: '智能预警',
    action: decision === 'handle' ? '处理预警' : '标记预警未处理',
    targetType: 'simulation_warning',
    targetId: warning.id,
    detail: `${decision === 'handle' ? '处理' : '标记不处理'}预警 #${warning.id}（${warning.warningType}${
      warning.hazardType ? `/${warning.hazardType}` : ''
    }${warning.metric ? `/${warning.metric}` : ''}，预警日 ${toDateOnly(warning.warningDate)}）：${text}`,
  })

  return serializeWarning(warning, {
    riskStatus: outcome.risk ? outcome.risk.riskStatus : null,
    unhandledWarningCount: outcome.risk ? outcome.risk.unhandledWarningCount : null,
    runStatus: outcome.run ? outcome.run.status : null,
  })
}

async function remindWarning(warningIdInput, user, options = {}) {
  if (!isAdminUser(user)) {
    throw new AppError(40301, '仅管理员可催办预警', 403)
  }
  const warningId = parseSimId(warningIdInput, '预警ID')
  const { ip = null } = options
  const config = await configService.getSystemConfigs()
  const reminderHours = Math.max(1, Number(config.warningReminderHours) || 48)

  const outcome = await sequelize.transaction(async (transaction) => {
    const warning = await SimulationWarning.findByPk(warningId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!warning) throw new AppError(40401, '预警不存在', 404)
    const farm = await Farm.findByPk(warning.farmId, { transaction })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    if (warning.status === 'handled') {
      throw new AppError(40901, '该预警已处理，无需催办', 409, { status: warning.status })
    }
    const now = new Date()
    const createdAt = warning.createdAt ? new Date(warning.createdAt) : now
    const lastRemindedAt = warning.lastRemindedAt ? new Date(warning.lastRemindedAt) : null
    const requiredMs = reminderHours * 60 * 60 * 1000
    const waitHours = Math.max(0, Math.round(((now - createdAt) / 3600000) * 10) / 10)
    if (now - createdAt < requiredMs) {
      throw new AppError(
        40901,
        `预警等待时间尚未超过催办时限（${reminderHours} 小时），暂不能催办`,
        409,
        {
          status: warning.status,
          waitHours,
          reminderHours,
          lastRemindedAt: iso(lastRemindedAt),
        },
      )
    }
    if (lastRemindedAt && now - lastRemindedAt < requiredMs) {
      const hoursSinceLastReminder = Math.round(((now - lastRemindedAt) / 3600000) * 10) / 10
      throw new AppError(
        40901,
        `距上次催办未满 ${reminderHours} 小时，不能重复催办`,
        409,
        {
          status: warning.status,
          waitHours,
          hoursSinceLastReminder,
          reminderHours,
          lastRemindedAt: iso(lastRemindedAt),
        },
      )
    }
    const nextCount = Number(warning.reminderCount || 0) + 1
    await warning.update(
      {
        reminderCount: nextCount,
        lastRemindedAt: now,
        lastRemindedBy: currentUserId(user),
      },
      { transaction },
    )
    const region =
      warning.regionId != null
        ? await FarmRegion.findByPk(warning.regionId, {
            attributes: ['id', 'displayName'],
            transaction,
          })
        : null
    return {
      warning,
      farm,
      region,
      now,
      nextCount,
      waitHours,
      lastRemindedAt,
      ownerUserId: Number(farm.ownerUserId),
      regionName: region ? region.displayName : null,
    }
  })

  const { warning, farm } = outcome
  await safeCreateNotification({
    userId: outcome.ownerUserId,
    type: 'warning_reminder',
    title: '预警催办',
    content: `预警 #${warning.id}（农场「${farm.name}」${
      outcome.regionName ? `/${outcome.regionName}` : ''
    }，预警日期 ${toDateOnly(warning.warningDate)}）已等待 ${outcome.waitHours} 小时，超过 ${reminderHours} 小时催办时限，请尽快处理。`,
    targetType: 'simulation_warning',
    targetId: Number(warning.id),
  })
  emitFarmEvent(outcome.ownerUserId, 'warning:reminded', {
    warningId: Number(warning.id),
    runId: warning.runId == null ? null : Number(warning.runId),
    farmId: Number(warning.farmId),
    status: warning.status,
    reminderCount: outcome.nextCount,
    lastRemindedAt: iso(outcome.now),
    remindedBy: currentUserId(user),
    waitHours: outcome.waitHours,
    reminderHours,
  })
  writeOperationLog({
    user,
    ip,
    module: '智能预警',
    action: '催办预警',
    targetType: 'simulation_warning',
    targetId: warning.id,
    detail: `催办预警 #${warning.id}（第 ${outcome.nextCount} 次，等待 ${outcome.waitHours} 小时，时限 ${reminderHours} 小时，状态保持 ${warning.status}）`,
  })

  return serializeWarning(warning, {
    waitHours: outcome.waitHours,
    reminderHours,
    farmName: farm.name,
    regionName: outcome.regionName,
  })
}

module.exports = {
  listWarnings,
  getWarningDetail,
  getWarning: getWarningDetail,
  handleWarning,
  remindWarning,
  normalizeHandlePayload,
  serializeWarning,
  serializeWarningEvent,
  userBrief,
}

const { Op, fn, col } = require('sequelize')
const {
  sequelize,
  ApprovalRequest,
  Farm,
  FarmConfigVersion,
  FarmConfigRegion,
  FarmRegion,
  Crop,
  SimulationReport,
  User,
  ClimateLocation,
} = require('../models')
const AppError = require('../utils/AppError')
const farmConfigService = require('./farmConfigService')
const farmService = require('./farmService')
const simulationPlanService = require('./simulationPlanService')
const notificationService = require('./notificationService')
const { parsePagination } = require('../utils/pagination')
const { parseOptionalTimeRange } = require('../utils/timeRange')
const { toZonedIsoString } = require('../utils/datetime')
const { normalizeOptionalString, normalizeRequiredString } = require('../utils/validators')
const {
  APPROVAL_REQUEST_TYPES,
  APPROVAL_TARGET_TYPES,
  APPROVAL_STATUSES,
  PLANTING_METHOD_LABELS,
  toNumberOrNull,
} = require('../utils/farmConstants')
const { emitToAdmins, emitToUser } = require('../sockets')

const REQUEST_TYPE_LABELS = {
  farm_application: '农场申请',
  farm_config: '配置版本',
  simulation_approval: '模拟审批',
  report_review: '报告审核',
}
const APPROVAL_STATUS_LABELS = {
  pending: '待审批',
  approved: '已通过',
  rejected: '已驳回',
  voided: '已作废',
}
const EXPECTED_TARGET_TYPES = {
  farm_application: 'farm',
  farm_config: 'farm_config_version',
  simulation_approval: 'farm',
  report_review: 'simulation_report',
}
const REVIEW_ACTION_ALIASES = {
  approve: 'approve',
  pass: 'approve',
  passed: 'approve',
  approved: 'approve',
  reject: 'reject',
  rejected: 'reject',
  void: 'void',
  voided: 'void',
  invalid: 'void',
}

function badRequest(message, data = null) {
  return new AppError(40001, message, 400, data)
}

function conflict(message, data = null) {
  return new AppError(40901, message, 409, data)
}

function normalizePositiveId(value, label) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`${label}格式不正确`)
  return id
}

function truncateText(value, maxLength) {
  const text = String(value ?? '')
  return Array.from(text).slice(0, maxLength).join('')
}

function actorUserId(user) {
  return farmConfigService.getActorId(user)
}

function serializeUserBrief(user) {
  if (!user) return null
  return {
    id: user.id,
    username: user.username,
    realName: user.realName,
  }
}

// ---------------------------------------------------------------------------
// 通知与实时事件（需在事务提交后调用）
// ---------------------------------------------------------------------------

function emitNotificationRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return
  rows.forEach((row) => {
    emitToUser(
      row.userId,
      'notification:new',
      notificationService.serializeNotification(
        row.toJSON ? row.toJSON() : row,
      ),
    )
  })
}

function emitApprovalUpdate(approval, action) {
  if (!approval) return
  const plain = approval.toJSON ? approval.toJSON() : approval
  const payload = {
    approvalId: plain.id,
    requestType: plain.requestType,
    targetType: plain.targetType,
    targetId: plain.targetId,
    farmId: plain.farmId ?? null,
    status: plain.status,
    action,
    submittedBy: plain.submittedBy,
    reviewedBy: plain.reviewedBy ?? null,
    reviewedAt: plain.reviewedAt ? toZonedIsoString(plain.reviewedAt) : null,
    comment: plain.comment ?? null,
  }
  emitToAdmins('approval:update', payload)
  if (plain.submittedBy) emitToUser(plain.submittedBy, 'approval:update', payload)
}

// ---------------------------------------------------------------------------
// 创建审批请求（供农场/配置/报告模块复用）
// ---------------------------------------------------------------------------

async function createApprovalRequest({
  requestType,
  targetType,
  targetId,
  farmId = null,
  submittedBy,
  fingerprint = null,
  transaction,
}) {
  if (!APPROVAL_REQUEST_TYPES.includes(requestType)) {
    throw badRequest('审批类型不正确')
  }
  if (!APPROVAL_TARGET_TYPES.includes(targetType)) {
    throw badRequest('审批目标类型不正确')
  }
  if (EXPECTED_TARGET_TYPES[requestType] !== targetType) {
    throw badRequest('审批类型与目标类型不匹配')
  }
  const normalizedTargetId = normalizePositiveId(targetId, '审批目标ID')
  const normalizedSubmittedBy = normalizePositiveId(submittedBy, '提交人ID')
  const normalizedFarmId =
    farmId === null || farmId === undefined
      ? null
      : normalizePositiveId(farmId, '农场ID')
  const normalizedFingerprint =
    fingerprint === null || fingerprint === undefined || fingerprint === ''
      ? null
      : String(fingerprint)
  if (normalizedFingerprint && normalizedFingerprint.length > 64) {
    throw badRequest('审批指纹不能超过64个字符')
  }

  const pending = await ApprovalRequest.findOne({
    where: { targetType, targetId: normalizedTargetId, status: 'pending' },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  })
  if (pending) {
    throw conflict('该目标已有待审批的申请，请先处理', {
      approvalId: pending.id,
      requestType: pending.requestType,
    })
  }

  return ApprovalRequest.create(
    {
      requestType,
      targetType,
      targetId: normalizedTargetId,
      farmId: normalizedFarmId,
      submittedBy: normalizedSubmittedBy,
      submittedAt: new Date(),
      status: 'pending',
      fingerprint: normalizedFingerprint,
    },
    { transaction },
  )
}

// ---------------------------------------------------------------------------
// 目标摘要批量构建
// ---------------------------------------------------------------------------

async function loadUsersMap(ids) {
  const uniqueIds = [...new Set(ids.filter(Boolean).map(Number))]
  const map = new Map()
  if (uniqueIds.length === 0) return map
  const users = await User.findAll({
    where: { id: { [Op.in]: uniqueIds } },
    attributes: ['id', 'username', 'realName'],
  })
  users.forEach((user) => map.set(Number(user.id), user))
  return map
}

async function buildTargetContext(approvals) {
  const farmIds = new Set()
  const versionIds = new Set()
  const reportIds = new Set()
  approvals.forEach((approval) => {
    if (approval.farmId) farmIds.add(Number(approval.farmId))
    if (approval.targetType === 'farm') farmIds.add(Number(approval.targetId))
    if (approval.targetType === 'farm_config_version') versionIds.add(Number(approval.targetId))
    if (approval.targetType === 'simulation_report') reportIds.add(Number(approval.targetId))
  })

  const versions = versionIds.size
    ? await FarmConfigVersion.findAll({
        where: { id: { [Op.in]: [...versionIds] } },
      })
    : []
  const reports = reportIds.size
    ? await SimulationReport.findAll({
        where: { id: { [Op.in]: [...reportIds] } },
      })
    : []
  versions.forEach((version) => farmIds.add(Number(version.farmId)))
  reports.forEach((report) => farmIds.add(Number(report.farmId)))

  const farms = farmIds.size
    ? await Farm.findAll({ where: { id: { [Op.in]: [...farmIds] } } })
    : []
  const farmMap = new Map(farms.map((farm) => [Number(farm.id), farm]))

  const ownerIds = farms.map((farm) => farm.ownerUserId)
  const climateIds = farms.map((farm) => farm.climateLocationId)
  const users = await loadUsersMap(ownerIds)
  const climates = climateIds.length
    ? await ClimateLocation.findAll({
        where: { id: { [Op.in]: [...new Set(climateIds.filter(Boolean))] } },
        attributes: ['id', 'name', 'isBuiltin', 'status'],
      })
    : []
  const climateMap = new Map(climates.map((climate) => [Number(climate.id), climate]))

  const allVersions = farmIds.size
    ? await FarmConfigVersion.findAll({
        where: { farmId: { [Op.in]: [...farmIds] } },
        attributes: ['id', 'farmId', 'versionNo', 'status'],
      })
    : []
  const latestByFarm = new Map()
  allVersions.forEach((version) => {
    const current = latestByFarm.get(Number(version.farmId))
    if (
      !current ||
      Number(version.versionNo) > Number(current.versionNo) ||
      (Number(version.versionNo) === Number(current.versionNo) &&
        Number(version.id) > Number(current.id))
    ) {
      latestByFarm.set(Number(version.farmId), version)
    }
  })

  const versionRegionCounts = new Map()
  if (versions.length > 0) {
    const rows = await FarmConfigRegion.findAll({
      attributes: ['configVersionId', [fn('COUNT', col('id')), 'count']],
      where: { configVersionId: { [Op.in]: versions.map((version) => version.id) } },
      group: ['configVersionId'],
      raw: true,
    })
    rows.forEach((row) => versionRegionCounts.set(Number(row.configVersionId), Number(row.count)))
  }
  const farmRegionCounts = new Map()
  if (farmIds.size > 0) {
    const rows = await FarmRegion.findAll({
      attributes: ['farmId', [fn('COUNT', col('id')), 'count']],
      where: { farmId: { [Op.in]: [...farmIds] } },
      group: ['farmId'],
      raw: true,
    })
    rows.forEach((row) => farmRegionCounts.set(Number(row.farmId), Number(row.count)))
  }
  const farmRegionRows = farmIds.size
    ? await FarmRegion.findAll({
        where: { farmId: { [Op.in]: [...farmIds] }, status: 'active' },
        attributes: ['id', 'farmId', 'cropId', 'displayName', 'area', 'plantingMethod', 'status'],
        order: [
          ['id', 'ASC'],
        ],
      })
    : []
  const cropIds = [
    ...new Set(
      farmRegionRows
        .map((row) => row.cropId)
        .filter((id) => id !== null && id !== undefined)
        .map(Number),
    ),
  ]
  const cropRows = cropIds.length
    ? await Crop.findAll({
        where: { id: { [Op.in]: cropIds } },
        attributes: ['id', 'name', 'variety'],
      })
    : []
  const cropMap = new Map(cropRows.map((row) => [Number(row.id), row]))
  const planRegionsByFarm = new Map()
  for (const row of farmRegionRows) {
    const farmKey = Number(row.farmId)
    if (!planRegionsByFarm.has(farmKey)) planRegionsByFarm.set(farmKey, [])
    const crop = cropMap.get(Number(row.cropId)) || null
    planRegionsByFarm.get(farmKey).push({
      id: Number(row.id),
      cropId: row.cropId == null ? null : Number(row.cropId),
      cropName: crop?.name || null,
      variety: crop?.variety || null,
      displayName: row.displayName,
      area: toNumberOrNull(row.area),
      plantingMethod: row.plantingMethod || null,
      plantingMethodLabel: row.plantingMethod
        ? PLANTING_METHOD_LABELS[row.plantingMethod] || row.plantingMethod
        : null,
      status: row.status,
    })
  }

  const targetMap = new Map()
  const farmSummaryCache = new Map()

  function summarizeFarm(farm) {
    if (!farm) return null
    const key = Number(farm.id)
    if (farmSummaryCache.has(key)) return farmSummaryCache.get(key)
    const owner = users.get(Number(farm.ownerUserId)) || null
    const climate = climateMap.get(Number(farm.climateLocationId)) || null
    const latest = latestByFarm.get(key) || null
    const summary = {
      id: farm.id,
      name: farm.name,
      ownerUserId: farm.ownerUserId,
      ownerName: owner?.realName || owner?.username || null,
      ownerRealName: owner?.realName || null,
      owner: serializeUserBrief(owner),
      status: farm.status,
      approvalStatus: farm.approvalStatus,
      climateLocationId: farm.climateLocationId ?? null,
      climateName: climate?.name || null,
      climateLocationName: climate?.name || null,
      description: farm.description ?? null,
      totalArea: toNumberOrNull(farm.totalArea),
      activeConfigVersionId: farm.activeConfigVersionId ?? null,
      latestVersionStatus: latest?.status ?? null,
      regionsCount: farmRegionCounts.get(key) ?? 0,
      regions: planRegionsByFarm.get(key) || [],
      createdAt: toZonedIsoString(farm.createdAt),
      updatedAt: toZonedIsoString(farm.updatedAt),
    }
    farmSummaryCache.set(key, summary)
    return summary
  }

  farmIds.forEach((farmId) => {
    targetMap.set(`farm:${farmId}`, summarizeFarm(farmMap.get(farmId)))
  })
  versions.forEach((version) => {
    const farm = farmMap.get(Number(version.farmId)) || null
    const climate =
      climateMap.get(Number(version.climateLocationId ?? farm?.climateLocationId)) || null
    targetMap.set(`farm_config_version:${version.id}`, {
      id: version.id,
      farmId: version.farmId,
      farmName: farm?.name || null,
      versionNo: version.versionNo,
      status: version.status,
      active: Boolean(farm && Number(farm.activeConfigVersionId) === Number(version.id)),
      isActive: Boolean(farm && Number(farm.activeConfigVersionId) === Number(version.id)),
      climateLocationId: version.climateLocationId ?? farm?.climateLocationId ?? null,
      climateName: climate?.name || null,
      climateLocationName: climate?.name || null,
      description: version.referenceVersion ?? null,
      regionCount: versionRegionCounts.get(Number(version.id)) ?? 0,
      referenceVersion: version.referenceVersion ?? null,
      createdBy: version.createdBy ?? null,
      submittedBy: version.submittedBy ?? null,
      submittedAt: toZonedIsoString(version.submittedAt),
      reviewedBy: version.reviewedBy ?? null,
      reviewedAt: toZonedIsoString(version.reviewedAt),
      reviewComment: version.reviewComment ?? null,
      createdAt: toZonedIsoString(version.createdAt),
      updatedAt: toZonedIsoString(version.updatedAt),
    })
  })
  reports.forEach((report) => {
    const farm = farmMap.get(Number(report.farmId)) || null
    targetMap.set(`simulation_report:${report.id}`, {
      id: report.id,
      runId: report.runId,
      reportNo: report.reportNo,
      farmId: report.farmId,
      farmName: farm?.name || null,
      status: report.status,
      summary: report.summary ?? null,
      totalExpectedYield: toNumberOrNull(report.totalExpectedYield),
      totalAdjustedYield: toNumberOrNull(report.totalAdjustedYield),
      submittedBy: report.submittedBy ?? null,
      submittedAt: toZonedIsoString(report.submittedAt),
      reviewedBy: report.reviewedBy ?? null,
      reviewedAt: toZonedIsoString(report.reviewedAt),
      reviewComment: report.reviewComment ?? null,
      createdAt: toZonedIsoString(report.createdAt),
      updatedAt: toZonedIsoString(report.updatedAt),
      // 报告审核统一委托报告模块处理，审批中心此处仅展示摘要。
      reviewEndpoint: `/api/simulation-reports/${report.id}/review`,
    })
  })

  return { users, farms, farmMap, targetMap, summarizeFarm }
}

function composeApprovalItems(approvals, context) {
  const userMap = context.users
  return approvals.map((approval) => {
    const plain = approval.toJSON ? approval.toJSON() : approval
    const targetKey = `${plain.targetType}:${Number(plain.targetId)}`
    const target = context.targetMap.get(targetKey) || null
    const farmId = plain.farmId ?? (plain.targetType === 'farm' ? plain.targetId : target?.farmId) ?? null
    const farm = farmId ? context.targetMap.get(`farm:${Number(farmId)}`) : null
    const submitter = serializeUserBrief(userMap.get(Number(plain.submittedBy)))
    const reviewer = plain.reviewedBy
      ? serializeUserBrief(userMap.get(Number(plain.reviewedBy)))
      : null
    const submitterName = submitter?.realName || submitter?.username || null
    const reviewerName = reviewer?.realName || reviewer?.username || null
    const farmName = farm?.name || target?.farmName || (plain.targetType === 'farm' ? target?.name : null) || null
    return {
      id: plain.id,
      requestType: plain.requestType,
      requestTypeLabel: REQUEST_TYPE_LABELS[plain.requestType] || plain.requestType,
      targetType: plain.targetType,
      targetId: plain.targetId,
      farmId: plain.farmId ?? null,
      farmName,
      reportNo: target?.reportNo ?? null,
      status: plain.status,
      statusLabel: APPROVAL_STATUS_LABELS[plain.status] || plain.status,
      submittedBy: plain.submittedBy,
      submittedByUser: submitter,
      submittedByName: submitterName,
      submitterName,
      submittedAt: toZonedIsoString(plain.submittedAt),
      reviewedBy: plain.reviewedBy ?? null,
      reviewedByUser: reviewer,
      reviewedByName: reviewerName,
      reviewerName,
      reviewedAt: toZonedIsoString(plain.reviewedAt),
      comment: plain.comment ?? null,
      fingerprint: plain.fingerprint ?? null,
      createdAt: toZonedIsoString(plain.createdAt),
      updatedAt: toZonedIsoString(plain.updatedAt),
      farm: farm
        ? {
            id: farm.id,
            name: farm.name,
            ownerUserId: farm.ownerUserId,
            ownerName: farm.ownerName,
            status: farm.status,
            approvalStatus: farm.approvalStatus,
          }
        : null,
      target,
      regions: target?.regions || farm?.regions || [],
    }
  })
}

// ---------------------------------------------------------------------------
// 查询：列表与详情
// ---------------------------------------------------------------------------

async function buildApprovalCounts() {
  const [statusRows, pendingTypeRows] = await Promise.all([
    ApprovalRequest.findAll({
      attributes: ['status', [fn('COUNT', col('id')), 'count']],
      group: ['status'],
      raw: true,
    }),
    ApprovalRequest.findAll({
      attributes: ['requestType', [fn('COUNT', col('id')), 'count']],
      where: { status: 'pending' },
      group: ['requestType'],
      raw: true,
    }),
  ])
  const byStatus = { pending: 0, approved: 0, rejected: 0, voided: 0 }
  statusRows.forEach((row) => {
    byStatus[row.status] = Number(row.count)
  })
  const pendingByType = {
    farm_application: 0,
    farm_config: 0,
    simulation_approval: 0,
    report_review: 0,
  }
  pendingTypeRows.forEach((row) => {
    pendingByType[row.requestType] = Number(row.count)
  })
  return {
    ...byStatus,
    total: byStatus.pending + byStatus.approved + byStatus.rejected + byStatus.voided,
    pendingByType,
    // 前端审批卡片按 requestType 直接读取待办数，同时提供 pending_ 前缀兼容键。
    farm_application: pendingByType.farm_application,
    farm_config: pendingByType.farm_config,
    simulation_approval: pendingByType.simulation_approval,
    report_review: pendingByType.report_review,
    pending_farm_application: pendingByType.farm_application,
    pending_farm_config: pendingByType.farm_config,
    pending_simulation_approval: pendingByType.simulation_approval,
    pending_report_review: pendingByType.report_review,
  }
}

async function listApprovals(user, query = {}) {
  farmConfigService.ensureAdminRole(user, '仅管理员可访问审批中心')
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.requestType) {
    if (!APPROVAL_REQUEST_TYPES.includes(query.requestType)) {
      throw badRequest('审批类型不正确')
    }
    where.requestType = query.requestType
  } else {
    // 2.1 起审批中心不再产生配置版本审批待办；历史 farm_config 记录仅供审计追溯，
    // 默认列表不再展示，显式按 requestType 查询时仍可访问。
    where.requestType = { [Op.ne]: 'farm_config' }
  }
  if (query.status) {
    if (!APPROVAL_STATUSES.includes(query.status)) {
      throw badRequest('审批状态不正确')
    }
    where.status = query.status
  }
  if (query.targetType) {
    if (!APPROVAL_TARGET_TYPES.includes(query.targetType)) {
      throw badRequest('审批目标类型不正确')
    }
    where.targetType = query.targetType
  }
  if (query.farmId) where.farmId = normalizePositiveId(query.farmId, '农场ID')
  if (query.submittedBy) {
    where.submittedBy = normalizePositiveId(query.submittedBy, '申请人ID')
  }
  const farmName = normalizeOptionalString(query.farmName || query.keyword)
  if (farmName) {
    const matchedFarms = await Farm.findAll({
      where: { name: { [Op.like]: `%${farmName}%` } },
      attributes: ['id'],
    })
    const ids = matchedFarms.map((farm) => farm.id)
    if (ids.length === 0 || (where.farmId !== undefined && !ids.includes(Number(where.farmId)))) {
      const counts = await buildApprovalCounts()
      return { list: [], total: 0, page, pageSize, counts }
    }
    where.farmId = { [Op.in]: ids }
  }
  const { start, end } = parseOptionalTimeRange(query)
  if (start || end) {
    where.submittedAt = {}
    if (start) where.submittedAt[Op.gte] = start
    if (end) where.submittedAt[Op.lt] = end
  }

  const result = await ApprovalRequest.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['submittedAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  const approvals = result.rows
  const context = await buildTargetContext(approvals)
  // submitter/reviewer 可能不在 owner 集合中，补充加载。
  const extraUserIds = approvals.flatMap((approval) => [
    approval.submittedBy,
    approval.reviewedBy,
  ])
  if (extraUserIds.length > 0) {
    const extraUsers = await loadUsersMap(extraUserIds)
    extraUsers.forEach((value, key) => context.users.set(key, value))
  }
  const list = composeApprovalItems(approvals, context)
  const counts = await buildApprovalCounts()
  return { list, total: result.count, page, pageSize, counts }
}

async function getApprovalDetail(approvalIdInput, user) {
  farmConfigService.ensureAdminRole(user, '仅管理员可访问审批中心')
  const approvalId = normalizePositiveId(approvalIdInput, '审批ID')
  const approval = await ApprovalRequest.findByPk(approvalId)
  if (!approval) throw new AppError(40401, '审批记录不存在', 404)

  const histories = await ApprovalRequest.findAll({
    where: { targetType: approval.targetType, targetId: approval.targetId },
    order: [
      ['submittedAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  const context = await buildTargetContext([...histories, approval])
  const historyUserIds = histories.flatMap((item) => [item.submittedBy, item.reviewedBy])
  const historyContext = {
    ...context,
    users: new Map(context.users),
  }
  if (historyUserIds.length > 0) {
    const extraUsers = await loadUsersMap(historyUserIds)
    extraUsers.forEach((value, key) => historyContext.users.set(key, value))
  }
  const [currentItem] = composeApprovalItems([approval], historyContext)
  const history = composeApprovalItems(histories, historyContext).map((item) => ({
    ...item,
    isCurrent: Number(item.id) === Number(approval.id),
  }))
  return {
    ...currentItem,
    history,
  }
}

// ---------------------------------------------------------------------------
// 审核
// ---------------------------------------------------------------------------

function normalizeReviewAction(payload = {}) {
  const raw = payload.action ?? payload.decision ?? payload.status
  if (raw === undefined || raw === null || raw === '') {
    throw badRequest('请提供审核动作（approve/reject/void）')
  }
  const key = String(raw).trim().toLowerCase()
  const action = REVIEW_ACTION_ALIASES[key]
  if (!action) throw badRequest('审核动作不正确')
  return action
}

function normalizeReviewComment(payload = {}) {
  const comment = normalizeOptionalString(
    payload.comment ?? payload.reason ?? payload.reviewComment,
  )
  if (comment && comment.length > 1000) throw badRequest('审核意见不能超过1000个字符')
  return comment
}

async function createResultNotifications(recipients, payload, transaction) {
  const unique = [...new Set(recipients.filter(Boolean).map(Number))]
  if (unique.length === 0) return []
  return notificationService.createNotifications(
    unique.map((userId) => ({ ...payload, userId })),
    { transaction, emit: false },
  )
}

async function reviewFarmApplication(approval, farm, payload, action, comment, transaction, adminId) {
  if (action === 'void') {
    throw badRequest('农场申请审批仅支持通过或驳回')
  }
  if (!['pending'].includes(farm.approvalStatus)) {
    throw conflict('目标农场当前状态不可审批', {
      approvalStatus: farm.approvalStatus,
      approvalId: approval.id,
    })
  }

  if (action === 'approve') {
    if (!normalizeRequiredString(farm.name)) {
      throw badRequest('农场名称不能为空')
    }
    let targetOwnerId = farm.ownerUserId
    if (payload.ownerUserId !== undefined && payload.ownerUserId !== null) {
      targetOwnerId = normalizePositiveId(payload.ownerUserId, '负责人ID')
      await farmService.assertActiveNormalUser(targetOwnerId, { transaction })
    } else {
      await farmService.assertActiveNormalUser(farm.ownerUserId, { transaction })
    }
    if (!farm.climateLocationId) {
      throw badRequest('农场缺少气候场景，无法通过审批')
    }
    await farmService.validateClimateForOwner(farm.climateLocationId, targetOwnerId, {
      transaction,
      requireActive: true,
    })
    if (Number(targetOwnerId) !== Number(farm.ownerUserId)) {
      const duplicate = await Farm.findOne({
        where: {
          ownerUserId: targetOwnerId,
          name: farm.name,
          id: { [Op.ne]: farm.id },
        },
        transaction,
      })
      if (duplicate) {
        throw conflict('该负责人名下已存在同名农场，无法改派', {
          ownerUserId: targetOwnerId,
          name: farm.name,
        })
      }
    }

    await farm.update(
      {
        approvalStatus: 'approved',
        ...(targetOwnerId !== Number(farm.ownerUserId)
          ? { ownerUserId: targetOwnerId }
          : {}),
      },
      { transaction },
    )
    // 审批通过后生成 v1 空草稿配置版本，供用户后续填写区域与阈值。
    await farmConfigService.createInitialConfigVersion(farm, {
      transaction,
      createdBy: approval.submittedBy,
    })
    await approval.update(
      {
        status: 'approved',
        reviewedBy: adminId,
        reviewedAt: new Date(),
        comment: comment ?? null,
      },
      { transaction },
    )
    const notifications = await createResultNotifications(
      [approval.submittedBy, farm.ownerUserId],
      {
        type: 'approval_result',
        title: '农场申请审核结果',
        content: truncateText(
          `农场「${farm.name}」的申请已通过，可继续完善区域与阈值配置。`,
          1000,
        ),
        targetType: 'farm',
        targetId: farm.id,
      },
      transaction,
    )
    return notifications
  }

  // reject
  if (!comment) throw badRequest('驳回必须填写原因')
  await farm.update({ approvalStatus: 'rejected' }, { transaction })
  await approval.update(
    {
      status: 'rejected',
      reviewedBy: adminId,
      reviewedAt: new Date(),
      comment,
    },
    { transaction },
  )
  return createResultNotifications(
    [approval.submittedBy, farm.ownerUserId],
    {
      type: 'approval_result',
      title: '农场申请审核结果',
      content: truncateText(
        `农场「${farm.name}」的申请被驳回，原因：${comment}。可修改后重新提交。`,
        1000,
      ),
      targetType: 'farm',
      targetId: farm.id,
    },
    transaction,
  )
}

async function reviewFarmConfig(approval, version, farm, action, comment, transaction, adminId) {
  if (action === 'void') {
    throw badRequest('配置版本审批仅支持通过或驳回')
  }
  if (version.status !== 'pending') {
    throw conflict('目标配置版本当前状态不可审批', {
      status: version.status,
      approvalId: approval.id,
    })
  }
  const latest = await farmConfigService.findLatestVersion(farm.id, {
    transaction,
    lock: true,
  })
  if (!latest || Number(latest.id) !== Number(version.id)) {
    throw conflict('目标配置版本不是最新版本，不可审批', {
      latestVersionId: latest?.id ?? null,
      latestVersionNo: latest?.versionNo ?? null,
      latestVersionStatus: latest?.status ?? null,
    })
  }

  if (action === 'approve') {
    await farmConfigService.approvePendingConfigVersion(version, farm, adminId, {
      transaction,
      comment: comment ?? null,
    })
    await approval.update(
      {
        status: 'approved',
        reviewedBy: adminId,
        reviewedAt: new Date(),
        comment: comment ?? null,
      },
      { transaction },
    )
    return createResultNotifications(
      [approval.submittedBy, farm.ownerUserId],
      {
        type: 'approval_result',
        title: '配置版本审核结果',
        content: truncateText(
          `农场「${farm.name}」的配置版本 v${version.versionNo} 已通过并生效，可开始模拟运行。`,
          1000,
        ),
        targetType: 'farm_config_version',
        targetId: version.id,
      },
      transaction,
    )
  }

  // reject
  if (!comment) throw badRequest('驳回必须填写原因')
  await farmConfigService.rejectPendingConfigVersion(version, adminId, {
    transaction,
    comment,
  })
  await approval.update(
    {
      status: 'rejected',
      reviewedBy: adminId,
      reviewedAt: new Date(),
      comment,
    },
    { transaction },
  )
  return createResultNotifications(
    [approval.submittedBy, farm.ownerUserId],
    {
      type: 'approval_result',
      title: '配置版本审核结果',
      content: truncateText(
        `农场「${farm.name}」的配置版本 v${version.versionNo} 被驳回，原因：${comment}。可修改后重新提交。`,
        1000,
      ),
      targetType: 'farm_config_version',
      targetId: version.id,
    },
    transaction,
  )
}

async function reviewSimulationApproval(
  approval,
  farm,
  payload,
  action,
  comment,
  transaction,
  adminId,
) {
  void payload
  if (action === 'void') {
    throw badRequest('模拟审批仅支持通过或驳回')
  }
  if (approval.status !== 'pending') {
    throw conflict('该模拟审批已处理', { status: approval.status })
  }
  if (action === 'approve') {
    const current = await simulationPlanService.getCurrentPlanFingerprint(farm.id, {
      transaction,
    })
    if (!approval.fingerprint || approval.fingerprint !== current.fingerprint) {
      throw conflict('区域种植方式或农场气候已变化，请提示申请人重新提交模拟审批', {
        approvalId: Number(approval.id),
      })
    }
    await approval.update(
      {
        status: 'approved',
        reviewedBy: adminId,
        reviewedAt: new Date(),
        comment: comment ?? null,
      },
      { transaction },
    )
    return createResultNotifications(
      [approval.submittedBy, farm.ownerUserId],
      {
        type: 'approval_result',
        title: '模拟前置审批已通过',
        content: truncateText(
          `农场「${farm.name}」的模拟前置审批已通过，可继续开始时间模拟。`,
          1000,
        ),
        targetType: 'farm',
        targetId: farm.id,
      },
      transaction,
    )
  }
  if (!comment) throw badRequest('驳回必须填写原因')
  await approval.update(
    {
      status: 'rejected',
      reviewedBy: adminId,
      reviewedAt: new Date(),
      comment,
    },
    { transaction },
  )
  return createResultNotifications(
    [approval.submittedBy, farm.ownerUserId],
    {
      type: 'approval_result',
      title: '模拟前置审批被驳回',
      content: truncateText(
        `农场「${farm.name}」的模拟前置审批被驳回，原因：${comment}。可修改区域种植方式后重新提交。`,
        1000,
      ),
      targetType: 'farm',
      targetId: farm.id,
    },
    transaction,
  )
}

async function reviewApproval(approvalIdInput, payload = {}, user) {
  farmConfigService.ensureAdminRole(user, '仅管理员可审核审批')
  const approvalId = normalizePositiveId(approvalIdInput, '审批ID')
  const adminId = actorUserId(user)

  const initial = await ApprovalRequest.findByPk(approvalId)
  if (!initial) throw new AppError(40401, '审批记录不存在', 404)
  if (initial.requestType === 'report_review') {
    // 报告审核由报告服务自行开启事务并同步审批记录、报告、自动采收和批次状态，
    // 因此必须在审批服务自己的事务之外调用。审核完成后返回统一审批对象。
    const simulationReportService = require('./simulationReportService')
    await simulationReportService.reviewReportByApprovalId(approvalId, payload, user, {
      ip: null,
    })
    return getApprovalDetail(approvalId, user)
  }
  if (EXPECTED_TARGET_TYPES[initial.requestType] !== initial.targetType) {
    throw conflict('审批类型与目标类型不匹配', {
      requestType: initial.requestType,
      targetType: initial.targetType,
    })
  }
  const action = normalizeReviewAction(payload)
  const comment = normalizeReviewComment(payload)
  if (action === 'reject' && !comment) throw badRequest('驳回必须填写原因')
  if (action === 'void' && !comment) throw badRequest('作废必须填写原因')

  let targetVersionId = null
  if (initial.requestType === 'farm_config') {
    const versionStub = await FarmConfigVersion.findByPk(initial.targetId)
    if (!versionStub) throw new AppError(40401, '目标配置版本不存在', 404)
    targetVersionId = versionStub.id
  }

  const outcome = await sequelize.transaction(async (transaction) => {
    let farm = null
    let version = null
    let approval = null
    let notifications = []

    if (initial.requestType === 'farm_application') {
      farm = await Farm.findByPk(initial.targetId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!farm) throw new AppError(40401, '目标农场不存在', 404)
      approval = await ApprovalRequest.findByPk(approvalId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!approval) throw new AppError(40401, '审批记录不存在', 404)
      if (approval.status !== 'pending') {
        throw conflict('该审批已处理', {
          status: approval.status,
          reviewedBy: approval.reviewedBy ?? null,
          reviewedAt: toZonedIsoString(approval.reviewedAt),
        })
      }
      if (
        approval.farmId != null &&
        Number(approval.farmId) !== Number(farm.id)
      ) {
        throw conflict('审批记录与目标农场不一致')
      }
      notifications = await reviewFarmApplication(
        approval,
        farm,
        payload,
        action,
        comment,
        transaction,
        adminId,
      )
      return { approval, notifications }
    }

    if (initial.requestType === 'simulation_approval') {
      farm = await Farm.findByPk(initial.targetId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!farm) throw new AppError(40401, '目标农场不存在', 404)
      approval = await ApprovalRequest.findByPk(approvalId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      })
      if (!approval) throw new AppError(40401, '审批记录不存在', 404)
      if (approval.status !== 'pending') {
        throw conflict('该审批已处理', {
          status: approval.status,
          reviewedBy: approval.reviewedBy ?? null,
          reviewedAt: toZonedIsoString(approval.reviewedAt),
        })
      }
      if (
        approval.farmId != null &&
        Number(approval.farmId) !== Number(farm.id)
      ) {
        throw conflict('审批记录与目标农场不一致')
      }
      notifications = await reviewSimulationApproval(
        approval,
        farm,
        payload,
        action,
        comment,
        transaction,
        adminId,
      )
      return { approval, notifications }
    }

    // farm_config
    const versionStub = await FarmConfigVersion.findByPk(targetVersionId, { transaction })
    if (!versionStub) throw new AppError(40401, '目标配置版本不存在', 404)
    farm = await Farm.findByPk(versionStub.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '目标配置版本或农场不存在', 404)
    version = await FarmConfigVersion.findByPk(targetVersionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!version) throw new AppError(40401, '目标配置版本不存在', 404)
    if (Number(version.farmId) !== Number(farm.id)) {
      throw conflict('审批记录与目标配置版本不一致')
    }
    approval = await ApprovalRequest.findByPk(approvalId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!approval) throw new AppError(40401, '审批记录不存在', 404)
    if (approval.status !== 'pending') {
      throw conflict('该审批已处理', {
        status: approval.status,
        reviewedBy: approval.reviewedBy ?? null,
        reviewedAt: toZonedIsoString(approval.reviewedAt),
      })
    }
    if (
      approval.farmId != null &&
      Number(approval.farmId) !== Number(farm.id)
    ) {
      throw conflict('审批记录与目标配置版本不一致')
    }
    notifications = await reviewFarmConfig(
      approval,
      version,
      farm,
      action,
      comment,
      transaction,
      adminId,
    )
    return { approval, notifications }
  })

  emitNotificationRows(outcome.notifications)
  emitApprovalUpdate(outcome.approval, 'reviewed')
  return getApprovalDetail(approvalId, user)
}

module.exports = {
  createApprovalRequest,
  listApprovals,
  getApprovalDetail,
  reviewApproval,
  emitNotificationRows,
  emitApprovalUpdate,
  REQUEST_TYPE_LABELS,
  APPROVAL_STATUS_LABELS,
}

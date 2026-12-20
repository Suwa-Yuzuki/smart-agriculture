const { Op, fn, col } = require('sequelize')
const {
  sequelize,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  User,
  Role,
  ClimateLocation,
  ApprovalRequest,
} = require('../models')
const AppError = require('../utils/AppError')
const scopeService = require('./scopeService')
const farmConfigService = require('./farmConfigService')
const regionService = require('./regionService')
const notificationService = require('./notificationService')
const { parsePagination } = require('../utils/pagination')
const { toZonedIsoString } = require('../utils/datetime')
const { normalizeOptionalString, normalizeRequiredString } = require('../utils/validators')
const {
  FARM_STATUSES,
  FARM_APPROVAL_STATUSES,
  toNumberOrNull,
  roundArea,
  normalizeAreaValue,
} = require('../utils/farmConstants')

function badRequest(message, data = null) {
  return new AppError(40001, message, 400, data)
}

function conflict(message, data = null) {
  return new AppError(40901, message, 409, data)
}

function normalizeId(value, label) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`${label}格式不正确`)
  return id
}

/**
 * 校验“已启用普通用户”：账号启用且不具有启用的 admin 角色。
 * 供农场负责人、审批改派负责人等场景复用。
 */
async function assertActiveNormalUser(userIdInput, options = {}) {
  const userId = normalizeId(userIdInput, '负责人ID')
  const user = await User.findByPk(userId, {
    include: [
      {
        model: Role,
        as: 'roles',
        attributes: ['id', 'code', 'status'],
        through: { attributes: [] },
      },
    ],
    transaction: options.transaction,
  })
  if (!user) throw badRequest('负责人不存在', { ownerUserId: userId })
  const activeRoles = (user.roles || []).filter(
    (role) => !role.status || role.status === 'active',
  )
  if (user.status !== 'active' || activeRoles.some((role) => role.code === 'admin')) {
    throw badRequest('负责人必须为已启用的普通用户', { ownerUserId: userId })
  }
  return user
}

/**
 * 农场气候场景必须对农场负责人可见；管理员也不能替用户选择其不可见的自定义场景。
 */
async function validateClimateForOwner(
  climateLocationId,
  ownerUserId,
  options = {},
) {
  const climateId = normalizeId(climateLocationId, '气候场景ID')
  const climate = await ClimateLocation.findByPk(climateId, {
    transaction: options.transaction,
  })
  if (!climate) throw new AppError(40401, '气候场景不存在', 404)
  const visible =
    Boolean(climate.isBuiltin) || Number(climate.ownerUserId) === Number(ownerUserId)
  if (!visible) {
    throw badRequest('所选气候场景对农场负责人不可见', { climateLocationId: climateId })
  }
  if (options.requireActive && climate.status !== 'active') {
    throw badRequest('所选气候场景已停用', { climateLocationId: climateId })
  }
  return climate
}

function climateBrief(climate) {
  if (!climate) return null
  return {
    id: climate.id,
    name: climate.name,
    isBuiltin: Boolean(climate.isBuiltin),
    status: climate.status,
    ownerUserId: climate.ownerUserId ?? null,
  }
}

function userBrief(user) {
  if (!user) return null
  return {
    id: user.id,
    username: user.username,
    realName: user.realName,
    phone: user.phone ?? null,
  }
}

function serializeFarmBase(farm) {
  return {
    id: farm.id,
    ownerUserId: farm.ownerUserId,
    name: farm.name,
    climateLocationId: farm.climateLocationId ?? null,
    totalArea: toNumberOrNull(farm.totalArea),
    contact: farm.contact ?? null,
    description: farm.description ?? null,
    status: farm.status,
    approvalStatus: farm.approvalStatus,
    activeConfigVersionId: farm.activeConfigVersionId ?? null,
    simulationCurrentDate: farm.simulationCurrentDate ?? null,
    createdBy: farm.createdBy ?? null,
    createdAt: toZonedIsoString(farm.createdAt),
    updatedAt: toZonedIsoString(farm.updatedAt),
  }
}

function serializeVersionBrief(version) {
  if (!version) return null
  return {
    id: version.id,
    versionNo: version.versionNo,
    status: version.status,
    referenceVersion: version.referenceVersion ?? null,
  }
}

function serializeLatestVersionBrief(version, farm) {
  if (!version) return null
  return {
    id: version.id,
    versionNo: version.versionNo,
    status: version.status,
    isActive: Boolean(farm && Number(farm.activeConfigVersionId) === Number(version.id)),
  }
}

async function composeFarmSummaries(farms, options = {}) {
  if (farms.length === 0) return []
  const farmIds = farms.map((farm) => farm.id)
  const ownerIds = farms.map((farm) => farm.ownerUserId)
  const climateIds = farms.map((farm) => farm.climateLocationId)
  const users = await User.findAll({
    where: { id: { [Op.in]: [...new Set(ownerIds.filter(Boolean))] } },
    attributes: ['id', 'username', 'realName', 'phone'],
    transaction: options.transaction,
  })
  const ownerMap = new Map(users.map((user) => [Number(user.id), user]))
  const climates = await ClimateLocation.findAll({
    where: { id: { [Op.in]: [...new Set(climateIds.filter(Boolean))] } },
    attributes: ['id', 'name', 'isBuiltin', 'status', 'ownerUserId'],
    transaction: options.transaction,
  })
  const climateMap = new Map(climates.map((climate) => [Number(climate.id), climate]))
  const versions = await FarmConfigVersion.findAll({
    where: { farmId: { [Op.in]: farmIds } },
    transaction: options.transaction,
  })
  const latestByFarm = new Map()
  const pendingByFarm = new Map()
  const versionById = new Map()
  versions.forEach((version) => {
    versionById.set(Number(version.id), version)
    const current = latestByFarm.get(Number(version.farmId))
    if (
      !current ||
      Number(version.versionNo) > Number(current.versionNo) ||
      (Number(version.versionNo) === Number(current.versionNo) &&
        Number(version.id) > Number(current.id))
    ) {
      latestByFarm.set(Number(version.farmId), version)
    }
    if (version.status === 'pending') {
      pendingByFarm.set(Number(version.farmId), version)
    }
  })
  const regions = await FarmRegion.findAll({
    where: { farmId: { [Op.in]: farmIds } },
    attributes: ['id', 'farmId', 'area', 'status'],
    transaction: options.transaction,
  })
  const regionStats = new Map()
  regions.forEach((region) => {
    const key = Number(region.farmId)
    if (!regionStats.has(key)) {
      regionStats.set(key, {
        regionsCount: 0,
        activeRegionsCount: 0,
        disabledRegionsCount: 0,
        usedArea: 0,
        activeUsedArea: 0,
        disabledUsedArea: 0,
      })
    }
    const stat = regionStats.get(key)
    const area = Number(region.area || 0)
    stat.regionsCount += 1
    stat.usedArea += area
    if (region.status === 'active') {
      stat.activeRegionsCount += 1
      stat.activeUsedArea += area
    } else {
      stat.disabledRegionsCount += 1
      stat.disabledUsedArea += area
    }
  })

  // 最近一次农场申请审批（farm_application），用于列表/详情展示驳回原因或审核意见。
  const farmApprovals = await ApprovalRequest.findAll({
    where: {
      requestType: 'farm_application',
      targetType: 'farm',
      targetId: { [Op.in]: farmIds },
    },
    attributes: [
      'id',
      'requestType',
      'targetType',
      'targetId',
      'status',
      'comment',
      'submittedBy',
      'submittedAt',
      'reviewedBy',
      'reviewedAt',
    ],
    order: [
      ['submittedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction: options.transaction,
  })
  const latestApprovalByFarm = new Map()
  farmApprovals.forEach((approval) => {
    const key = Number(approval.targetId)
    if (!latestApprovalByFarm.has(key)) latestApprovalByFarm.set(key, approval)
  })

  return farms.map((farm) => {
    const owner = ownerMap.get(Number(farm.ownerUserId)) || null
    const climate = climateMap.get(Number(farm.climateLocationId)) || null
    const latest = latestByFarm.get(Number(farm.id)) || null
    const active = versionById.get(Number(farm.activeConfigVersionId)) || null
    const hasPendingVersion = pendingByFarm.has(Number(farm.id))
    const latestApprovalRow = latestApprovalByFarm.get(Number(farm.id)) || null
    const latestApprovalComment = latestApprovalRow?.comment ?? null
    const latestApprovalStatus = latestApprovalRow?.status ?? farm.approvalStatus ?? null
    const farmIsRejected =
      farm.approvalStatus === 'rejected' || latestApprovalRow?.status === 'rejected'
    const rejectReason = farmIsRejected ? latestApprovalComment : null
    const latestApproval = latestApprovalRow
      ? {
          id: latestApprovalRow.id,
          status: latestApprovalRow.status,
          comment: latestApprovalComment,
          submittedBy: latestApprovalRow.submittedBy ?? null,
          submittedAt: toZonedIsoString(latestApprovalRow.submittedAt),
          reviewedBy: latestApprovalRow.reviewedBy ?? null,
          reviewedAt: toZonedIsoString(latestApprovalRow.reviewedAt),
        }
      : null
    const stat = regionStats.get(Number(farm.id)) || {
      regionsCount: 0,
      activeRegionsCount: 0,
      disabledRegionsCount: 0,
      usedArea: 0,
      activeUsedArea: 0,
      disabledUsedArea: 0,
    }
    const totalArea = toNumberOrNull(farm.totalArea) || 0
    const usedArea = roundArea(stat.usedArea)
    const activeUsedArea = roundArea(stat.activeUsedArea)
    const remainingArea = Math.max(0, roundArea(totalArea - usedArea))
    const activeRemainingArea = Math.max(0, roundArea(totalArea - activeUsedArea))
    return {
      ...serializeFarmBase(farm),
      latestApproval,
      latestApprovalId: latestApprovalRow?.id ?? null,
      latestApprovalStatus,
      latestApprovalComment,
      reviewComment: latestApprovalComment,
      rejectReason,
      rejectionReason: rejectReason,
      latestRejectionReason: rejectReason,
      owner: userBrief(owner),
      ownerName: owner?.realName || owner?.username || null,
      ownerRealName: owner?.realName || null,
      climate: climateBrief(climate),
      climateLocation: climateBrief(climate),
      climateName: climate?.name || null,
      climateLocationName: climate?.name || null,
      latestVersionStatus: latest?.status ?? null,
      latestConfigVersion: serializeLatestVersionBrief(latest, farm),
      activeConfigVersion: serializeVersionBrief(active),
      hasPendingVersion,
      latestVersionId: latest?.id ?? null,
      regionsCount: stat.regionsCount,
      activeRegionsCount: stat.activeRegionsCount,
      disabledRegionsCount: stat.disabledRegionsCount,
      usedArea,
      activeUsedArea,
      remainingArea,
      availableArea: {
        totalArea: roundArea(totalArea),
        // 设计 3.8/6.2：usedArea 包含停用区域，删除后才释放。
        usedArea,
        remainingArea,
        activeUsedArea,
        activeRemainingArea,
        regionsCount: stat.regionsCount,
        activeRegionsCount: stat.activeRegionsCount,
        disabledRegionsCount: stat.disabledRegionsCount,
        hasPendingVersion,
      },
    }
  })
}

async function getFarmSummaryById(farmId, user) {
  const farm = await scopeService.getScopedFarm(farmId, user)
  const [summary] = await composeFarmSummaries([farm])
  return summary
}

async function listFarms(user, query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = { ...scopeService.farmScopeWhere(user) }
  const nameFilter = normalizeOptionalString(query.name || query.keyword)
  if (nameFilter) where.name = { [Op.like]: `%${nameFilter}%` }
  if (query.approvalStatus) {
    if (!FARM_APPROVAL_STATUSES.includes(query.approvalStatus)) {
      throw badRequest('审批状态不正确')
    }
    where.approvalStatus = query.approvalStatus
  }
  if (query.status) {
    if (!FARM_STATUSES.includes(query.status)) throw badRequest('农场状态不正确')
    where.status = query.status
  }
  if (query.climateLocationId) {
    where.climateLocationId = normalizeId(query.climateLocationId, '气候场景ID')
  }
  if (query.ownerUserId) {
    const ownerUserId = normalizeId(query.ownerUserId, '负责人ID')
    if (where.ownerUserId !== undefined) {
      if (Number(where.ownerUserId) !== Number(ownerUserId)) {
        return { list: [], total: 0, page, pageSize }
      }
    } else {
      where.ownerUserId = ownerUserId
    }
  }

  const result = await Farm.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  const list = await composeFarmSummaries(result.rows)
  return { list, total: result.count, page, pageSize }
}

async function getFarmDetail(farmId, user) {
  const farm = await scopeService.getScopedFarm(farmId, user)
  const [summary] = await composeFarmSummaries([farm])
  const regionList = await regionService.listRegionsForFarm(farm.id, { farm })
  const versions = await FarmConfigVersion.findAll({
    where: { farmId: farm.id },
    order: [
      ['versionNo', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  let configVersions = []
  if (versions.length > 0) {
    const userMap = await farmConfigService.loadUsersMap(
      versions.flatMap((version) => [
        version.createdBy,
        version.submittedBy,
        version.reviewedBy,
      ]),
    )
    const climateMap = await farmConfigService.loadClimatesMap(
      versions.map((version) => version.climateLocationId),
    )
    const regionCountRows = await FarmConfigRegion.findAll({
      attributes: ['configVersionId', [fn('COUNT', col('id')), 'count']],
      where: { configVersionId: { [Op.in]: versions.map((version) => version.id) } },
      group: ['configVersionId'],
      raw: true,
    })
    const regionCounts = new Map(
      regionCountRows.map((row) => [Number(row.configVersionId), Number(row.count)]),
    )
    const latest = versions[0]
    configVersions = versions.map((version) =>
      farmConfigService.serializeVersionSummary(version, farm, {
        userMap,
        climateMap,
        latestVersion: latest,
        regionCount: regionCounts.get(Number(version.id)) ?? 0,
      }),
    )
  }
  return {
    ...summary,
    regions: regionList,
    configVersions,
  }
}

async function createFarm(payload = {}, user) {
  const actorId = farmConfigService.getActorId(user)
  const actorIsAdmin = farmConfigService.hasAdminRole(user)

  const name = normalizeRequiredString(payload.name)
  if (!name) throw badRequest('农场名称不能为空')
  if (name.length > 100) throw badRequest('农场名称不能超过100个字符')

  let ownerUserId = actorId
  if (payload.ownerUserId !== undefined && payload.ownerUserId !== null && payload.ownerUserId !== '') {
    const requestedOwner = normalizeId(payload.ownerUserId, '负责人ID')
    if (!actorIsAdmin && requestedOwner !== Number(actorId)) {
      throw new AppError(40301, '只有管理员可以指定其他用户为农场负责人', 403)
    }
    ownerUserId = requestedOwner
  } else if (actorIsAdmin) {
    throw badRequest('管理员创建农场申请时必须指定已启用的普通用户作为负责人')
  }

  const owner = await assertActiveNormalUser(ownerUserId)
  const climateLocationId = normalizeId(payload.climateLocationId, '气候场景ID')
  await validateClimateForOwner(climateLocationId, ownerUserId, { requireActive: true })
  const totalArea = normalizeAreaValue(payload.totalArea, '农场总面积')
  const contactInput = normalizeOptionalString(payload.contact)
  const contact = contactInput === null ? owner.phone ?? null : contactInput
  if (contact && contact.length > 50) throw badRequest('联系方式不能超过50个字符')
  const description = normalizeOptionalString(payload.description)
  if (description && description.length > 2000) throw badRequest('农场简介不能超过2000个字符')

  const farmId = await sequelize.transaction(async (transaction) => {
    const duplicate = await Farm.findOne({
      where: { ownerUserId, name },
      transaction,
    })
    if (duplicate) {
      throw conflict('该负责人名下已存在同名农场', { ownerUserId, name })
    }
    const farm = await Farm.create(
      {
        ownerUserId,
        name,
        climateLocationId,
        totalArea,
        contact: contact || null,
        description,
        status: 'active',
        approvalStatus: 'draft',
        activeConfigVersionId: null,
        simulationCurrentDate: null,
        createdBy: actorId,
      },
      { transaction },
    )
    // 设计 3.7 / 6.1：创建申请时不创建区域、批次或配置版本。
    return farm.id
  })
  // 返回与详情一致的字段（regions/configVersions 为空数组），便于前端直接进入详情页。
  return getFarmDetail(farmId, user)
}

async function updateFarm(farmIdInput, payload = {}, user) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const actorId = farmConfigService.getActorId(user)
  const actorIsAdmin = farmConfigService.hasAdminRole(user)

  await sequelize.transaction(async (transaction) => {
    const farm = await Farm.findByPk(farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该农场')
    if (farm.approvalStatus === 'pending') {
      throw conflict('农场申请待审批期间不可修改', { approvalStatus: farm.approvalStatus })
    }

    const updates = {}
    let ownerChanged = false
    let targetOwnerId = farm.ownerUserId
    let targetName = farm.name
    let targetClimateId = farm.climateLocationId ?? null
    let climateProvided = false
    let configAffecting = false

    if (payload.name !== undefined) {
      const name = normalizeRequiredString(payload.name)
      if (!name) throw badRequest('农场名称不能为空')
      if (name.length > 100) throw badRequest('农场名称不能超过100个字符')
      if (name !== farm.name) {
        updates.name = name
        targetName = name
        configAffecting = true
      }
    }
    if (payload.ownerUserId !== undefined && payload.ownerUserId !== null) {
      const requestedOwner = normalizeId(payload.ownerUserId, '负责人ID')
      if (requestedOwner !== Number(farm.ownerUserId)) {
        if (!actorIsAdmin) {
          throw new AppError(40301, '只有管理员可以调整农场负责人', 403)
        }
        updates.ownerUserId = requestedOwner
        targetOwnerId = requestedOwner
        ownerChanged = true
        configAffecting = true
      }
    }
    if (payload.climateLocationId !== undefined && payload.climateLocationId !== null) {
      const climateId = normalizeId(payload.climateLocationId, '气候场景ID')
      climateProvided = true
      if (climateId !== Number(farm.climateLocationId)) {
        updates.climateLocationId = climateId
        configAffecting = true
      }
      targetClimateId = climateId
    }
    if (payload.totalArea !== undefined) {
      const totalArea = normalizeAreaValue(payload.totalArea, '农场总面积')
      if (totalArea !== toNumberOrNull(farm.totalArea)) {
        const usedArea = toNumberOrNull(
          await FarmRegion.sum('area', { where: { farmId: farm.id }, transaction }),
        ) || 0
        if (totalArea + 1e-6 < usedArea) {
          throw badRequest(`农场总面积不能小于区域面积合计（${roundArea(usedArea)} 亩）`, {
            usedArea: roundArea(usedArea),
          })
        }
        updates.totalArea = totalArea
        configAffecting = true
      }
    }
    if (payload.contact !== undefined) {
      const contact = normalizeOptionalString(payload.contact)
      if (contact && contact.length > 50) throw badRequest('联系方式不能超过50个字符')
      if (contact !== (farm.contact ?? null)) updates.contact = contact
    }
    if (payload.description !== undefined) {
      const description = normalizeOptionalString(payload.description)
      if (description && description.length > 2000) {
        throw badRequest('农场简介不能超过2000个字符')
      }
      if (description !== (farm.description ?? null)) updates.description = description
    }
    // 农场编辑表单会一并携带 status；状态变更只允许管理员（也可使用 PATCH /farms/:id/status）。
    if (payload.status !== undefined && payload.status !== null) {
      if (!FARM_STATUSES.includes(payload.status)) throw badRequest('农场状态不正确')
      if (payload.status !== farm.status) {
        if (!actorIsAdmin) {
          throw new AppError(40301, '只有管理员可以启用或停用农场', 403)
        }
        updates.status = payload.status
      }
    }

    if (Object.keys(updates).length === 0) {
      throw badRequest('请提供需要修改的字段')
    }

    if (farm.status === 'disabled' && configAffecting) {
      throw conflict('农场已停用，启用后才能修改名称、负责人、气候或面积', {
        status: farm.status,
      })
    }

    if (ownerChanged) {
      await assertActiveNormalUser(targetOwnerId, { transaction })
    }

    if (climateProvided) {
      await validateClimateForOwner(targetClimateId, targetOwnerId, {
        transaction,
        requireActive: true,
      })
    } else if (ownerChanged && targetClimateId) {
      await validateClimateForOwner(targetClimateId, targetOwnerId, { transaction })
    }

    if (updates.name !== undefined || updates.ownerUserId !== undefined) {
      const duplicate = await Farm.findOne({
        where: {
          ownerUserId: targetOwnerId,
          name: targetName,
          id: { [Op.ne]: farm.id },
        },
        transaction,
      })
      if (duplicate) {
        throw conflict('该负责人名下已存在同名农场', {
          ownerUserId: targetOwnerId,
          name: targetName,
        })
      }
    }

    const approved = farm.approvalStatus === 'approved'
    if (approved) {
      // 设计 6.2：最新配置版本 pending 时，农场资料整体锁定。
      await farmConfigService.assertNoPendingVersion(farm, { transaction })
    }

    let version = null
    let versionCreated = false
    if (approved && configAffecting) {
      const draftResult = await farmConfigService.getOrCreateDraftVersion(farm, user, {
        transaction,
      })
      version = draftResult.version
      versionCreated = draftResult.created
    }

    await farm.update(updates, { transaction })
    if (version) {
      const finalClimateId = targetClimateId ?? farm.climateLocationId ?? null
      if (Number(version.climateLocationId) !== Number(finalClimateId)) {
        await version.update({ climateLocationId: finalClimateId }, { transaction })
      }
      // 管理员直接修改且原先无 draft：按设计规则4自动生效；已有 draft 时保持草稿等待提交。
      if (actorIsAdmin && versionCreated) {
        await farmConfigService.finalizeAdminVersion(version, farm, user, {
          transaction,
          comment: '管理员修改农场资料，自动通过',
        })
      }
    }
  })

  return getFarmDetail(farmId, user)
}

async function updateFarmStatus(farmIdInput, status, user) {
  farmConfigService.ensureAdminRole(user, '仅管理员可以启用或停用农场')
  const farmId = normalizeId(farmIdInput, '农场ID')
  if (!FARM_STATUSES.includes(status)) throw badRequest('状态值不正确')
  const farm = await sequelize.transaction(async (transaction) => {
    const row = await Farm.findByPk(farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!row) throw new AppError(40401, '农场不存在', 404)
    if (row.status !== status) {
      await row.update({ status }, { transaction })
    }
    return row
  })
  const [summary] = await composeFarmSummaries([farm])
  return summary
}

async function submitFarm(farmIdInput, user) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const actorId = farmConfigService.getActorId(user)
  let approval = null
  const notificationRows = []

  await sequelize.transaction(async (transaction) => {
    const farm = await Farm.findByPk(farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该农场')
    if (farm.status !== 'active') {
      throw conflict('农场已停用，启用后才能提交申请', { status: farm.status })
    }
    if (!['draft', 'rejected'].includes(farm.approvalStatus)) {
      throw conflict('当前农场审批状态不可提交申请', { approvalStatus: farm.approvalStatus })
    }
    const pending = await ApprovalRequest.findOne({
      where: { targetType: 'farm', targetId: farm.id, status: 'pending' },
      transaction,
    })
    if (pending) {
      throw conflict('该农场已有待审批的申请', { approvalId: pending.id })
    }

    if (!normalizeRequiredString(farm.name)) {
      throw badRequest('农场名称不能为空')
    }
    await assertActiveNormalUser(farm.ownerUserId, { transaction })
    if (!farm.climateLocationId) {
      throw badRequest('农场尚未选择气候场景')
    }
    await validateClimateForOwner(farm.climateLocationId, farm.ownerUserId, {
      transaction,
      requireActive: true,
    })

    await farm.update({ approvalStatus: 'pending' }, { transaction })
    const approvalService = require('./approvalService')
    approval = await approvalService.createApprovalRequest({
      requestType: 'farm_application',
      targetType: 'farm',
      targetId: farm.id,
      farmId: farm.id,
      submittedBy: actorId,
      transaction,
    })
    const submitter = await User.findByPk(actorId, {
      attributes: ['id', 'realName', 'username'],
      transaction,
    })
    const rows = await notificationService.notifyAdmins(
      {
        type: 'approval_pending',
        title: '新的农场申请待审批',
        content: `用户「${submitter?.realName || submitter?.username || actorId}」提交了农场「${farm.name}」的申请，请及时审批。`,
        targetType: 'farm',
        targetId: farm.id,
      },
      { transaction, emit: false },
    )
    notificationRows.push(...rows)
  })

  const approvalService = require('./approvalService')
  if (approvalService.emitNotificationRows) approvalService.emitNotificationRows(notificationRows)
  if (approval) approvalService.emitApprovalUpdate(approval, 'created')

  const [summary] = await composeFarmSummaries([await Farm.findByPk(farmId)])
  return { ...summary, approvalId: approval?.id ?? null }
}

async function getAvailableArea(farmIdInput, user) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const farm = await scopeService.getScopedFarm(farmId, user)
  const regions = await FarmRegion.findAll({
    where: { farmId: farm.id },
    attributes: ['id', 'area', 'status'],
  })
  let usedArea = 0
  let activeUsedArea = 0
  let activeRegionsCount = 0
  const regionsCount = regions.length
  regions.forEach((region) => {
    const area = Number(region.area || 0)
    usedArea += area
    if (region.status === 'active') {
      activeUsedArea += area
      activeRegionsCount += 1
    }
  })
  usedArea = roundArea(usedArea)
  activeUsedArea = roundArea(activeUsedArea)
  const totalArea = toNumberOrNull(farm.totalArea) || 0
  const remainingArea = Math.max(0, roundArea(totalArea - usedArea))
  const activeRemainingArea = Math.max(0, roundArea(totalArea - activeUsedArea))
  const pendingVersion = await farmConfigService.findPendingVersion(farm.id)
  const latestVersion = await farmConfigService.findLatestVersion(farm.id)

  return {
    farmId: farm.id,
    totalArea: roundArea(totalArea),
    // usedArea 按设计包含停用区域；activeUsedArea 仅统计启用区域，供前端区分展示。
    usedArea,
    remainingArea,
    activeUsedArea,
    activeRemainingArea,
    regionsCount,
    activeRegionsCount,
    disabledRegionsCount: regionsCount - activeRegionsCount,
    hasPendingVersion: Boolean(pendingVersion),
    pendingVersionId: pendingVersion?.id ?? null,
    latestVersionId: latestVersion?.id ?? null,
    latestVersionStatus: latestVersion?.status ?? null,
    activeConfigVersionId: farm.activeConfigVersionId ?? null,
  }
}

module.exports = {
  assertActiveNormalUser,
  validateClimateForOwner,
  composeFarmSummaries,
  getFarmSummaryById,
  listFarms,
  getFarmDetail,
  createFarm,
  updateFarm,
  updateFarmStatus,
  submitFarm,
  getAvailableArea,
}

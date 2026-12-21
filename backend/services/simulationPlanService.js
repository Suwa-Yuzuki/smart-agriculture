'use strict'

/**
 * 2.1 模拟前置条件与“区域种植方式”审批服务。
 *
 * 2.1 取消配置版本审批后，区域完成种植方式选择，由农场负责人提交
 * “模拟前置审批”，管理员通过后才能开始时间模拟。审批记录保存在
 * approval_requests，request_type = simulation_approval，target_type = farm，
 * fingerprint 保存提交时的农场地块种植方案指纹。
 */

const crypto = require('node:crypto')
const { Op } = require('sequelize')
const {
  sequelize,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  SimulationDetector,
  PlantingBatch,
  SimulationRun,
  ApprovalRequest,
} = require('../models')
const AppError = require('../utils/AppError')
const scopeService = require('./scopeService')
const notificationService = require('./notificationService')
const { toZonedIsoString } = require('../utils/datetime')

const ACTIVE_RUN_STATUSES = ['running', 'paused']

function normalizeId(value, label) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return id
}

function roundArea(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.round((number + Number.EPSILON) * 100) / 100
}

function planFingerprint(farm, regions) {
  const payload = {
    farmId: Number(farm.id),
    climateLocationId:
      farm.climateLocationId === null || farm.climateLocationId === undefined
        ? null
        : Number(farm.climateLocationId),
    regions: regions
      .map((region) => ({
        id: Number(region.id),
        cropId: region.cropId === null || region.cropId === undefined ? null : Number(region.cropId),
        area: roundArea(region.area),
        plantingMethod: region.plantingMethod || null,
      }))
      .sort((left, right) => left.id - right.id),
  }
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

async function loadActiveRegions(farmId, options = {}) {
  return FarmRegion.findAll({
    where: { farmId, status: 'active' },
    order: [
      ['id', 'ASC'],
    ],
    transaction: options.transaction,
  })
}

async function loadCurrentConfigVersion(farm, options = {}) {
  if (farm.activeConfigVersionId) {
    const active = await FarmConfigVersion.findOne({
      where: { id: farm.activeConfigVersionId, farmId: farm.id },
      transaction: options.transaction,
    })
    if (active) return active
  }
  return FarmConfigVersion.findOne({
    where: { farmId: farm.id },
    order: [
      ['versionNo', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction: options.transaction,
  })
}

async function latestSimulationApproval(farmId, options = {}) {
  return ApprovalRequest.findOne({
    where: { farmId, requestType: 'simulation_approval' },
    order: [
      ['submittedAt', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction: options.transaction,
  })
}

function approvalStateOf(approval, fingerprint) {
  if (!approval) return 'none'
  const matches = Boolean(approval.fingerprint && approval.fingerprint === fingerprint)
  if (approval.status === 'voided') return 'voided'
  if (approval.status === 'rejected') return 'rejected'
  if (approval.status === 'pending') return matches ? 'pending' : 'stale'
  if (approval.status === 'approved') return matches ? 'approved' : 'stale'
  return 'none'
}

async function buildReadiness(farm, options = {}) {
  const transaction = options.transaction
  const [regions, version, activeRun, batches, approval] = await Promise.all([
    loadActiveRegions(farm.id, { transaction }),
    loadCurrentConfigVersion(farm, { transaction }),
    SimulationRun.findOne({
      where: { farmId: farm.id, status: { [Op.in]: ACTIVE_RUN_STATUSES } },
      order: [
        ['id', 'DESC'],
      ],
      transaction,
    }),
    PlantingBatch.findAll({
      where: { farmId: farm.id, growthStatus: { [Op.in]: ['planned', 'growing'] } },
      attributes: ['id'],
      transaction,
    }),
    latestSimulationApproval(farm.id, { transaction }),
  ])

  const [detectors, configRegions] = version
    ? await Promise.all([
        SimulationDetector.findAll({
          where: { configVersionId: version.id },
          order: [
            ['id', 'ASC'],
          ],
          transaction,
        }),
        FarmConfigRegion.findAll({
          where: { configVersionId: version.id },
          attributes: ['id', 'sourceRegionId'],
          transaction,
        }),
      ])
    : [[], []]
  const external = detectors.find((item) => item.detectorScope === 'external') || null
  const configRegionSourceMap = new Map(
    configRegions
      .filter((item) => item.sourceRegionId != null)
      .map((item) => [Number(item.id), Number(item.sourceRegionId)]),
  )
  const regionDetectorRows = detectors.filter(
    (item) => item.detectorScope === 'region' && item.status === 'active',
  )
  const regionDetectorSet = new Set(
    regionDetectorRows
      .filter((item) => item.configRegionId != null)
      .map((item) => configRegionSourceMap.get(Number(item.configRegionId)))
      .filter((id) => id != null),
  )
  const missingMethodRegions = regions
    .filter((region) => !region.cropId || !region.plantingMethod)
    .map((region) => region.displayName)
  const facilityRegions = regions.filter(
    (region) => region.plantingMethod && region.plantingMethod !== 'open_field',
  )
  const missingRegionDetectorRegions = facilityRegions
    .filter((region) => !regionDetectorSet.has(Number(region.id)))
    .map((region) => region.displayName)

  const fingerprint = planFingerprint(farm, regions)
  const approvalState = approvalStateOf(approval, fingerprint)
  const externalReady = Boolean(external && external.status === 'active')
  const activeBatchCount = batches.length
  const reasons = []

  if (farm.approvalStatus !== 'approved') {
    reasons.push('农场申请审批通过后才能开始模拟')
  }
  if (farm.status !== 'active') reasons.push('农场已停用，不能开始模拟')
  if (!version) {
    reasons.push('农场尚未建立唯一配置，请先完成配置')
  }
  if (regions.length === 0) {
    reasons.push('农场至少需要一个启用区域')
  }
  if (missingMethodRegions.length > 0) {
    reasons.push(`区域缺少作物或种植方式：${missingMethodRegions.join('、')}`)
  }
  if (!version) {
    // 没有配置时无法判断审批与侦测器，下面不再重复。
  } else if (approvalState === 'pending') {
    reasons.push('模拟前置审批正在等待管理员审核')
  } else if (approvalState === 'rejected') {
    reasons.push('模拟前置审批已被驳回，请修改后重新提交')
  } else if (approvalState === 'stale') {
    reasons.push('区域种植方式或农场气候已变化，请重新提交模拟前置审批')
  } else if (approvalState === 'voided') {
    reasons.push('模拟前置审批已作废，请重新提交')
  } else if (approvalState === 'none') {
    reasons.push('尚未提交模拟前置审批')
  }
  if (!externalReady) reasons.push('尚未配置外部气候（城市）侦测器')
  if (missingRegionDetectorRegions.length > 0) {
    reasons.push(
      `非露天区域尚未配置区域模拟侦测器：${missingRegionDetectorRegions.join('、')}`,
    )
  }
  if (activeRun) {
    reasons.push(
      `农场存在${activeRun.status === 'paused' ? '已暂停' : '运行中'}的模拟运行（#${activeRun.id}）`,
    )
  }
  if (activeBatchCount === 0) {
    reasons.push('农场至少需要一个计划中或生长中的批次')
  }

  const runCount = await SimulationRun.count({
    where: { farmId: farm.id },
    transaction,
  })
  const batchCountAll = await PlantingBatch.count({
    where: { farmId: farm.id },
    transaction,
  })
  const deleteBlockedReason =
    !version
      ? '当前农场没有可删除的配置'
      : farm.approvalStatus !== 'approved'
        ? '农场审批通过后才能维护配置'
        : farm.status !== 'active'
          ? '农场已停用，不能删除配置'
      : activeRun
        ? '存在进行中或已暂停的模拟运行，不能删除配置'
        : batchCountAll > 0
          ? '农场已创建种植批次，当前配置不可删除'
          : runCount > 0
            ? '农场已有模拟运行记录，当前配置不可删除'
            : null
  const canDeleteConfig = Boolean(version) && !deleteBlockedReason
  const canSubmitApproval = Boolean(
    version &&
      farm.status === 'active' &&
      farm.approvalStatus === 'approved' &&
      regions.length > 0 &&
      missingMethodRegions.length === 0 &&
      !activeRun &&
      !['pending', 'approved'].includes(approvalState),
  )

  return {
    farmId: Number(farm.id),
    ready: reasons.length === 0,
    reasons,
    configVersionId: version ? Number(version.id) : null,
    approval: approval
      ? {
          id: Number(approval.id),
          requestType: approval.requestType,
          status: approval.status,
          fingerprintValid: Boolean(approval.fingerprint && approval.fingerprint === fingerprint),
          submittedAt: toZonedIsoString(approval.submittedAt),
          reviewedAt: toZonedIsoString(approval.reviewedAt),
          comment: approval.comment ?? null,
        }
      : null,
    approvalState,
    detectors: {
      external: external
        ? {
            id: Number(external.id),
            detectorCode: external.detectorCode,
            name: external.name,
            status: external.status,
            detectorScope: external.detectorScope,
          }
        : null,
      externalReady,
      regionCount: regionDetectorSet.size,
      missingRegionDetectorRegions,
    },
    regions: {
      count: regions.length,
      missingMethodRegions,
      allHaveMethod: missingMethodRegions.length === 0,
    },
    canSubmitApproval,
    canDeleteConfig,
    deleteBlockedReason,
    activeBatchCount,
    activeRun: activeRun ? { id: Number(activeRun.id), status: activeRun.status } : null,
  }
}

async function getSimulationReadiness(farmIdInput, user) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const farm = await Farm.findByPk(farmId)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该农场')
  return buildReadiness(farm)
}

async function getCurrentPlanFingerprint(farmIdInput, options = {}) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const farm = options.farm || (await Farm.findByPk(farmId, { transaction: options.transaction }))
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  const regions = await loadActiveRegions(farmId, { transaction: options.transaction })
  return { farm, regions, fingerprint: planFingerprint(farm, regions) }
}

async function submitSimulationApproval(farmIdInput, user, options = {}) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const actorId = scopeService.userId(user) || user?.id
  const approval = await sequelize.transaction(async (transaction) => {
    const farm = await Farm.findByPk(farmId, { transaction, lock: transaction.LOCK.UPDATE })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权提交该农场的模拟审批')
    if (farm.approvalStatus !== 'approved') {
      throw new AppError(40901, '农场申请审批通过后才能提交模拟审批', 409)
    }
    if (farm.status !== 'active') {
      throw new AppError(40901, '农场已停用，不能提交模拟审批', 409)
    }
    const activeRun = await SimulationRun.findOne({
      where: { farmId: farm.id, status: { [Op.in]: ACTIVE_RUN_STATUSES } },
      attributes: ['id', 'status'],
      transaction,
    })
    if (activeRun) {
      throw new AppError(40901, '有进行中或已暂停的模拟运行时不能提交模拟审批', 409, {
        runId: Number(activeRun.id),
        runStatus: activeRun.status,
      })
    }
    const regions = await loadActiveRegions(farm.id, { transaction })
    if (regions.length === 0) {
      throw new AppError(40901, '请先新增区域并完成种植方式选择', 409)
    }
    const missing = regions.filter((region) => !region.cropId || !region.plantingMethod)
    if (missing.length > 0) {
      throw new AppError(
        40901,
        `区域缺少作物或种植方式：${missing.map((region) => region.displayName).join('、')}`,
        409,
      )
    }
    const version = await loadCurrentConfigVersion(farm, { transaction })
    if (!version) {
      throw new AppError(40901, '农场尚未建立唯一配置，不能提交模拟审批', 409)
    }
    const fingerprint = planFingerprint(farm, regions)
    const previous = await latestSimulationApproval(farm.id, { transaction })
    if (previous && previous.status === 'pending' && previous.fingerprint === fingerprint) {
      throw new AppError(40901, '模拟审批已在等待管理员审核', 409, {
        approvalId: Number(previous.id),
      })
    }
    if (previous && previous.status === 'approved' && previous.fingerprint === fingerprint) {
      return { approval: previous, alreadyApproved: true, farm, version }
    }
    await ApprovalRequest.update(
      {
        status: 'voided',
        reviewedBy: actorId,
        reviewedAt: new Date(),
        comment: '区域种植方案已变化，旧模拟审批自动作废',
      },
      {
        where: {
          farmId: farm.id,
          requestType: 'simulation_approval',
          status: 'pending',
        },
        transaction,
      },
    )
    const created = await ApprovalRequest.create(
      {
        requestType: 'simulation_approval',
        targetType: 'farm',
        targetId: farm.id,
        farmId: farm.id,
        submittedBy: actorId,
        submittedAt: new Date(),
        status: 'pending',
        fingerprint,
      },
      { transaction },
    )
    return { approval: created, alreadyApproved: false, farm, version }
  })

  if (!approval.alreadyApproved) {
    try {
      await notificationService.notifyAdmins({
        type: 'approval_pending',
        title: '模拟前置审批待审核',
        content: `农场「${approval.farm.name}」已提交区域种植方案，请审核通过后允许开始模拟。`,
        targetType: 'farm',
        targetId: Number(approval.farm.id),
      })
    } catch (error) {
      // 通知失败不阻断审批提交；审批记录已生成。
    }
  }

  return {
    submitted: !approval.alreadyApproved,
    alreadyApproved: approval.alreadyApproved,
    approvalId: Number(approval.approval.id),
    status: approval.alreadyApproved ? 'approved' : 'pending',
  }
}

module.exports = {
  buildReadiness,
  getSimulationReadiness,
  submitSimulationApproval,
  getCurrentPlanFingerprint,
  planFingerprint,
}

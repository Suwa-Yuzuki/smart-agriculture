const { Op, fn, col } = require('sequelize')
const {
  sequelize,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  SimulationConfigMetric,
  SimulationDetector,
  SimulationRun,
  PlantingBatch,
  ApprovalRequest,
  Crop,
  CropCondition,
  ClimateLocation,
  User,
} = require('../models')
const AppError = require('../utils/AppError')
const scopeService = require('./scopeService')
const configService = require('./configService')
const notificationService = require('./notificationService')
const { parsePagination } = require('../utils/pagination')
const { toZonedIsoString } = require('../utils/datetime')
const { normalizeOptionalString, normalizeRequiredString } = require('../utils/validators')
const {
  CONDITION_DEFINITIONS,
  CONDITION_MAP,
  CONFIG_VERSION_STATUSES,
  PLANTING_METHOD_LABELS,
  isControlledMethod,
  isMetricAvailable,
  toNumberOrNull,
} = require('../utils/farmConstants')

const { emitToAdmins, emitToUser } = require('../sockets')

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function getActorId(user) {
  return user?.user?.id ?? user?.id ?? null
}

function getUserRoles(user) {
  return user?.user?.roles || user?.roles || []
}

// 管理端直接配置语义只认内置 admin 角色；data:view-all 仅用于数据范围。
function hasAdminRole(user) {
  return getUserRoles(user).some(
    (role) => role.code === 'admin' && (!role.status || role.status === 'active'),
  )
}

function ensureAdminRole(user, message = '仅管理员可执行该操作') {
  if (!hasAdminRole(user)) {
    throw new AppError(40301, message, 403)
  }
}

function badRequest(message, data = null) {
  return new AppError(40001, message, 400, data)
}

function conflict(message, data = null) {
  return new AppError(40901, message, 409, data)
}

function ensureOwnerOrAdmin(user, farm, message = '无权访问该农场') {
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, message)
}

function normalizeId(value, label) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw badRequest(`${label}格式不正确`)
  }
  return id
}

function parseBooleanInput(value, label) {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || value === 'true') return true
  if (value === 0 || value === '0' || value === 'false') return false
  throw badRequest(`${label}必须为布尔值`)
}

function userBrief(user) {
  if (!user) return null
  return {
    id: user.id,
    username: user.username,
    realName: user.realName,
  }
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

function farmBrief(farm) {
  if (!farm) return null
  return {
    id: farm.id,
    ownerUserId: farm.ownerUserId,
    name: farm.name,
    climateLocationId: farm.climateLocationId ?? null,
    totalArea: toNumberOrNull(farm.totalArea),
    status: farm.status,
    approvalStatus: farm.approvalStatus,
    activeConfigVersionId: farm.activeConfigVersionId ?? null,
    simulationCurrentDate: farm.simulationCurrentDate ?? null,
  }
}

async function loadUsersMap(ids, options = {}) {
  const uniqueIds = [...new Set(ids.filter(Boolean).map(Number))]
  const map = new Map()
  if (uniqueIds.length === 0) return map
  const users = await User.findAll({
    where: { id: { [Op.in]: uniqueIds } },
    attributes: ['id', 'username', 'realName', 'phone', 'status'],
    transaction: options.transaction,
  })
  users.forEach((user) => map.set(Number(user.id), user))
  return map
}

async function loadClimatesMap(ids, options = {}) {
  const uniqueIds = [...new Set(ids.filter(Boolean).map(Number))]
  const map = new Map()
  if (uniqueIds.length === 0) return map
  const climates = await ClimateLocation.findAll({
    where: { id: { [Op.in]: uniqueIds } },
    attributes: ['id', 'name', 'isBuiltin', 'status', 'ownerUserId'],
    transaction: options.transaction,
  })
  climates.forEach((climate) => map.set(Number(climate.id), climate))
  return map
}

async function loadCropsMap(ids, options = {}) {
  const uniqueIds = [...new Set(ids.filter(Boolean).map(Number))]
  const map = new Map()
  if (uniqueIds.length === 0) return map
  const crops = await Crop.findAll({
    where: { id: { [Op.in]: uniqueIds } },
    attributes: ['id', 'name', 'variety', 'growthCycleDays', 'status', 'requirements'],
    transaction: options.transaction,
  })
  crops.forEach((crop) => map.set(Number(crop.id), crop))
  return map
}

// ---------------------------------------------------------------------------
// 作物条件与阈值默认值
// ---------------------------------------------------------------------------

async function loadCropConditionsMap(cropId, options = {}) {
  const map = new Map()
  if (!cropId) return map
  const rows = await CropCondition.findAll({
    where: { cropId },
    transaction: options.transaction,
  })
  rows.forEach((row) => map.set(row.conditionKey, row))
  return map
}

/**
 * 根据种植方式与作物A条件生成某指标的默认值。
 * - 人工气候干预/无土：数值型按A上下限自动带入（有上下限时 source=crop，否则允许手填 manual）；
 * - 露天/设施：数值型不自动带入作物阈值，默认空且来源 manual；
 * - 水分/土壤/养分：只带入文字说明，alertEnabled 恒为 false。
 */
function buildDefaultMetricValues(def, condition, plantingMethod) {
  const conditionExists = Boolean(condition)
  const rawValue = condition?.rawValue ?? null

  if (!def.numeric) {
    return {
      lowerValue: null,
      upperValue: null,
      unit: condition?.unit || null,
      rawValue,
      source: conditionExists ? 'crop' : 'manual',
      alertEnabled: false,
    }
  }

  if (isControlledMethod(plantingMethod)) {
    const min = toNumberOrNull(condition?.minValue)
    const max = toNumberOrNull(condition?.maxValue)
    const hasBounds = min !== null || max !== null
    const usable = conditionExists && hasBounds
    return {
      lowerValue: min,
      upperValue: max,
      unit: condition?.unit || def.unit || null,
      rawValue: null,
      source: usable ? 'crop' : 'manual',
      alertEnabled:
        usable &&
        isMetricAvailable(def.key, plantingMethod) &&
        (min === null || max === null || min < max),
    }
  }

  return {
    lowerValue: null,
    upperValue: null,
    unit: def.unit || null,
    rawValue: null,
    source: 'manual',
    alertEnabled: false,
  }
}

function buildMetricRowWithoutIds(conditionKey, def, values) {
  return {
    conditionKey,
    lowerValue: values.lowerValue ?? null,
    upperValue: values.upperValue ?? null,
    unit: values.unit ?? null,
    rawValue: values.rawValue ?? null,
    source: values.source,
    alertEnabled: Boolean(values.alertEnabled),
  }
}

async function createDefaultMetricsForConfigRegion(configRegion, options = {}) {
  const conditions =
    options.conditions ||
    (await loadCropConditionsMap(configRegion.cropId, { transaction: options.transaction }))
  const rows = CONDITION_DEFINITIONS.map((def) => ({
    configRegionId: configRegion.id,
    ...buildMetricRowWithoutIds(
      def.key,
      def,
      buildDefaultMetricValues(def, conditions.get(def.key), configRegion.plantingMethod),
    ),
  }))
  if (rows.length === 0) return []
  return SimulationConfigMetric.bulkCreate(rows, { transaction: options.transaction })
}

async function replaceMetricsWithDefaults(configRegion, options = {}) {
  const conditions =
    options.conditions ||
    (await loadCropConditionsMap(configRegion.cropId, { transaction: options.transaction }))
  const existing = await SimulationConfigMetric.findAll({
    where: { configRegionId: configRegion.id },
    transaction: options.transaction,
  })
  const existingMap = new Map(existing.map((row) => [row.conditionKey, row]))
  const result = []
  for (const def of CONDITION_DEFINITIONS) {
    const values = buildMetricRowWithoutIds(
      def.key,
      def,
      buildDefaultMetricValues(def, conditions.get(def.key), configRegion.plantingMethod),
    )
    const row = existingMap.get(def.key)
    if (row) {
      await row.update(values, { transaction: options.transaction })
      result.push(row)
    } else {
      const created = await SimulationConfigMetric.create(
        { configRegionId: configRegion.id, ...values },
        { transaction: options.transaction },
      )
      result.push(created)
    }
  }
  return result
}

function normalizeMetricNumber(value, label) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number)) {
    throw badRequest(`${label}格式不正确`)
  }
  return Math.round(number * 100) / 100
}

function assertManualValuesWithinCrop(condition, values, def, regionLabel) {
  if (!def.numeric || !condition) return
  const min = toNumberOrNull(condition.minValue)
  const max = toNumberOrNull(condition.maxValue)
  if (min === null && max === null) return
  const { lowerValue, upperValue } = values
  const outOfRange =
    (lowerValue !== null && ((min !== null && lowerValue < min) || (max !== null && lowerValue > max))) ||
    (upperValue !== null && ((min !== null && upperValue < min) || (max !== null && upperValue > max)))
  if (outOfRange) {
    throw badRequest(
      `区域「${regionLabel}」的${def.label}阈值超出作物A条件范围，请先调整后再保存`,
      {
        conditionKey: def.key,
        minValue: min,
        maxValue: max,
      },
    )
  }
}

/**
 * 区域作物或种植方式变化后重算阈值：
 * - source=crop 的行按新作物/新方式重新带入；
 * - source=manual 的行保留，但校验不超过新作物A范围，并对无数据来源指标强制关闭预警。
 */
async function recalculateMetricsForSnapshotRegion(snapshotRegion, options = {}) {
  const conditions =
    options.conditions ||
    (await loadCropConditionsMap(snapshotRegion.cropId, { transaction: options.transaction }))
  const existingRows = await SimulationConfigMetric.findAll({
    where: { configRegionId: snapshotRegion.id },
    transaction: options.transaction,
  })
  const existingMap = new Map(existingRows.map((row) => [row.conditionKey, row]))
  for (const def of CONDITION_DEFINITIONS) {
    const condition = conditions.get(def.key) || null
    const existing = existingMap.get(def.key)
    if (existing && existing.source === 'manual') {
      if (!def.numeric) {
        await existing.update(
          {
            lowerValue: null,
            upperValue: null,
            rawValue: existing.rawValue ?? null,
            unit: existing.unit ?? condition?.unit ?? null,
            alertEnabled: false,
          },
          { transaction: options.transaction },
        )
        continue
      }
      const lowerValue = toNumberOrNull(existing.lowerValue)
      const upperValue = toNumberOrNull(existing.upperValue)
      assertManualValuesWithinCrop(
        condition,
        { lowerValue, upperValue },
        def,
        snapshotRegion.displayName,
      )
      if (lowerValue !== null && upperValue !== null && lowerValue >= upperValue) {
        throw badRequest(
          `区域「${snapshotRegion.displayName}」的${def.label}阈值下限必须小于上限，请先调整后再保存`,
          { conditionKey: def.key },
        )
      }
      const available = isMetricAvailable(def.key, snapshotRegion.plantingMethod)
      const validBounds =
        lowerValue !== null || upperValue !== null ? true : false
      const alertEnabled =
        Boolean(existing.alertEnabled) &&
        available &&
        validBounds &&
        (lowerValue === null || upperValue === null || lowerValue < upperValue)
      await existing.update(
        {
          lowerValue,
          upperValue,
          rawValue: null,
          unit: existing.unit || condition?.unit || def.unit || null,
          source: 'manual',
          alertEnabled,
        },
        { transaction: options.transaction },
      )
      continue
    }

    const values = buildMetricRowWithoutIds(
      def.key,
      def,
      buildDefaultMetricValues(def, condition, snapshotRegion.plantingMethod),
    )
    if (existing) {
      await existing.update(values, { transaction: options.transaction })
    } else {
      await SimulationConfigMetric.create(
        { configRegionId: snapshotRegion.id, ...values },
        { transaction: options.transaction },
      )
    }
  }
}

function serializeMetricRow(metric) {
  const def = CONDITION_MAP[metric.conditionKey]
  return {
    id: metric.id ?? null,
    configRegionId: metric.configRegionId,
    conditionKey: metric.conditionKey,
    label: def?.label || metric.conditionKey,
    lowerValue: toNumberOrNull(metric.lowerValue),
    upperValue: toNumberOrNull(metric.upperValue),
    unit: metric.unit ?? null,
    rawValue: metric.rawValue ?? null,
    source: metric.source,
    alertEnabled: Boolean(metric.alertEnabled),
    createdAt: toZonedIsoString(metric.createdAt),
    updatedAt: toZonedIsoString(metric.updatedAt),
  }
}

function serializeDetectorRow(detector) {
  const def = CONDITION_MAP[detector.metricKey]
  const metricKeys = CONDITION_DEFINITIONS.filter((item) => item.numeric).map((item) => item.key)
  return {
    id: detector.id,
    configVersionId:
      detector.configVersionId == null ? null : Number(detector.configVersionId),
    configRegionId:
      detector.configRegionId == null ? null : Number(detector.configRegionId),
    detectorScope: detector.detectorScope || (detector.configRegionId ? 'region' : 'external'),
    detectorCode: detector.detectorCode,
    name: detector.name,
    metricKey: detector.metricKey ?? null,
    metricLabel: detector.metricKey ? def?.label || null : '全部监测指标',
    metricKeys,
    status: detector.status,
    remark: detector.remark ?? null,
    createdAt: toZonedIsoString(detector.createdAt),
    updatedAt: toZonedIsoString(detector.updatedAt),
  }
}

/**
 * 读取若干配置区域快照的阈值（每区域固定补齐12行）与侦测器。
 * 供配置版本详情与区域详情复用。
 */
async function buildMetricsViewForConfigRegions(configRegions, options = {}) {
  const metricsByRegionId = new Map()
  const detectorsByRegionId = new Map()
  const flatMetrics = []
  const flatDetectors = []
  const regionList = [...configRegions]
  if (regionList.length === 0) {
    return { metricsByRegionId, detectorsByRegionId, metrics: flatMetrics, detectors: flatDetectors }
  }

  const regionIds = regionList.map((region) => region.id)
  const metrics = await SimulationConfigMetric.findAll({
    where: { configRegionId: { [Op.in]: regionIds } },
    transaction: options.transaction,
  })
  const detectors = await SimulationDetector.findAll({
    where: { configRegionId: { [Op.in]: regionIds } },
    order: [
      ['id', 'ASC'],
    ],
    transaction: options.transaction,
  })
  const metricsByRegion = new Map()
  metrics.forEach((metric) => {
    const regionId = Number(metric.configRegionId)
    if (!metricsByRegion.has(regionId)) metricsByRegion.set(regionId, new Map())
    metricsByRegion.get(regionId).set(metric.conditionKey, metric)
  })
  const conditionsByCrop = new Map()
  for (const region of regionList) {
    const cropKey = region.cropId ?? null
    if (!conditionsByCrop.has(cropKey)) {
      conditionsByCrop.set(
        cropKey,
        await loadCropConditionsMap(region.cropId, { transaction: options.transaction }),
      )
    }
    const conditions = conditionsByCrop.get(cropKey)
    const existingMap = metricsByRegion.get(Number(region.id)) || new Map()
    const rows = []
    for (const def of CONDITION_DEFINITIONS) {
      const existing = existingMap.get(def.key)
      if (existing) {
        const plain = existing.toJSON()
        rows.push({
          ...serializeMetricRow(plain),
          conditionKey: def.key,
          label: def.label,
        })
      } else {
        const values = buildDefaultMetricValues(
          def,
          conditions.get(def.key),
          region.plantingMethod,
        )
        rows.push({
          id: null,
          configRegionId: region.id,
          conditionKey: def.key,
          label: def.label,
          lowerValue: values.lowerValue,
          upperValue: values.upperValue,
          unit: values.unit,
          rawValue: values.rawValue,
          source: values.source,
          alertEnabled: values.alertEnabled,
          createdAt: null,
          updatedAt: null,
        })
      }
    }
    metricsByRegionId.set(Number(region.id), rows)
    rows.forEach((row) =>
      flatMetrics.push({
        ...row,
        regionDisplayName: region.displayName,
        cropId: region.cropId ?? null,
        plantingMethod: region.plantingMethod,
      }),
    )
    const regionDetectors = detectors
      .filter((detector) => Number(detector.configRegionId) === Number(region.id))
      .map((detector) => ({
        ...serializeDetectorRow(detector.toJSON()),
        regionDisplayName: region.displayName,
        cropId: region.cropId ?? null,
        plantingMethod: region.plantingMethod,
      }))
    detectorsByRegionId.set(Number(region.id), regionDetectors)
    flatDetectors.push(...regionDetectors)
  }

  return {
    metricsByRegionId,
    detectorsByRegionId,
    metrics: flatMetrics,
    detectors: flatDetectors,
  }
}

// ---------------------------------------------------------------------------
// 配置版本序列化
// ---------------------------------------------------------------------------

function resolveVersionSource(version, farm) {
  if (version.submittedBy == null && version.reviewedBy != null) return 'admin'
  if (
    version.createdBy != null &&
    farm &&
    Number(version.createdBy) !== Number(farm.ownerUserId)
  ) {
    return 'admin'
  }
  return 'user'
}

function serializeVersionSummary(version, farm, options = {}) {
  const plain = version?.toJSON ? version.toJSON() : version
  const userMap = options.userMap || new Map()
  const climateMap = options.climateMap || new Map()
  const latestVersion = options.latestVersion || null
  const climateId = plain.climateLocationId ?? farm?.climateLocationId ?? null
  const climate = climateMap.get(Number(climateId)) || null
  const isActive = Boolean(farm && Number(farm.activeConfigVersionId) === Number(plain.id))
  const result = {
    id: plain.id,
    farmId: plain.farmId,
    farmName: farm?.name ?? null,
    ownerUserId: farm?.ownerUserId ?? null,
    versionNo: plain.versionNo,
    status: plain.status,
    active: isActive,
    isActive,
    isLatest: latestVersion ? Number(latestVersion.id) === Number(plain.id) : false,
    latestVersionStatus: latestVersion?.status ?? plain.status,
    climateLocationId: climateId,
    climateLocation: climateBrief(climate),
    climateName: climate?.name || null,
    climateLocationName: climate?.name || null,
    source: resolveVersionSource(plain, farm),
    referenceVersion: plain.referenceVersion ?? null,
    createdBy: plain.createdBy ?? null,
    createdByUser: userBrief(userMap.get(Number(plain.createdBy))),
    submittedBy: plain.submittedBy ?? null,
    submittedByUser: userBrief(userMap.get(Number(plain.submittedBy))),
    submittedAt: toZonedIsoString(plain.submittedAt),
    reviewedBy: plain.reviewedBy ?? null,
    reviewedByUser: userBrief(userMap.get(Number(plain.reviewedBy))),
    reviewedAt: toZonedIsoString(plain.reviewedAt),
    reviewComment: plain.reviewComment ?? null,
    createdAt: toZonedIsoString(plain.createdAt),
    updatedAt: toZonedIsoString(plain.updatedAt),
  }
  if (options.regionCount !== undefined) result.regionCount = Number(options.regionCount || 0)
  if (options.latestVersion) {
    result.latestVersion = {
      id: latestVersion.id,
      versionNo: latestVersion.versionNo,
      status: latestVersion.status,
    }
  }
  return result
}

function versionBrief(version) {
  if (!version) return null
  return {
    id: version.id,
    versionNo: version.versionNo,
    status: version.status,
    referenceVersion: version.referenceVersion ?? null,
  }
}

// ---------------------------------------------------------------------------
// 版本查询基础
// ---------------------------------------------------------------------------

async function findLatestVersion(farmId, options = {}) {
  return FarmConfigVersion.findOne({
    where: { farmId },
    order: [
      ['versionNo', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction: options.transaction,
    lock: options.lock ? options.transaction.LOCK.UPDATE : undefined,
  })
}

async function findCurrentConfigVersion(farm, options = {}) {
  if (farm?.activeConfigVersionId) {
    const active = await FarmConfigVersion.findOne({
      where: { id: farm.activeConfigVersionId, farmId: farm.id },
      transaction: options.transaction,
      lock: options.lock ? options.transaction.LOCK.UPDATE : undefined,
    })
    if (active) return active
  }
  return findLatestVersion(farm.id, options)
}

async function assertNoActiveSimulation(farm, options = {}) {
  const activeRun = await SimulationRun.findOne({
    where: {
      farmId: farm.id,
      status: { [Op.in]: ['running', 'paused'] },
    },
    attributes: ['id', 'status'],
    transaction: options.transaction,
  })
  if (activeRun) {
    throw conflict('该农场存在进行中或已暂停的模拟运行，暂停或重置并结束后才能修改配置', {
      runId: Number(activeRun.id),
      runStatus: activeRun.status,
    })
  }
}

async function findPendingVersion(farmId, options = {}) {
  return FarmConfigVersion.findOne({
    where: { farmId, status: 'pending' },
    order: [
      ['versionNo', 'DESC'],
      ['id', 'DESC'],
    ],
    transaction: options.transaction,
  })
}

async function assertNoPendingVersion(farm, options = {}) {
  const pending = await findPendingVersion(farm.id, { transaction: options.transaction })
  if (pending) {
    throw conflict('该农场存在待审批的配置版本，暂不可修改', {
      latestVersionStatus: 'pending',
      activeVersionId: farm.activeConfigVersionId ?? null,
      pendingVersionId: pending.id,
      pendingVersionNo: pending.versionNo,
    })
  }
}

async function getFarmEntity(farmId, options = {}) {
  const farm = await Farm.findByPk(farmId, {
    transaction: options.transaction,
    lock: options.lock ? options.transaction.LOCK.UPDATE : undefined,
  })
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  return farm
}

// ---------------------------------------------------------------------------
// 快照复制、同步与区域变更
// ---------------------------------------------------------------------------

async function deleteSnapshotRegionCascade(snapshotRegion, options = {}) {
  await SimulationConfigMetric.destroy({
    where: { configRegionId: snapshotRegion.id },
    transaction: options.transaction,
  })
  await SimulationDetector.destroy({
    where: { configRegionId: snapshotRegion.id },
    transaction: options.transaction,
  })
  await snapshotRegion.destroy({ transaction: options.transaction })
}

function snapshotFieldsFromLiveRegion(liveRegion) {
  return {
    sourceRegionId: liveRegion.id,
    cropId: liveRegion.cropId ?? null,
    displayName: liveRegion.displayName,
    varietyLabel: liveRegion.varietyLabel ?? null,
    genericWarning: Boolean(liveRegion.genericWarning),
    area: liveRegion.area,
    plantingMethod: liveRegion.plantingMethod ?? null,
    carrierFacility: liveRegion.carrierFacility ?? null,
    plantingNotes: liveRegion.plantingNotes ?? null,
    sortNo: liveRegion.sortNo || 0,
  }
}

/**
 * 将 live 区域同步为指定配置版本的区域快照。
 * - 新版本从旧版本复制快照后，本函数补齐 live 新增区域、移除已删除区域、更新字段；
 * - 区域作物/种植方式变化时重算阈值（manual 保留并校验）；
 * - 新区域生成12行默认阈值，不生成侦测器。
 * 调用方必须已锁定农场行并处于事务中。
 */
async function syncSnapshotWithLiveRegions(version, farm, options = {}) {
  const transaction = options.transaction
  const liveRegions = await FarmRegion.findAll({
    where: { farmId: farm.id },
    order: [
      ['sortNo', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  })
  const snapshots = await FarmConfigRegion.findAll({
    where: { configVersionId: version.id },
    order: [
      ['sortNo', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  })

  const liveById = new Map(liveRegions.map((region) => [Number(region.id), region]))
  const liveByName = new Map(liveRegions.map((region) => [region.displayName, region]))
  const snapshotBySource = new Map()
  for (const snapshot of snapshots) {
    if (snapshot.sourceRegionId == null) {
      // 迁移历史快照可能没有 source_region_id，按显示名与 live 区域对齐。
      const matched = liveByName.get(snapshot.displayName)
      if (matched && !snapshotBySource.has(Number(matched.id))) {
        await snapshot.update({ sourceRegionId: matched.id }, { transaction })
        snapshotBySource.set(Number(matched.id), snapshot)
      }
      continue
    }
    snapshotBySource.set(Number(snapshot.sourceRegionId), snapshot)
  }

  const conditionsByCrop = new Map()
  async function getConditions(cropId) {
    const key = cropId ?? null
    if (!conditionsByCrop.has(key)) {
      conditionsByCrop.set(
        key,
        await loadCropConditionsMap(cropId, { transaction }),
      )
    }
    return conditionsByCrop.get(key)
  }

  const result = new Map()
  for (const live of liveRegions) {
    const existing = snapshotBySource.get(Number(live.id))
    if (existing) {
      const previousCropId = existing.cropId == null ? null : Number(existing.cropId)
      const nextCropId = live.cropId == null ? null : Number(live.cropId)
      const cropChanged = previousCropId !== nextCropId
      const methodChanged = (existing.plantingMethod ?? null) !== (live.plantingMethod ?? null)
      await existing.update(snapshotFieldsFromLiveRegion(live), { transaction })
      if (cropChanged || methodChanged) {
        await recalculateMetricsForSnapshotRegion(existing, {
          transaction,
          conditions: await getConditions(live.cropId),
        })
      }
      result.set(Number(live.id), existing)
    } else {
      const created = await FarmConfigRegion.create(
        {
          configVersionId: version.id,
          ...snapshotFieldsFromLiveRegion(live),
        },
        { transaction },
      )
      await createDefaultMetricsForConfigRegion(created, {
        transaction,
        conditions: await getConditions(live.cropId),
      })
      result.set(Number(live.id), created)
    }
  }

  // 移除 live 已不存在的区域快照（含从旧版本复制来的、source_region_id 已置空的孤儿快照）。
  const keptSnapshotIds = new Set([...result.values()].map((item) => Number(item.id)))
  for (const snapshot of snapshots) {
    if (!keptSnapshotIds.has(Number(snapshot.id))) {
      await deleteSnapshotRegionCascade(snapshot, { transaction })
    }
  }

  return result
}

async function copySnapshotContent(sourceVersionId, targetVersionId, options = {}) {
  const transaction = options.transaction
  const sourceRegions = await FarmConfigRegion.findAll({
    where: { configVersionId: sourceVersionId },
    order: [
      ['sortNo', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  })
  if (sourceRegions.length === 0) return

  const regionIdMap = new Map()
  for (const sourceRegion of sourceRegions) {
    const created = await FarmConfigRegion.create(
      {
        configVersionId: targetVersionId,
        sourceRegionId: sourceRegion.sourceRegionId ?? null,
        cropId: sourceRegion.cropId ?? null,
        displayName: sourceRegion.displayName,
        varietyLabel: sourceRegion.varietyLabel ?? null,
        genericWarning: Boolean(sourceRegion.genericWarning),
        area: sourceRegion.area,
        plantingMethod: sourceRegion.plantingMethod ?? null,
        carrierFacility: sourceRegion.carrierFacility ?? null,
        plantingNotes: sourceRegion.plantingNotes ?? null,
        sortNo: sourceRegion.sortNo || 0,
      },
      { transaction },
    )
    regionIdMap.set(Number(sourceRegion.id), created.id)
  }

  const sourceRegionIds = sourceRegions.map((region) => region.id)
  const metrics = await SimulationConfigMetric.findAll({
    where: { configRegionId: { [Op.in]: sourceRegionIds } },
    transaction,
  })
  if (metrics.length > 0) {
    await SimulationConfigMetric.bulkCreate(
      metrics.map((metric) => ({
        configRegionId: regionIdMap.get(Number(metric.configRegionId)),
        conditionKey: metric.conditionKey,
        lowerValue: metric.lowerValue ?? null,
        upperValue: metric.upperValue ?? null,
        unit: metric.unit ?? null,
        rawValue: metric.rawValue ?? null,
        source: metric.source,
        alertEnabled: Boolean(metric.alertEnabled),
      })),
      { transaction },
    )
  }

  const detectors = await SimulationDetector.findAll({
    where: { configRegionId: { [Op.in]: sourceRegionIds } },
    transaction,
  })
  if (detectors.length > 0) {
    await SimulationDetector.bulkCreate(
      detectors.map((detector) => ({
        configRegionId: regionIdMap.get(Number(detector.configRegionId)),
        configVersionId: targetVersionId,
        detectorScope: detector.detectorScope || 'region',
        detectorCode: detector.detectorCode,
        name: detector.name,
        metricKey: detector.metricKey,
        status: detector.status,
        remark: detector.remark ?? null,
      })),
      { transaction },
    )
  }
  const externalDetectors = await SimulationDetector.findAll({
    where: { configVersionId: sourceVersionId, detectorScope: 'external' },
    transaction,
  })
  if (externalDetectors.length > 0) {
    await SimulationDetector.bulkCreate(
      externalDetectors.map((detector) => ({
        configVersionId: targetVersionId,
        configRegionId: null,
        detectorScope: 'external',
        detectorCode: detector.detectorCode,
        name: detector.name,
        metricKey: null,
        status: detector.status,
        remark: detector.remark ?? null,
      })),
      { transaction },
    )
  }
}

async function buildRegionIdMap(oldVersionId, newVersionId, options = {}) {
  const transaction = options.transaction
  const oldRegions = await FarmConfigRegion.findAll({
    where: { configVersionId: oldVersionId },
    transaction,
  })
  const newRegions = await FarmConfigRegion.findAll({
    where: { configVersionId: newVersionId },
    transaction,
  })
  const newBySource = new Map()
  const newByName = new Map()
  newRegions.forEach((region) => {
    if (region.sourceRegionId != null) {
      newBySource.set(Number(region.sourceRegionId), Number(region.id))
    }
    newByName.set(region.displayName, Number(region.id))
  })
  const map = new Map()
  oldRegions.forEach((region) => {
    let newId = null
    if (region.sourceRegionId != null) {
      newId = newBySource.get(Number(region.sourceRegionId)) ?? null
    }
    if (newId == null) {
      newId = newByName.get(region.displayName) ?? null
    }
    if (newId != null) map.set(Number(region.id), newId)
  })
  return map
}

async function identityRegionIdMap(versionId, options = {}) {
  const regions = await FarmConfigRegion.findAll({
    where: { configVersionId: versionId },
    attributes: ['id'],
    transaction: options.transaction,
  })
  const map = new Map()
  regions.forEach((region) => map.set(Number(region.id), Number(region.id)))
  return map
}

// ---------------------------------------------------------------------------
// 版本创建与管理员直接生效
// ---------------------------------------------------------------------------

async function createInitialConfigVersion(farm, options = {}) {
  const existing = await findLatestVersion(farm.id, {
    transaction: options.transaction,
    lock: Boolean(options.transaction),
  })
  if (existing) {
    if (
      existing.status !== 'approved' ||
      Number(farm.activeConfigVersionId) !== Number(existing.id)
    ) {
      await existing.update({ status: 'approved' }, { transaction: options.transaction })
      await farm.update({ activeConfigVersionId: existing.id }, { transaction: options.transaction })
    }
    return existing
  }
  const version = await FarmConfigVersion.create(
    {
      farmId: farm.id,
      versionNo: 1,
      climateLocationId: farm.climateLocationId ?? null,
      status: 'approved',
      referenceVersion: null,
      createdBy: options.createdBy ?? farm.createdBy ?? null,
      submittedBy: options.createdBy ?? farm.createdBy ?? null,
      submittedAt: new Date(),
      reviewedBy: options.createdBy ?? farm.createdBy ?? null,
      reviewedAt: new Date(),
      reviewComment: '2.1 唯一配置，直接生效',
    },
    { transaction: options.transaction },
  )
  await syncSnapshotWithLiveRegions(version, farm, { transaction: options.transaction })
  await farm.update({ activeConfigVersionId: version.id }, { transaction: options.transaction })
  return version
}

async function createNextDraftVersion(farm, sourceVersion, actorUser, options = {}) {
  const transaction = options.transaction
  const actorId = getActorId(actorUser)
  const version = await FarmConfigVersion.create(
    {
      farmId: farm.id,
      versionNo: Number(sourceVersion.versionNo) + 1,
      climateLocationId: farm.climateLocationId ?? sourceVersion.climateLocationId ?? null,
      status: 'draft',
      referenceVersion: options.referenceVersion ?? sourceVersion.referenceVersion ?? null,
      createdBy: actorId,
    },
    { transaction },
  )
  await copySnapshotContent(sourceVersion.id, version.id, { transaction })
  await syncSnapshotWithLiveRegions(version, farm, { transaction })
  return version
}

/**
 * 2.1：每个农场只保留一份配置。这里只负责取得唯一配置；不存在时才创建。
 */
async function getOrCreateDraftVersion(farm, user, options = {}) {
  const transaction = options.transaction
  await assertNoActiveSimulation(farm, { transaction })
  const current = await findCurrentConfigVersion(farm, {
    transaction,
    lock: Boolean(transaction),
  })
  if (current) {
    if (
      current.status !== 'approved' ||
      Number(farm.activeConfigVersionId) !== Number(current.id)
    ) {
      await current.update({ status: 'approved' }, { transaction })
      await farm.update({ activeConfigVersionId: current.id }, { transaction })
    }
    return { version: current, created: false }
  }
  const version = await createInitialConfigVersion(farm, {
    transaction,
    createdBy: getActorId(user),
  })
  return { version, created: true }
}

/**
 * 管理员直接保存配置：当前 draft（或新复制 draft）直接 approved 并更新 active 指针。
 * 不生成审批请求。
 */
async function finalizeAdminVersion(version, farm, user, options = {}) {
  ensureAdminRole(user)
  const transaction = options.transaction
  if (version.status !== 'approved') {
    await version.update(
      {
        status: 'approved',
        reviewedBy: getActorId(user),
        reviewedAt: new Date(),
        reviewComment: options.comment || '2.1 唯一配置，直接生效',
      },
      { transaction },
    )
  }
  if (Number(farm.activeConfigVersionId) !== Number(version.id)) {
    await farm.update({ activeConfigVersionId: version.id }, { transaction })
  }
  return version
}

async function approvePendingConfigVersion(version, farm, reviewerId, options = {}) {
  const transaction = options.transaction
  await version.update(
    {
      status: 'approved',
      reviewedBy: reviewerId,
      reviewedAt: new Date(),
      reviewComment: options.comment ?? null,
    },
    { transaction },
  )
  await farm.update({ activeConfigVersionId: version.id }, { transaction })
  return version
}

async function rejectPendingConfigVersion(version, reviewerId, options = {}) {
  return version.update(
    {
      status: 'rejected',
      reviewedBy: reviewerId,
      reviewedAt: new Date(),
      reviewComment: options.comment ?? null,
    },
    { transaction: options.transaction },
  )
}

/**
 * 2.1：每个农场仅有一份配置，任何配置维护请求都落到该唯一配置。
 * 配置版本审批已取消，因此不再产生新版本、不再校验版本状态。
 */
async function prepareEditableVersion(versionId, user, options = {}) {
  const transaction = options.transaction
  const initial = await FarmConfigVersion.findByPk(versionId, { transaction })
  if (!initial) throw new AppError(40401, '配置版本不存在', 404)
  const farm = await getFarmEntity(initial.farmId, { transaction, lock: true })
  ensureOwnerOrAdmin(user, farm, '无权访问该配置版本')
  if (farm.approvalStatus !== 'approved') {
    throw conflict('农场审批通过后才能维护配置', { approvalStatus: farm.approvalStatus })
  }
  if (farm.status !== 'active') {
    throw conflict('农场已停用，配置不可修改', { status: farm.status })
  }
  await assertNoActiveSimulation(farm, { transaction })
  const { version, created } = await getOrCreateDraftVersion(farm, user, { transaction })
  return {
    version,
    farm,
    adminApprove: false,
    createdNewVersion: Boolean(created),
    regionIdMap: await identityRegionIdMap(version.id, { transaction }),
    previousVersionId: version.id,
  }
}

// ---------------------------------------------------------------------------
// 详情构建
// ---------------------------------------------------------------------------

async function getVersionDetailInternal(version, farm, options = {}) {
  const transaction = options.transaction
  const allVersions = await FarmConfigVersion.findAll({
    where: { farmId: farm.id },
    transaction,
  })
  const latestVersion = [...allVersions].sort(
    (a, b) => Number(b.versionNo) - Number(a.versionNo) || Number(b.id) - Number(a.id),
  )[0]
  const regions = await FarmConfigRegion.findAll({
    where: { configVersionId: version.id },
    order: [
      ['sortNo', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction,
  })
  const metricsView = await buildMetricsViewForConfigRegions(regions, { transaction })
  const externalDetectorRows = await SimulationDetector.findAll({
    where: { configVersionId: version.id, detectorScope: 'external' },
    order: [['id', 'ASC']],
    transaction,
  })
  const externalDetectors = externalDetectorRows.map((detector) =>
    serializeDetectorRow(detector.toJSON ? detector.toJSON() : detector),
  )
  const crops = await loadCropsMap(
    regions.map((region) => region.cropId),
    { transaction },
  )
  const userMap = await loadUsersMap(
    [
      version.createdBy,
      version.submittedBy,
      version.reviewedBy,
      farm.ownerUserId,
      farm.createdBy,
    ],
    { transaction },
  )
  const climateId = version.climateLocationId ?? farm.climateLocationId ?? null
  const climateMap = await loadClimatesMap([climateId], { transaction })
  const climate = climateMap.get(Number(climateId)) || null

  const regionDetails = regions.map((region) => {
    const crop = crops.get(Number(region.cropId)) || null
    return {
      id: region.id,
      configVersionId: region.configVersionId,
      sourceRegionId: region.sourceRegionId ?? null,
      cropId: region.cropId ?? null,
      cropName: crop?.name ?? null,
      cropVariety: crop?.variety ?? null,
      crop: crop
        ? {
            id: crop.id,
            name: crop.name,
            variety: crop.variety ?? null,
            growthCycleDays: crop.growthCycleDays ?? null,
            status: crop.status,
          }
        : null,
      displayName: region.displayName,
      varietyLabel: region.varietyLabel ?? null,
      genericWarning: Boolean(region.genericWarning),
      area: toNumberOrNull(region.area),
      plantingMethod: region.plantingMethod ?? null,
      plantingMethodLabel: PLANTING_METHOD_LABELS[region.plantingMethod] || null,
      carrierFacility: region.carrierFacility ?? null,
      plantingNotes: region.plantingNotes ?? null,
      sortNo: Number(region.sortNo || 0),
      createdAt: toZonedIsoString(region.createdAt),
      metrics: metricsView.metricsByRegionId.get(Number(region.id)) || [],
      detectors: metricsView.detectorsByRegionId.get(Number(region.id)) || [],
    }
  })

  const summary = serializeVersionSummary(version, farm, {
    userMap,
    climateMap,
    latestVersion,
    regionCount: regions.length,
  })
  const activeVersion = allVersions.find(
    (item) => Number(item.id) === Number(farm.activeConfigVersionId),
  )

  return {
    ...summary,
    farm: farmBrief(farm),
    climateLocation: climateBrief(climate),
    regions: regionDetails,
    farmConfigRegions: regionDetails,
    metrics: metricsView.metrics,
    detectors: metricsView.detectors,
    externalDetector: externalDetectors[0] || null,
    externalDetectors,
    latestConfigVersion: latestVersion
      ? {
          id: latestVersion.id,
          versionNo: latestVersion.versionNo,
          status: latestVersion.status,
          isActive: Number(latestVersion.id) === Number(farm.activeConfigVersionId),
        }
      : null,
    activeConfigVersion: activeVersion ? versionBrief(activeVersion) : null,
  }
}

async function getVersionDetail(versionId, user) {
  const { version, farm } = await scopeService.getScopedConfigVersion(versionId, user)
  return getVersionDetailInternal(version, farm)
}

// ---------------------------------------------------------------------------
// 版本列表 / 创建 / 指标 / 侦测器 / 提交
// ---------------------------------------------------------------------------

async function listVersions(user, query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.status) {
    if (!CONFIG_VERSION_STATUSES.includes(query.status)) {
      throw badRequest('配置版本状态不正确')
    }
    where.status = query.status
  }

  if (query.farmId) {
    const farmId = normalizeId(query.farmId, '农场ID')
    const farm = await Farm.findByPk(farmId)
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    ensureOwnerOrAdmin(user, farm, '无权访问该农场的配置版本')
    where.farmId = farmId
    const current = await findCurrentConfigVersion(farm)
    if (!current) return { list: [], total: 0, page, pageSize }
    where.id = current.id
  } else if (!scopeService.isAdmin(user)) {
    const farmIds = await scopeService.getAccessibleFarmIds(user)
    if (farmIds.length === 0) {
      return { list: [], total: 0, page, pageSize }
    }
    where.farmId = { [Op.in]: farmIds }
  }

  const result = await FarmConfigVersion.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  const versions = result.rows
  if (versions.length === 0) {
    return { list: [], total: result.count, page, pageSize }
  }

  const farmIds = [...new Set(versions.map((item) => Number(item.farmId)))]
  const farms = await Farm.findAll({ where: { id: { [Op.in]: farmIds } } })
  const farmMap = new Map(farms.map((farm) => [Number(farm.id), farm]))
  const allVersions = await FarmConfigVersion.findAll({
    where: { farmId: { [Op.in]: farmIds } },
    attributes: ['id', 'farmId', 'versionNo', 'status'],
  })
  const latestByFarm = new Map()
  allVersions.forEach((item) => {
    const current = latestByFarm.get(Number(item.farmId))
    if (!current || Number(item.versionNo) > Number(current.versionNo)) {
      latestByFarm.set(Number(item.farmId), item)
    }
  })
  const regionCountRows = await FarmConfigRegion.findAll({
    attributes: ['configVersionId', [fn('COUNT', col('id')), 'count']],
    where: { configVersionId: { [Op.in]: versions.map((item) => item.id) } },
    group: ['configVersionId'],
    raw: true,
  })
  const regionCounts = new Map(
    regionCountRows.map((row) => [Number(row.configVersionId), Number(row.count)]),
  )
  const userMap = await loadUsersMap(
    versions.flatMap((item) => [item.createdBy, item.submittedBy, item.reviewedBy]),
  )
  const climateMap = await loadClimatesMap(
    versions.map((item) => item.climateLocationId),
  )

  const list = versions.map((version) => {
    const farm = farmMap.get(Number(version.farmId)) || null
    return serializeVersionSummary(version, farm, {
      userMap,
      climateMap,
      latestVersion: latestByFarm.get(Number(version.farmId)) || version,
      regionCount: regionCounts.get(Number(version.id)) ?? 0,
    })
  })
  return { list, total: result.count, page, pageSize }
}

async function createVersion(farmIdInput, payload = {}, user) {
  const farmId = normalizeId(farmIdInput ?? payload.farmId, '农场ID')
  return sequelize.transaction(async (transaction) => {
    const farm = await getFarmEntity(farmId, { transaction, lock: true })
    ensureOwnerOrAdmin(user, farm, '无权访问该农场')
    if (farm.approvalStatus !== 'approved') {
      throw conflict('农场审批通过后才能创建配置版本', {
        approvalStatus: farm.approvalStatus,
      })
    }
    if (farm.status !== 'active') {
      throw conflict('农场已停用，不能创建配置版本', { status: farm.status })
    }
    const adminMode = hasAdminRole(user)
    const { version, created } = await getOrCreateDraftVersion(farm, user, { transaction })
    if (payload.referenceVersion !== undefined && payload.referenceVersion !== null) {
      const referenceVersion = normalizeOptionalString(payload.referenceVersion)
      if (referenceVersion && referenceVersion.length > 100) {
        throw badRequest('参考版本不能超过100个字符')
      }
      await version.update({ referenceVersion }, { transaction })
    }

    let targetVersion = version
    // 管理员 POST 默认创建/复用 draft，随后可通过 submit 直接生效；
    // 仅当显式传 directApprove=true 时才在创建时直接 approved+active。
    const adminDirectApprove = adminMode && payload.directApprove === true
    if (adminDirectApprove) {
      targetVersion = await finalizeAdminVersion(version, farm, user, {
        transaction,
        comment: payload.comment || '管理员直接配置，自动通过',
      })
    }
    const detail = await getVersionDetailInternal(targetVersion, farm, { transaction })
    return { ...detail, reused: !created, created: Boolean(created) }
  })
}

// 前端配置页使用 regionId 表示配置区域快照ID；同时兼容 configRegionId / farmConfigRegionId。
function pickRegionId(source) {
  if (!source || typeof source !== 'object') return undefined
  return (
    source.configRegionId ??
    source.regionId ??
    source.farmConfigRegionId ??
    undefined
  )
}

function parseMetricGroups(payload) {
  const groups = []
  const pushGroup = (configRegionId, metrics) => {
    const regionId = normalizeId(configRegionId, '配置区域快照ID')
    if (!Array.isArray(metrics) || metrics.length === 0) {
      throw badRequest('请提供需要保存的阈值')
    }
    groups.push({ configRegionId: regionId, metrics })
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0) throw badRequest('请提供需要保存的阈值')
    const looksLikeGroups = payload.every(
      (item) => item && typeof item === 'object' && Array.isArray(item.metrics),
    )
    if (looksLikeGroups) {
      payload.forEach((item) => pushGroup(pickRegionId(item), item.metrics))
      return groups
    }
    const flatMetrics = payload.map((item) => ({ ...item }))
    if (flatMetrics.some((item) => pickRegionId(item) === undefined)) {
      throw badRequest('阈值项缺少配置区域快照ID')
    }
    const byRegion = new Map()
    flatMetrics.forEach((item) => {
      const regionId = normalizeId(pickRegionId(item), '配置区域快照ID')
      if (!byRegion.has(regionId)) byRegion.set(regionId, [])
      byRegion.get(regionId).push(item)
    })
    byRegion.forEach((metrics, configRegionId) => {
      groups.push({ configRegionId, metrics })
    })
    return groups
  }

  if (!payload || typeof payload !== 'object') {
    throw badRequest('请提供需要保存的阈值')
  }

  if (Array.isArray(payload.regions)) {
    if (payload.regions.length === 0) throw badRequest('请提供需要保存的阈值')
    payload.regions.forEach((group) => {
      if (!group || typeof group !== 'object') {
        throw badRequest('阈值区域数据格式不正确')
      }
      pushGroup(pickRegionId(group), group.metrics)
    })
    return groups
  }

  if (Array.isArray(payload.metrics)) {
    if (payload.metrics.length === 0) throw badRequest('请提供需要保存的阈值')
    const withRegion = payload.metrics.filter((item) => pickRegionId(item) !== undefined)
    if (withRegion.length > 0 && withRegion.length !== payload.metrics.length) {
      throw badRequest('阈值项缺少配置区域快照ID')
    }
    if (withRegion.length === payload.metrics.length) {
      const byRegion = new Map()
      payload.metrics.forEach((item) => {
        const regionId = normalizeId(pickRegionId(item), '配置区域快照ID')
        if (!byRegion.has(regionId)) byRegion.set(regionId, [])
        byRegion.get(regionId).push(item)
      })
      byRegion.forEach((metrics, configRegionId) => {
        groups.push({ configRegionId, metrics })
      })
      return groups
    }
    pushGroup(pickRegionId(payload), payload.metrics)
    return groups
  }

  throw badRequest('请提供需要保存的阈值')
}

function normalizeMetricFields(input) {
  if (!input || typeof input !== 'object') {
    throw badRequest('阈值数据格式不正确')
  }
  const conditionKey = normalizeRequiredString(input.conditionKey)
  if (!CONDITION_MAP[conditionKey]) {
    throw badRequest(`未知的阈值条件：${conditionKey || '(空)'}`)
  }
  return conditionKey
}

function normalizeUnitValue(value) {
  const unit = normalizeOptionalString(value)
  if (unit && unit.length > 20) throw badRequest('单位不能超过20个字符')
  return unit
}

/**
 * 校验单行阈值更新（与现有值合并后校验），返回待写入字段。
 */
function validateMetricUpdate({ conditionKey, existing, payload, plantingMethod, condition, regionLabel }) {
  const def = CONDITION_MAP[conditionKey]
  const merged = {
    lowerValue:
      payload.lowerValue !== undefined
        ? normalizeMetricNumber(payload.lowerValue, `${def.label}下限`)
        : toNumberOrNull(existing?.lowerValue),
    upperValue:
      payload.upperValue !== undefined
        ? normalizeMetricNumber(payload.upperValue, `${def.label}上限`)
        : toNumberOrNull(existing?.upperValue),
    rawValue:
      payload.rawValue !== undefined
        ? normalizeOptionalString(payload.rawValue)
        : existing?.rawValue ?? null,
    unit:
      payload.unit !== undefined
        ? normalizeUnitValue(payload.unit)
        : normalizeUnitValue(existing?.unit ?? null),
    source: payload.source !== undefined ? String(payload.source) : 'manual',
    alertEnabled:
      payload.alertEnabled !== undefined
        ? parseBooleanInput(payload.alertEnabled, '预警开关')
        : Boolean(existing?.alertEnabled),
  }
  if (merged.rawValue && merged.rawValue.length > 255) {
    throw badRequest('阈值说明不能超过255个字符')
  }
  if (!['crop', 'manual'].includes(merged.source)) {
    throw badRequest('阈值来源只能为 crop 或 manual')
  }
  const unitAllowed = [def.unit, condition?.unit].filter(Boolean)
  if (merged.unit && unitAllowed.length > 0 && !unitAllowed.includes(merged.unit)) {
    throw badRequest(`${def.label}单位与指标不匹配`)
  }
  if (!merged.unit) {
    merged.unit = condition?.unit || def.unit || null
  }

  if (def.numeric) {
    merged.rawValue = null
    if (
      merged.lowerValue !== null &&
      merged.upperValue !== null &&
      merged.lowerValue >= merged.upperValue
    ) {
      throw badRequest(`${def.label}下限必须小于上限`)
    }
    if (merged.source === 'crop') {
      if (!isControlledMethod(plantingMethod)) {
        throw badRequest(`当前种植方式不自动使用作物阈值，${def.label}来源应为 manual`)
      }
      const min = toNumberOrNull(condition?.minValue)
      const max = toNumberOrNull(condition?.maxValue)
      if (!condition || (min === null && max === null)) {
        throw badRequest(`作物缺少${def.label}条件，无法使用 crop 来源，请改为 manual`)
      }
      if (
        (merged.lowerValue ?? null) !== min ||
        (merged.upperValue ?? null) !== max
      ) {
        throw badRequest(`${def.label}来源为 crop 时须与作物A条件上下限一致`)
      }
    } else {
      assertManualValuesWithinCrop(
        condition,
        merged,
        def,
        regionLabel,
      )
    }
    const available = isMetricAvailable(conditionKey, plantingMethod)
    if (merged.alertEnabled) {
      if (!available) {
        throw badRequest(`当前种植方式没有${def.label}数据来源，不能开启预警`)
      }
      if (merged.lowerValue === null && merged.upperValue === null) {
        throw badRequest(`开启${def.label}预警时至少填写一个阈值`)
      }
    }
  } else {
    if (merged.lowerValue !== null || merged.upperValue !== null) {
      throw badRequest(`${def.label}为文字说明型条件，不设置上下限`)
    }
    if (merged.alertEnabled) {
      throw badRequest(`${def.label}为文字说明型条件，不能开启预警`)
    }
    merged.lowerValue = null
    merged.upperValue = null
    if (merged.source === 'crop') {
      if (!condition) {
        throw badRequest(`作物缺少${def.label}条件，无法使用 crop 来源，请改为 manual`)
      }
      const expected = normalizeOptionalString(condition.rawValue)
      if (normalizeOptionalString(merged.rawValue) !== expected) {
        throw badRequest(`${def.label}来源为 crop 时须与作物A条件说明一致`)
      }
    }
  }

  return {
    lowerValue: merged.lowerValue,
    upperValue: merged.upperValue,
    unit: merged.unit,
    rawValue: merged.rawValue,
    source: merged.source,
    alertEnabled: merged.alertEnabled,
  }
}

async function applyMetricGroupsToVersion(version, groups, options = {}) {
  const transaction = options.transaction
  const regionIdMap = options.regionIdMap || new Map()
  const regions = await FarmConfigRegion.findAll({
    where: { configVersionId: version.id },
    transaction,
  })
  const regionMap = new Map(regions.map((region) => [Number(region.id), region]))

  for (const group of groups) {
    const targetRegionId = regionIdMap.get(Number(group.configRegionId))
    if (!targetRegionId) {
      throw badRequest('配置区域快照不属于该配置版本', {
        configRegionId: group.configRegionId,
      })
    }
    const region = regionMap.get(Number(targetRegionId))
    if (!region) {
      throw badRequest('配置区域快照不属于该配置版本', {
        configRegionId: group.configRegionId,
      })
    }
    const conditions = await loadCropConditionsMap(region.cropId, { transaction })
    const existingRows = await SimulationConfigMetric.findAll({
      where: { configRegionId: region.id },
      transaction,
    })
    const existingMap = new Map(existingRows.map((row) => [row.conditionKey, row]))
    const seen = new Set()
    for (const rawMetric of group.metrics) {
      const conditionKey = normalizeMetricFields(rawMetric)
      if (seen.has(conditionKey)) {
        throw badRequest(`同一区域重复提交阈值条件：${conditionKey}`)
      }
      seen.add(conditionKey)
      const existing = existingMap.get(conditionKey)
      const values = validateMetricUpdate({
        conditionKey,
        existing,
        payload: rawMetric,
        plantingMethod: region.plantingMethod,
        condition: conditions.get(conditionKey) || null,
        regionLabel: region.displayName,
      })
      if (existing) {
        await existing.update(values, { transaction })
      } else {
        await SimulationConfigMetric.create(
          { configRegionId: region.id, conditionKey, ...values },
          { transaction },
        )
      }
    }
  }
}

async function saveMetrics(versionId, payload, user) {
  return sequelize.transaction(async (transaction) => {
    const groups = parseMetricGroups(payload)
    const context = await prepareEditableVersion(versionId, user, { transaction })
    await applyMetricGroupsToVersion(context.version, groups, {
      transaction,
      regionIdMap: context.regionIdMap,
    })
    if (context.adminApprove) {
      await finalizeAdminVersion(context.version, context.farm, user, { transaction })
    }
    const detail = await getVersionDetailInternal(context.version, context.farm, { transaction })
    return { ...detail, adminDirect: context.adminApprove, versionCreated: context.createdNewVersion }
  })
}

function parseResetRegionIds(payload) {
  if (!payload || typeof payload !== 'object') return null
  if (Array.isArray(payload)) {
    return payload.map((id) => normalizeId(id, '配置区域快照ID'))
  }
  const idList = payload.configRegionIds ?? payload.regionIds
  if (Array.isArray(idList)) {
    return idList.map((id) => normalizeId(id, '配置区域快照ID'))
  }
  const singleId = payload.configRegionId ?? payload.regionId ?? payload.farmConfigRegionId
  if (singleId !== undefined && singleId !== null) {
    return [normalizeId(singleId, '配置区域快照ID')]
  }
  return null
}

async function resetMetrics(versionId, payload, user) {
  return sequelize.transaction(async (transaction) => {
    const requestedRegionIds = parseResetRegionIds(payload)
    const context = await prepareEditableVersion(versionId, user, { transaction })
    const regions = await FarmConfigRegion.findAll({
      where: { configVersionId: context.version.id },
      transaction,
    })
    let targets = regions
    if (requestedRegionIds) {
      const mapped = requestedRegionIds.map((id) => context.regionIdMap.get(Number(id)))
      if (mapped.some((id) => !id)) {
        throw badRequest('配置区域快照不属于该配置版本')
      }
      const wanted = new Set(mapped.map(Number))
      targets = regions.filter((region) => wanted.has(Number(region.id)))
      if (targets.length === 0) {
        throw badRequest('没有可重置的区域快照')
      }
    }
    const conditionsByCrop = new Map()
    for (const region of targets) {
      const key = region.cropId ?? null
      if (!conditionsByCrop.has(key)) {
        conditionsByCrop.set(
          key,
          await loadCropConditionsMap(region.cropId, { transaction }),
        )
      }
      await replaceMetricsWithDefaults(region, {
        transaction,
        conditions: conditionsByCrop.get(key),
      })
    }
    if (context.adminApprove) {
      await finalizeAdminVersion(context.version, context.farm, user, { transaction })
    }
    const detail = await getVersionDetailInternal(context.version, context.farm, { transaction })
    return { ...detail, adminDirect: context.adminApprove, versionCreated: context.createdNewVersion }
  })
}

function normalizeDetectorCode(value) {
  const code = normalizeOptionalString(value)
  if (!code) return null
  if (code.length > 50) throw badRequest('侦测器编码不能超过50个字符')
  return code
}

function normalizeDetectorName(value) {
  const name = normalizeOptionalString(value)
  if (!name) return null
  if (name.length > 100) throw badRequest('侦测器名称不能超过100个字符')
  return name
}

function normalizeDetectorScope(value, configRegionId) {
  if (value === undefined || value === null || value === '') {
    return configRegionId ? 'region' : 'external'
  }
  if (!['region', 'external'].includes(value)) {
    throw badRequest('侦测器范围不正确')
  }
  return value
}

function normalizeDetectorStatus(value) {
  if (value === undefined || value === null) return undefined
  if (!['active', 'disabled'].includes(value)) {
    throw badRequest('侦测器状态不正确')
  }
  return value
}

function detectorResponse(detector, version, farm) {
  return {
    ...serializeDetectorRow(detector.toJSON ? detector.toJSON() : detector),
    configVersionId: version.id,
    versionNo: version.versionNo,
    versionStatus: version.status,
    active: Boolean(farm && Number(farm.activeConfigVersionId) === Number(version.id)),
    isActive: Boolean(farm && Number(farm.activeConfigVersionId) === Number(version.id)),
  }
}

async function generateUniqueDetectorCode(baseCode, versionId, transaction) {
  const base = String(baseCode || 'DET').slice(0, 44)
  let candidate = base
  let index = 2
  while (
    await SimulationDetector.findOne({
      where: { configVersionId: versionId, detectorCode: candidate },
      transaction,
    })
  ) {
    candidate = `${base}-${index}`
    index += 1
  }
  return candidate
}

async function generateUniqueDetectorName(baseName, versionId, transaction) {
  const base = Array.from(String(baseName || '模拟侦测器')).slice(0, 90).join('')
  let candidate = base
  let index = 2
  while (
    await SimulationDetector.findOne({
      where: { configVersionId: versionId, name: candidate },
      transaction,
    })
  ) {
    candidate = `${base}${index}`
    index += 1
  }
  return candidate
}

async function getDetectorInCurrentVersion(detectorId, context, transaction) {
  const detector = await SimulationDetector.findOne({
    where: { id: detectorId, configVersionId: context.version.id },
    transaction,
  })
  if (!detector) {
    throw new AppError(40401, '侦测器不存在或不属于当前配置', 404)
  }
  return detector
}

async function addDetector(versionId, payload, user) {
  return sequelize.transaction(async (transaction) => {
    const rawRegionId =
      payload?.configRegionId ?? payload?.regionId ?? payload?.farmConfigRegionId
    const configRegionId =
      rawRegionId === undefined || rawRegionId === null || rawRegionId === ''
        ? null
        : normalizeId(rawRegionId, '配置区域快照ID')
    const scope = normalizeDetectorScope(
      payload?.scope ?? payload?.detectorScope,
      configRegionId,
    )
    const status = normalizeDetectorStatus(payload?.status) || 'active'
    const remark = normalizeOptionalString(payload?.remark)
    if (remark && remark.length > 255) throw badRequest('侦测器备注不能超过255个字符')

    const context = await prepareEditableVersion(versionId, user, { transaction })
    let region = null
    let climate = null
    if (scope === 'external') {
      const existing = await SimulationDetector.findOne({
        where: { configVersionId: context.version.id, detectorScope: 'external' },
        transaction,
      })
      if (existing) {
        throw conflict('每个农场只能配置一个外部气候侦测器', { detectorId: existing.id })
      }
      climate = await ClimateLocation.findByPk(
        context.version.climateLocationId ?? context.farm.climateLocationId,
        { transaction },
      )
    } else {
      if (!configRegionId) throw badRequest('区域侦测器必须指定区域')
      const targetRegionId = context.regionIdMap.get(Number(configRegionId))
      if (!targetRegionId) {
        throw badRequest('配置区域快照不属于该配置版本')
      }
      region = await FarmConfigRegion.findOne({
        where: { id: targetRegionId, configVersionId: context.version.id },
        transaction,
      })
      if (!region) throw badRequest('配置区域快照不属于该配置版本')
      if (region.plantingMethod === 'open_field') {
        throw badRequest('露天种植区域无需新增模拟侦测器，直接使用外部气候侦测器')
      }
      const existing = await SimulationDetector.findOne({
        where: { configRegionId: region.id, detectorScope: 'region' },
        transaction,
      })
      if (existing) {
        throw conflict('每个区域最多配置一个模拟侦测器', { detectorId: existing.id })
      }
    }

    const providedCode = normalizeDetectorCode(payload?.detectorCode)
    const providedName = normalizeDetectorName(payload?.name)
    if (providedCode) {
      const duplicateCode = await SimulationDetector.findOne({
        where: { configVersionId: context.version.id, detectorCode: providedCode },
        transaction,
      })
      if (duplicateCode) {
        throw conflict('同一农场内侦测器编码已存在', { detectorCode: providedCode })
      }
    }
    const baseCode =
      scope === 'external'
        ? `DET-E${context.farm.id}`
        : `DET-R${region.sourceRegionId ?? region.id}`
    const baseName =
      scope === 'external'
        ? `${climate?.name || '农场'}外部气候侦测器`
        : `${region.displayName}侦测器`
    const detectorCode =
      providedCode ||
      (await generateUniqueDetectorCode(baseCode, context.version.id, transaction))
    const name =
      providedName ||
      (await generateUniqueDetectorName(baseName, context.version.id, transaction))

    const detector = await SimulationDetector.create(
      {
        configVersionId: context.version.id,
        configRegionId: region?.id ?? null,
        detectorScope: scope,
        detectorCode,
        name,
        metricKey: null,
        status,
        remark,
      },
      { transaction },
    )
    return detectorResponse(detector, context.version, context.farm)
  })
}

async function updateDetector(versionId, detectorIdInput, payload, user) {
  const detectorId = normalizeId(detectorIdInput, '侦测器ID')
  return sequelize.transaction(async (transaction) => {
    const context = await prepareEditableVersion(versionId, user, { transaction })
    const detector = await getDetectorInCurrentVersion(detectorId, context, transaction)
    const updates = {}
    if (payload?.detectorCode !== undefined) {
      const detectorCode = normalizeDetectorCode(payload.detectorCode)
      if (!detectorCode) throw badRequest('侦测器编码不能为空')
      if (detectorCode !== detector.detectorCode) {
        const duplicate = await SimulationDetector.findOne({
          where: {
            configVersionId: context.version.id,
            detectorCode,
            id: { [Op.ne]: detector.id },
          },
          transaction,
        })
        if (duplicate) {
          throw conflict('同一农场内侦测器编码已存在', { detectorCode })
        }
      }
      updates.detectorCode = detectorCode
    }
    if (payload?.name !== undefined) {
      const name = normalizeDetectorName(payload.name)
      if (!name) throw badRequest('侦测器名称不能为空')
      updates.name = name
    }
    if (payload?.status !== undefined) {
      updates.status = normalizeDetectorStatus(payload.status)
    }
    if (payload?.remark !== undefined) {
      const remark = normalizeOptionalString(payload.remark)
      if (remark && remark.length > 255) throw badRequest('侦测器备注不能超过255个字符')
      updates.remark = remark
    }
    if (Object.keys(updates).length === 0) {
      throw badRequest('请提供需要修改的字段')
    }
    await detector.update(updates, { transaction })
    return detectorResponse(detector, context.version, context.farm)
  })
}

async function deleteDetector(versionId, detectorIdInput, user) {
  const detectorId = normalizeId(detectorIdInput, '侦测器ID')
  return sequelize.transaction(async (transaction) => {
    const context = await prepareEditableVersion(versionId, user, { transaction })
    const detector = await getDetectorInCurrentVersion(detectorId, context, transaction)
    const result = {
      ...serializeDetectorRow(detector.toJSON()),
      deleted: true,
      configVersionId: context.version.id,
      versionNo: context.version.versionNo,
      versionStatus: context.version.status,
    }
    await detector.destroy({ transaction })
    result.versionStatus = context.version.status
    result.active = Boolean(
      context.farm && Number(context.farm.activeConfigVersionId) === Number(context.version.id),
    )
    result.isActive = result.active
    return result
  })
}

async function ensureAllMetricsPresent(version, options = {}) {
  const regions = await FarmConfigRegion.findAll({
    where: { configVersionId: version.id },
    transaction: options.transaction,
  })
  for (const region of regions) {
    const count = await SimulationConfigMetric.count({
      where: { configRegionId: region.id },
      transaction: options.transaction,
    })
    if (count < CONDITION_DEFINITIONS.length) {
      const conditions = await loadCropConditionsMap(region.cropId, {
        transaction: options.transaction,
      })
      const existingKeys = new Set(
        (
          await SimulationConfigMetric.findAll({
            where: { configRegionId: region.id },
            attributes: ['conditionKey'],
            transaction: options.transaction,
          })
        ).map((row) => row.conditionKey),
      )
      const rows = CONDITION_DEFINITIONS.filter((def) => !existingKeys.has(def.key)).map((def) => ({
        configRegionId: region.id,
        ...buildMetricRowWithoutIds(
          def.key,
          def,
          buildDefaultMetricValues(def, conditions.get(def.key), region.plantingMethod),
        ),
      }))
      if (rows.length > 0) {
        await SimulationConfigMetric.bulkCreate(rows, { transaction: options.transaction })
      }
    }
  }
}

async function submitVersion(versionId, payload = {}, user) {
  void payload
  const initial = await FarmConfigVersion.findByPk(versionId)
  if (!initial) throw new AppError(40401, '配置不存在', 404)
  const farm = await getFarmEntity(initial.farmId)
  ensureOwnerOrAdmin(user, farm, '无权访问该配置')
  const { version } = await getOrCreateDraftVersion(farm, user)
  await ensureAllMetricsPresent(version)
  return {
    ...serializeVersionSummary(version, farm, { latestVersion: version }),
    approvalId: null,
    adminDirect: false,
    noApprovalRequired: true,
    message: '2.1 已取消配置版本审批，请在农场页提交模拟前置审批',
  }
}

async function deleteCurrentConfig(versionIdInput, user) {
  const versionId = normalizeId(versionIdInput, '配置ID')
  return sequelize.transaction(async (transaction) => {
    const initial = await FarmConfigVersion.findByPk(versionId, { transaction })
    if (!initial) throw new AppError(40401, '配置不存在', 404)
    const farm = await getFarmEntity(initial.farmId, { transaction, lock: true })
    ensureOwnerOrAdmin(user, farm, '无权删除该配置')
    if (farm.approvalStatus !== 'approved') {
      throw conflict('农场审批通过后才能维护配置', { approvalStatus: farm.approvalStatus })
    }
    if (farm.status !== 'active') {
      throw conflict('农场已停用，不能删除配置', { status: farm.status })
    }
    await assertNoActiveSimulation(farm, { transaction })
    const { version } = await getOrCreateDraftVersion(farm, user, { transaction })
    if (Number(version.id) !== Number(versionId)) {
      throw conflict('只能删除当前唯一配置')
    }
    const batchCount = await PlantingBatch.count({
      where: { farmId: farm.id },
      transaction,
    })
    if (batchCount > 0) {
      throw conflict('农场已创建种植批次，当前配置不可删除', { batchCount })
    }
    const runCount = await SimulationRun.count({
      where: { farmId: farm.id },
      transaction,
    })
    if (runCount > 0) {
      throw conflict('农场已有模拟运行记录，当前配置不可删除', { runCount })
    }
    await ApprovalRequest.update(
      { status: 'voided', comment: '配置已删除，未完成的模拟审批自动作废' },
      {
        where: {
          farmId: farm.id,
          requestType: 'simulation_approval',
          status: 'pending',
        },
        transaction,
      },
    )
    await SimulationDetector.destroy({
      where: { configVersionId: version.id },
      transaction,
    })
    await FarmConfigRegion.destroy({
      where: { configVersionId: version.id },
      transaction,
    })
    await FarmConfigVersion.destroy({ where: { id: version.id }, transaction })
    await farm.update(
      { activeConfigVersionId: null, simulationCurrentDate: null },
      { transaction },
    )
    return { deleted: true, configVersionId: Number(version.id) }
  })
}

module.exports = {
  // 常量 & 基础
  hasAdminRole,
  ensureAdminRole,
  getActorId,
  ensureOwnerOrAdmin,
  loadUsersMap,
  loadClimatesMap,
  loadCropsMap,
  // 作物/阈值工具
  loadCropConditionsMap,
  buildDefaultMetricValues,
  buildMetricsViewForConfigRegions,
  serializeMetricRow,
  serializeDetectorRow,
  // 版本查询/序列化
  findLatestVersion,
  findCurrentConfigVersion,
  findPendingVersion,
  assertNoPendingVersion,
  assertNoActiveSimulation,
  serializeVersionSummary,
  getVersionDetail,
  listVersions,
  createVersion,
  createInitialConfigVersion,
  createNextDraftVersion,
  getOrCreateDraftVersion,
  finalizeAdminVersion,
  approvePendingConfigVersion,
  rejectPendingConfigVersion,
  // 快照同步
  syncSnapshotWithLiveRegions,
  recalculateMetricsForSnapshotRegion,
  deleteSnapshotRegionCascade,
  prepareEditableVersion,
  // 阈值 & 侦测器 & 提交
  saveMetrics,
  resetMetrics,
  addDetector,
  updateDetector,
  deleteDetector,
  submitVersion,
  deleteCurrentConfig,
}

const { Op } = require('sequelize')
const {
  sequelize,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  Crop,
  PlantingBatch,
  ClimateLocation,
} = require('../models')
const AppError = require('../utils/AppError')
const scopeService = require('./scopeService')
const farmConfigService = require('./farmConfigService')
const configService = require('./configService')
const { findReferenceSources } = require('../utils/referenceCheck')
const { toZonedIsoString } = require('../utils/datetime')
const { normalizeOptionalString, normalizeRequiredString } = require('../utils/validators')
const {
  ACTIVE_BATCH_STATUSES,
  PLANTING_METHODS,
  PLANTING_METHOD_LABELS,
  CARRIER_FACILITIES,
  REGION_STATUSES,
  isSoillessMethod,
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

function parseOptionalSortNo(value) {
  if (value === undefined || value === null || value === '') return undefined
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0 || number > 4294967295) {
    throw badRequest('排序号格式不正确')
  }
  return number
}

function parseNotes(value) {
  const notes = normalizeOptionalString(value)
  if (notes && notes.length > 2000) throw badRequest('种植注意事项不能超过2000个字符')
  return notes
}

function assertFarmMaintainable(farm, actionLabel = '维护区域') {
  if (farm.approvalStatus !== 'approved') {
    throw conflict(`农场审批通过后才能${actionLabel}`, {
      approvalStatus: farm.approvalStatus,
      status: farm.status,
    })
  }
  if (farm.status !== 'active') {
    throw conflict(`农场已停用，启用后才能${actionLabel}`, { status: 'disabled' })
  }
}

// 区域继承农场气候；新增/编辑区域前校验农场气候场景对负责人可见且未停用。
async function assertFarmClimateUsable(farm, transaction) {
  if (!farm.climateLocationId) {
    throw conflict('农场尚未选择气候场景，无法维护区域', { farmId: farm.id })
  }
  const climate = await ClimateLocation.findByPk(farm.climateLocationId, { transaction })
  if (!climate) {
    throw conflict('农场关联的气候场景不存在，请先调整农场气候场景', {
      climateLocationId: farm.climateLocationId,
    })
  }
  const visible =
    Boolean(climate.isBuiltin) || Number(climate.ownerUserId) === Number(farm.ownerUserId)
  if (!visible) {
    throw conflict('农场关联的气候场景对负责人不可见，请先调整农场气候场景', {
      climateLocationId: climate.id,
    })
  }
  if (climate.status !== 'active') {
    throw conflict('农场关联的气候场景已停用，请先调整农场气候场景', {
      climateLocationId: climate.id,
    })
  }
  return climate
}

async function getGenericTerms() {
  const runtime = await configService.getSimulationRuntimeConfig()
  return Array.isArray(runtime.genericVarietyTerms) ? runtime.genericVarietyTerms : []
}

// Excel 列字母：1->A, 26->Z, 27->AA。
function indexToLetters(index) {
  let number = Number(index)
  let result = ''
  while (number > 0) {
    number -= 1
    result = String.fromCharCode(65 + (number % 26)) + result
    number = Math.floor(number / 26)
  }
  return result || 'A'
}

function fitDisplayName(base, suffix) {
  const maxBaseLength = 150 - Array.from(suffix).length
  return Array.from(base).slice(0, Math.max(1, maxBaseLength)).join('') + suffix
}

/**
 * 2.1 区域显示名算法：
 * - 品种为空或命中泛化词：基名只用作物名，泛化词不进入标题并置 generic_warning；
 * - 不再按作物是否重名判断，所有区域按创建顺序统一追加 `[A区]`、`[B区]`、`[C区]`；
 * - 仍然冲突则继续递增字母，保证农场内 display_name 唯一。
 */
function generateRegionNaming({ crop, regions, excludeRegionId = null, genericTerms = [] }) {
  const others = regions.filter(
    (region) => Number(region.id) !== Number(excludeRegionId),
  )
  const variety = normalizeOptionalString(crop.variety)
  const varietyLabel = variety
  const genericWarning = Boolean(variety && genericTerms.includes(variety))
  const base = variety && !genericWarning ? `${crop.name}(${variety})` : crop.name
  const usedNames = new Set(others.map((region) => region.displayName))

  let letterIndex
  if (excludeRegionId !== null && excludeRegionId !== undefined) {
    const ordered = [...regions].sort((a, b) => Number(a.id) - Number(b.id))
    const currentIndex = ordered.findIndex(
      (region) => Number(region.id) === Number(excludeRegionId),
    )
    letterIndex = currentIndex >= 0 ? currentIndex + 1 : others.length + 1
  } else {
    letterIndex = others.length + 1
  }
  let displayName = fitDisplayName(base, `[${indexToLetters(letterIndex)}区]`)
  while (usedNames.has(displayName)) {
    letterIndex += 1
    displayName = fitDisplayName(base, `[${indexToLetters(letterIndex)}区]`)
  }
  return { displayName, varietyLabel, genericWarning }
}

async function loadCropsMap(cropIds) {
  const ids = [...new Set(cropIds.filter(Boolean).map(Number))]
  const map = new Map()
  if (ids.length === 0) return map
  const crops = await Crop.findAll({
    where: { id: { [Op.in]: ids } },
    attributes: ['id', 'name', 'variety', 'growthCycleDays', 'status', 'requirements'],
  })
  crops.forEach((crop) => map.set(Number(crop.id), crop))
  return map
}

async function loadActiveBatches(regions, options = {}) {
  const activeByRegion = new Map()
  const countByRegion = new Map()
  if (regions.length === 0) return { activeByRegion, countByRegion }
  const regionIds = regions.map((region) => region.id)
  const batches = await PlantingBatch.findAll({
    where: {
      regionId: { [Op.in]: regionIds },
      growthStatus: { [Op.in]: ACTIVE_BATCH_STATUSES },
    },
    order: [
      ['plantingDate', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction: options.transaction,
  })
  batches.forEach((batch) => {
    const key = Number(batch.regionId)
    countByRegion.set(key, (countByRegion.get(key) || 0) + 1)
    if (!activeByRegion.has(key)) {
      activeByRegion.set(key, {
        id: batch.id,
        batchNo: batch.batchNo,
        batchName: batch.batchName,
        growthStatus: batch.growthStatus,
        riskStatus: batch.riskStatus,
        plantingDate: batch.plantingDate,
        expectedHarvestDate: batch.expectedHarvestDate,
        area: toNumberOrNull(batch.area),
        ownerUserId: batch.ownerUserId,
      })
    }
  })
  return { activeByRegion, countByRegion }
}

function serializeRegionSummary(region, { crop = null, farmName = null, activeBatch = null, activeBatchCount = 0 } = {}) {
  return {
    id: region.id,
    farmId: region.farmId,
    farmName,
    cropId: region.cropId ?? null,
    cropName: crop?.name ?? null,
    cropVariety: crop?.variety ?? null,
    displayName: region.displayName,
    varietyLabel: region.varietyLabel ?? null,
    genericWarning: Boolean(region.genericWarning),
    area: toNumberOrNull(region.area),
    plantingMethod: region.plantingMethod ?? null,
    plantingMethodLabel: PLANTING_METHOD_LABELS[region.plantingMethod] || null,
    carrierFacility: region.carrierFacility ?? null,
    plantingNotes: region.plantingNotes ?? null,
    status: region.status,
    sortNo: Number(region.sortNo || 0),
    activeBatch,
    activeBatchCount: Number(activeBatchCount || 0),
    createdAt: toZonedIsoString(region.createdAt),
    updatedAt: toZonedIsoString(region.updatedAt),
  }
}

async function buildRegionSummaries(regions, options = {}) {
  if (regions.length === 0) return []
  const cropMap = await loadCropsMap(regions.map((region) => region.cropId))
  const farmIds = [...new Set(regions.map((region) => region.farmId))]
  const farms =
    options.farmMap ||
    new Map(
      (
        await Farm.findAll({
          where: { id: { [Op.in]: farmIds } },
          attributes: ['id', 'name'],
          transaction: options.transaction,
        })
      ).map((farm) => [Number(farm.id), farm]),
    )
  const { activeByRegion, countByRegion } = await loadActiveBatches(regions, {
    transaction: options.transaction,
  })
  return regions.map((region) =>
    serializeRegionSummary(region, {
      crop: cropMap.get(Number(region.cropId)) || null,
      farmName: farms.get(Number(region.farmId))?.name || null,
      activeBatch: activeByRegion.get(Number(region.id)) || null,
      activeBatchCount: countByRegion.get(Number(region.id)) || 0,
    }),
  )
}

async function listRegionsForFarm(farmId, options = {}) {
  const regions = await FarmRegion.findAll({
    where: { farmId },
    order: [
      ['sortNo', 'ASC'],
      ['id', 'ASC'],
    ],
    transaction: options.transaction,
  })
  const farm = options.farm || (await Farm.findByPk(farmId, { attributes: ['id', 'name'], transaction: options.transaction }))
  return buildRegionSummaries(regions, {
    transaction: options.transaction,
    farmMap: farm ? new Map([[Number(farm.id), farm]]) : new Map(),
  })
}

async function listRegions(user, query = {}) {
  const where = {}
  if (query.farmId) {
    const farm = await scopeService.getScopedFarm(Number(query.farmId), user)
    where.farmId = farm.id
  } else if (!scopeService.isAdmin(user)) {
    const farmIds = await scopeService.getAccessibleFarmIds(user)
    if (farmIds.length === 0) return { list: [], total: 0 }
    where.farmId = { [Op.in]: farmIds }
  }
  if (query.cropId) where.cropId = normalizeId(query.cropId, '作物ID')
  if (query.status) {
    if (!REGION_STATUSES.includes(query.status)) throw badRequest('区域状态不正确')
    where.status = query.status
  }
  if (query.plantingMethod) {
    if (!PLANTING_METHODS.includes(query.plantingMethod)) {
      throw badRequest('种植方式不正确')
    }
    where.plantingMethod = query.plantingMethod
  }

  const order = [
    ['farmId', 'ASC'],
    ['sortNo', 'ASC'],
    ['id', 'ASC'],
  ]
  const paginated = query.page !== undefined || query.pageSize !== undefined
  let regions
  let total
  let pageInfo = {}
  if (paginated) {
    // 区域列表在农场详情页允许一次取较多区域（前端使用 pageSize=200），上限 500。
    const page = Math.max(1, Number.parseInt(query.page, 10) || 1)
    const pageSize = Math.min(500, Math.max(1, Number.parseInt(query.pageSize, 10) || 10))
    const result = await FarmRegion.findAndCountAll({
      where,
      order,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    })
    regions = result.rows
    total = result.count
    pageInfo = { page, pageSize }
  } else {
    regions = await FarmRegion.findAll({ where, order })
    total = regions.length
  }
  const list = await buildRegionSummaries(regions)
  return { list, total, ...pageInfo }
}

async function getRegionScopedEntity(regionId, user, options = {}) {
  const initial = await FarmRegion.findByPk(regionId, { transaction: options.transaction })
  if (!initial) throw new AppError(40401, '区域不存在', 404)
  const farm = await Farm.findByPk(initial.farmId, {
    transaction: options.transaction,
    lock: options.lockFarm && options.transaction ? options.transaction.LOCK.UPDATE : undefined,
  })
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该区域')
  const region = await FarmRegion.findByPk(regionId, {
    transaction: options.transaction,
    lock: options.lockRegion && options.transaction ? options.transaction.LOCK.UPDATE : undefined,
  })
  if (!region) throw new AppError(40401, '区域不存在', 404)
  return { region, farm }
}

async function getRegionDetail(regionId, user) {
  const { region, farm } = await getRegionScopedEntity(regionId, user)
  const crop = region.cropId
    ? await Crop.findByPk(region.cropId, {
        attributes: ['id', 'name', 'variety', 'growthCycleDays', 'status', 'requirements'],
      })
    : null
  const allRegions = await FarmRegion.findAll({
    where: { farmId: farm.id },
    attributes: ['id', 'area', 'status'],
  })
  const usedArea = roundArea(allRegions.reduce((sum, item) => sum + Number(item.area || 0), 0))
  const otherArea = roundArea(
    allRegions
      .filter((item) => Number(item.id) !== Number(region.id))
      .reduce((sum, item) => sum + Number(item.area || 0), 0),
  )
  const totalArea = toNumberOrNull(farm.totalArea) || 0
  const batchCount = await PlantingBatch.count({ where: { regionId: region.id } })
  const { activeByRegion, countByRegion } = await loadActiveBatches([region])
  const activeBatch = activeByRegion.get(Number(region.id)) || null
  const activeBatchCount = countByRegion.get(Number(region.id)) || 0

  const latestVersion = await FarmConfigVersion.findOne({
    where: { farmId: farm.id },
    order: [
      ['versionNo', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  let configRegion = null
  if (latestVersion) {
    configRegion = await FarmConfigRegion.findOne({
      where: { configVersionId: latestVersion.id, sourceRegionId: region.id },
    })
    if (!configRegion) {
      configRegion = await FarmConfigRegion.findOne({
        where: { configVersionId: latestVersion.id, displayName: region.displayName },
      })
    }
  }
  let metricsView = null
  if (configRegion) {
    metricsView = await farmConfigService.buildMetricsViewForConfigRegions([configRegion])
  }
  const regionBasic = serializeRegionSummary(region, {
    crop,
    farmName: farm.name,
    activeBatch,
    activeBatchCount,
  })
  const activeVersion = farm.activeConfigVersionId
    ? await FarmConfigVersion.findByPk(farm.activeConfigVersionId)
    : null

  return {
    ...regionBasic,
    farm: {
      id: farm.id,
      name: farm.name,
      ownerUserId: farm.ownerUserId,
      status: farm.status,
      approvalStatus: farm.approvalStatus,
      climateLocationId: farm.climateLocationId ?? null,
      totalArea,
      activeConfigVersionId: farm.activeConfigVersionId ?? null,
    },
    crop: crop
      ? {
          id: crop.id,
          name: crop.name,
          variety: crop.variety ?? null,
          growthCycleDays: crop.growthCycleDays ?? null,
          status: crop.status,
          requirements: crop.requirements ?? null,
        }
      : null,
    batchCount,
    usedArea,
    remainingArea: roundArea(totalArea - usedArea),
    availableAreaForEdit: roundArea(totalArea - otherArea),
    configVersionId: latestVersion?.id ?? null,
    configVersionNo: latestVersion?.versionNo ?? null,
    configVersionStatus: latestVersion?.status ?? null,
    latestVersionStatus: latestVersion?.status ?? null,
    configRegionId: configRegion?.id ?? null,
    activeConfigVersionId: farm.activeConfigVersionId ?? null,
    activeConfigVersion: activeVersion
      ? { id: activeVersion.id, versionNo: activeVersion.versionNo, status: activeVersion.status }
      : null,
    metrics: metricsView ? metricsView.metricsByRegionId.get(Number(configRegion.id)) || [] : [],
    detectors: metricsView ? metricsView.detectorsByRegionId.get(Number(configRegion.id)) || [] : [],
  }
}

async function createRegion(farmIdInput, payload = {}, user) {
  const farmId = normalizeId(farmIdInput, '农场ID')
  const created = await sequelize.transaction(async (transaction) => {
    const farm = await Farm.findByPk(farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该农场')
    assertFarmMaintainable(farm, '新增区域')
    await assertFarmClimateUsable(farm, transaction)

    const cropId = normalizeId(payload.cropId, '作物ID')
    const crop = await Crop.findByPk(cropId, { transaction })
    if (!crop || crop.status !== 'active') {
      throw badRequest('作物不存在或已停用', { cropId })
    }
    const area = normalizeAreaValue(payload.area, '区域面积')
    if (!PLANTING_METHODS.includes(payload.plantingMethod)) {
      throw badRequest('种植方式不正确')
    }
    const plantingMethod = payload.plantingMethod
    let carrierFacility = null
    const providedCarrier = normalizeOptionalString(payload.carrierFacility)
    if (isSoillessMethod(plantingMethod)) {
      if (providedCarrier && !CARRIER_FACILITIES.includes(providedCarrier)) {
        throw badRequest('承载设施不正确')
      }
      carrierFacility = providedCarrier || 'climate_controlled'
    } else if (providedCarrier) {
      throw badRequest('仅无土栽培可设置承载设施')
    }
    const sortNo = parseOptionalSortNo(payload.sortNo) ?? 0
    let plantingNotes
    if (payload.plantingNotes === undefined || payload.plantingNotes === null || payload.plantingNotes === '') {
      plantingNotes = normalizeOptionalString(crop.requirements)
    } else {
      plantingNotes = parseNotes(payload.plantingNotes)
    }

    const existingRegions = await FarmRegion.findAll({
      where: { farmId: farm.id },
      attributes: ['id', 'cropId', 'displayName', 'area', 'status'],
      transaction,
    })
    const usedArea = roundArea(
      existingRegions.reduce((sum, region) => sum + Number(region.area || 0), 0),
    )
    const totalArea = toNumberOrNull(farm.totalArea) || 0
    const remainingArea = roundArea(totalArea - usedArea)
    if (remainingArea <= 0 || area > remainingArea + 1e-6) {
      throw badRequest(`区域面积超过农场剩余可用面积（剩余 ${Math.max(remainingArea, 0)} 亩）`, {
        totalArea,
        usedArea,
        remainingArea: Math.max(remainingArea, 0),
      })
    }

    const genericTerms = await getGenericTerms()
    const naming = generateRegionNaming({
      crop,
      regions: existingRegions,
      genericTerms,
    })
    const duplicate = existingRegions.find((region) => region.displayName === naming.displayName)
    if (duplicate) {
      throw conflict('同一农场下区域显示名已存在，请重试')
    }

    const { version, created: versionCreated } = await farmConfigService.getOrCreateDraftVersion(
      farm,
      user,
      { transaction },
    )
    const region = await FarmRegion.create(
      {
        farmId: farm.id,
        cropId,
        displayName: naming.displayName,
        varietyLabel: naming.varietyLabel,
        genericWarning: naming.genericWarning,
        area,
        plantingMethod,
        carrierFacility,
        plantingNotes,
        status: 'active',
        sortNo,
      },
      { transaction },
    )
    await farmConfigService.syncSnapshotWithLiveRegions(version, farm, { transaction })
    // 管理员直接新增区域且原先没有 draft：按设计规则4直接生效；已有 draft 时保留草稿等待提交。
    if (farmConfigService.hasAdminRole(user) && versionCreated) {
      await farmConfigService.finalizeAdminVersion(version, farm, user, {
        transaction,
        comment: '管理员新增区域，自动通过',
      })
    }
    return region.id
  })
  return getRegionDetail(created, user)
}

async function updateRegion(regionIdInput, payload = {}, user) {
  const regionId = normalizeId(regionIdInput, '区域ID')
  await sequelize.transaction(async (transaction) => {
    const { region, farm } = await getRegionScopedEntity(regionId, user, {
      transaction,
      lockFarm: true,
      lockRegion: true,
    })
    assertFarmMaintainable(farm, '修改区域')
    await assertFarmClimateUsable(farm, transaction)

    const updates = {}
    let cropChanged = false
    let targetCrop = null
    let targetMethod = region.plantingMethod ?? null

    if (payload.cropId !== undefined && payload.cropId !== null) {
      const cropId = normalizeId(payload.cropId, '作物ID')
      if (Number(region.cropId) !== cropId) {
        targetCrop = await Crop.findByPk(cropId, { transaction })
        if (!targetCrop || targetCrop.status !== 'active') {
          throw badRequest('作物不存在或已停用', { cropId })
        }
        updates.cropId = cropId
        cropChanged = true
      }
    }
    if (payload.area !== undefined) {
      const area = normalizeAreaValue(payload.area, '区域面积')
      const allRegions = await FarmRegion.findAll({
        where: { farmId: farm.id },
        attributes: ['id', 'area'],
        transaction,
      })
      const otherArea = roundArea(
        allRegions
          .filter((item) => Number(item.id) !== Number(region.id))
          .reduce((sum, item) => sum + Number(item.area || 0), 0),
      )
      const totalArea = toNumberOrNull(farm.totalArea) || 0
      const maxArea = roundArea(totalArea - otherArea)
      if (area > maxArea + 1e-6) {
        throw badRequest(`区域面积超过农场可用面积（最多可设 ${Math.max(maxArea, 0)} 亩）`, {
          availableArea: Math.max(maxArea, 0),
          totalArea,
          otherArea,
        })
      }
      updates.area = area
    }
    if (payload.plantingMethod !== undefined && payload.plantingMethod !== null) {
      if (!PLANTING_METHODS.includes(payload.plantingMethod)) {
        throw badRequest('种植方式不正确')
      }
      targetMethod = payload.plantingMethod
      if (payload.plantingMethod !== region.plantingMethod) {
        updates.plantingMethod = payload.plantingMethod
      }
    }
    if (payload.carrierFacility !== undefined) {
      const providedCarrier = normalizeOptionalString(payload.carrierFacility)
      if (isSoillessMethod(targetMethod)) {
        if (providedCarrier && !CARRIER_FACILITIES.includes(providedCarrier)) {
          throw badRequest('承载设施不正确')
        }
        updates.carrierFacility = providedCarrier || 'climate_controlled'
      } else {
        if (providedCarrier) throw badRequest('仅无土栽培可设置承载设施')
        updates.carrierFacility = null
      }
    } else if (targetMethod !== (region.plantingMethod ?? null)) {
      if (isSoillessMethod(targetMethod)) {
        updates.carrierFacility = isSoillessMethod(region.plantingMethod)
          ? region.carrierFacility || 'climate_controlled'
          : 'climate_controlled'
      } else {
        updates.carrierFacility = null
      }
    }
    if (payload.plantingNotes !== undefined) {
      updates.plantingNotes = parseNotes(payload.plantingNotes)
    }
    if (payload.status !== undefined) {
      if (!REGION_STATUSES.includes(payload.status)) throw badRequest('区域状态不正确')
      updates.status = payload.status
    }
    if (payload.sortNo !== undefined) {
      const sortNo = parseOptionalSortNo(payload.sortNo)
      if (sortNo !== undefined) updates.sortNo = sortNo
    }
    if (Object.keys(updates).length === 0) {
      throw badRequest('请提供需要修改的字段')
    }

    if (cropChanged) {
      const existingRegions = await FarmRegion.findAll({
        where: { farmId: farm.id },
        attributes: ['id', 'cropId', 'displayName'],
        transaction,
      })
      const genericTerms = await getGenericTerms()
      const naming = generateRegionNaming({
        crop: targetCrop,
        regions: existingRegions,
        excludeRegionId: region.id,
        genericTerms,
      })
      const duplicate = existingRegions.find(
        (item) =>
          Number(item.id) !== Number(region.id) && item.displayName === naming.displayName,
      )
      if (duplicate) throw conflict('同一农场下区域显示名已存在，请重试')
      updates.displayName = naming.displayName
      updates.varietyLabel = naming.varietyLabel
      updates.genericWarning = naming.genericWarning
    }

    const { version, created: versionCreated } = await farmConfigService.getOrCreateDraftVersion(
      farm,
      user,
      { transaction },
    )
    await region.update(updates, { transaction })
    await farmConfigService.syncSnapshotWithLiveRegions(version, farm, { transaction })
    if (farmConfigService.hasAdminRole(user) && versionCreated) {
      await farmConfigService.finalizeAdminVersion(version, farm, user, {
        transaction,
        comment: '管理员修改区域，自动通过',
      })
    }
  })
  return getRegionDetail(regionId, user)
}

async function deleteRegion(regionIdInput, user) {
  const regionId = normalizeId(regionIdInput, '区域ID')
  return sequelize.transaction(async (transaction) => {
    const { region, farm } = await getRegionScopedEntity(regionId, user, {
      transaction,
      lockFarm: true,
      lockRegion: true,
    })
    assertFarmMaintainable(farm, '删除区域')

    const references = await findReferenceSources(
      region.id,
      [
        { table: 'planting_batches', column: 'region_id', label: '种植批次' },
        { table: 'simulation_warnings', column: 'region_id', label: '预警记录' },
        { table: 'environment_observations', column: 'region_id', label: '环境观测' },
      ],
      { transaction },
    )
    if (references.length > 0) {
      throw conflict(
        `该区域已被以下数据引用：${references.join('、')}，不能删除，可改为停用。`,
        { references },
      )
    }

    const { version, created: versionCreated } = await farmConfigService.getOrCreateDraftVersion(
      farm,
      user,
      { transaction },
    )
    const displayName = region.displayName
    await region.destroy({ transaction })
    await farmConfigService.syncSnapshotWithLiveRegions(version, farm, { transaction })
    if (farmConfigService.hasAdminRole(user) && versionCreated) {
      await farmConfigService.finalizeAdminVersion(version, farm, user, {
        transaction,
        comment: '管理员删除区域，自动通过',
      })
    }
    const remaining = await FarmRegion.findAll({
      where: { farmId: farm.id },
      attributes: ['area'],
      transaction,
    })
    const usedArea = roundArea(
      remaining.reduce((sum, item) => sum + Number(item.area || 0), 0),
    )
    const totalArea = toNumberOrNull(farm.totalArea) || 0
    return {
      id: region.id,
      farmId: farm.id,
      displayName,
      deleted: true,
      totalArea,
      usedArea,
      remainingArea: roundArea(totalArea - usedArea),
      configVersionId: version.id,
      configVersionNo: version.versionNo,
      versionStatus: version.status,
      active: Number(farm.activeConfigVersionId) === Number(version.id),
      isActive: Number(farm.activeConfigVersionId) === Number(version.id),
    }
  })
}

module.exports = {
  generateRegionNaming,
  indexToLetters,
  listRegions,
  listRegionsForFarm,
  getRegionDetail,
  createRegion,
  updateRegion,
  deleteRegion,
}

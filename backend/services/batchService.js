const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  Crop,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  PlantingBatch,
  CropOperationTemplate,
  FarmingRecord,
  HarvestRecord,
  User,
} = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { normalizeOptionalString } = require('../utils/validators')
const { getDateKeyInTimeZone } = require('../utils/datetime')
const { shiftDateString } = require('../utils/timeRange')
const configService = require('./configService')
const scopeService = require('./scopeService')
const {
  parseId,
  parseOptionalId,
  parseEnumValue,
  parseDateOnly,
  parseDateRange,
  dateRangeWhere,
  assertTwoDecimals,
  round2,
  toDateOnly,
  toNumberOrNull,
  iso,
  getUserWithRoles,
  isOrdinaryUser,
  assertEligibleUser,
  serializeUserBrief,
  truncate,
} = require('./productionHelpers')

const GROWTH_STATUSES = ['planned', 'growing', 'harvested']
const RISK_STATUSES = ['normal', 'warning', 'affected']
const ACTIVE_GROWTH_STATUSES = ['planned', 'growing']

const BATCH_REFERENCES = [
  { table: 'farming_records', column: 'batch_id', label: '农事记录' },
  { table: 'harvest_records', column: 'batch_id', label: '采收记录' },
  { table: 'simulation_warnings', column: 'batch_id', label: '模拟预警' },
  { table: 'simulation_run_batches', column: 'batch_id', label: '模拟运行快照' },
]

function emptyPage(page, pageSize) {
  return { list: [], total: 0, page, pageSize }
}

async function resolveSingleActiveBatchConfig() {
  try {
    const runtime = await configService.getSimulationRuntimeConfig()
    return runtime
  } catch (error) {
    // 读取系统配置失败时使用设计默认口径（强制单活动批次），避免绕过约束。
    return { singleActiveBatchEnforced: true }
  }
}

/**
 * 加载批次及其所属农场并强制数据范围：普通用户仅能访问本人（owner_user_id）农场下的批次。
 */
async function getBatchContext(batchId, user, options = {}) {
  const id = parseId(batchId, '种植批次')
  const batch = await PlantingBatch.findByPk(id, {
    transaction: options.transaction,
    lock: options.lock,
  })
  if (!batch) throw new AppError(40401, '种植批次不存在', 404)
  const farm = await Farm.findByPk(batch.farmId, {
    transaction: options.transaction,
  })
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该批次')
  return { batch, farm }
}

function batchBase(row) {
  const plain = row.toJSON ? row.toJSON() : row
  const area = toNumberOrNull(plain.area)
  const expectedYieldPerMu = toNumberOrNull(plain.expectedYieldPerMu)
  return {
    id: plain.id,
    regionId: plain.regionId,
    farmId: plain.farmId,
    cropId: plain.cropId,
    batchNo: plain.batchNo,
    batchName: plain.batchName,
    plantingDate: toDateOnly(plain.plantingDate),
    expectedHarvestDate: toDateOnly(plain.expectedHarvestDate),
    area,
    growthStatus: plain.growthStatus,
    riskStatus: plain.riskStatus,
    ownerUserId: plain.ownerUserId,
    growthCycleDays: plain.growthCycleDays === null || plain.growthCycleDays === undefined
      ? null
      : Number(plain.growthCycleDays),
    expectedYieldPerMu,
    expectedYield:
      area !== null && expectedYieldPerMu !== null
        ? round2(area * expectedYieldPerMu)
        : null,
    referenceVersion: plain.referenceVersion,
    createdBy: plain.createdBy,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

async function getBatchCounts(batchIds) {
  const map = new Map()
  for (const id of batchIds) {
    map.set(String(id), {
      farmingRecordCount: 0,
      harvestRecordCount: 0,
      harvestAreaTotal: 0,
      harvestYieldTotal: 0,
    })
  }
  if (batchIds.length === 0) return map
  const ids = batchIds.map((id) => Number(id))
  const [farmingRows, harvestRows] = await Promise.all([
    sequelize.query(
      `SELECT batch_id, COUNT(*) AS total
         FROM farming_records
        WHERE batch_id IN (:ids)
        GROUP BY batch_id`,
      { replacements: { ids }, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT batch_id, COUNT(*) AS total,
              COALESCE(SUM(harvest_area), 0) AS area_total,
              COALESCE(SUM(yield), 0) AS yield_total
         FROM harvest_records
        WHERE batch_id IN (:ids)
        GROUP BY batch_id`,
      { replacements: { ids }, type: QueryTypes.SELECT },
    ),
  ])
  for (const row of farmingRows) {
    const item = map.get(String(row.batch_id))
    if (item) item.farmingRecordCount = Number(row.total)
  }
  for (const row of harvestRows) {
    const item = map.get(String(row.batch_id))
    if (!item) continue
    item.harvestRecordCount = Number(row.total)
    item.harvestAreaTotal = round2(Number(row.area_total || 0))
    item.harvestYieldTotal = round2(Number(row.yield_total || 0))
  }
  return map
}

async function decorateBatches(rows) {
  if (rows.length === 0) return []
  const batchIds = rows.map((row) => row.id)
  const farmIds = [...new Set(rows.map((row) => row.farmId).filter(Boolean))]
  const regionIds = [...new Set(rows.map((row) => row.regionId).filter(Boolean))]
  const cropIds = [...new Set(rows.map((row) => row.cropId).filter(Boolean))]
  const userIds = [
    ...new Set(rows.flatMap((row) => [row.ownerUserId, row.createdBy]).filter(Boolean)),
  ]
  const [farms, regions, crops, users, counts] = await Promise.all([
    farmIds.length ? Farm.findAll({ where: { id: { [Op.in]: farmIds } } }) : [],
    regionIds.length ? FarmRegion.findAll({ where: { id: { [Op.in]: regionIds } } }) : [],
    cropIds.length ? Crop.findAll({ where: { id: { [Op.in]: cropIds } } }) : [],
    userIds.length
      ? User.findAll({
          where: { id: { [Op.in]: userIds } },
          attributes: ['id', 'username', 'realName', 'status'],
        })
      : [],
    getBatchCounts(batchIds),
  ])
  const farmMap = new Map(farms.map((farm) => [String(farm.id), farm]))
  const regionMap = new Map(regions.map((region) => [String(region.id), region]))
  const cropMap = new Map(crops.map((crop) => [String(crop.id), crop]))
  const userMap = new Map(users.map((user) => [String(user.id), serializeUserBrief(user)]))

  return rows.map((row) => {
    const base = batchBase(row)
    const farm = farmMap.get(String(row.farmId))
    const region = regionMap.get(String(row.regionId))
    const crop = cropMap.get(String(row.cropId))
    const owner = userMap.get(String(row.ownerUserId)) || null
    const creator = userMap.get(String(row.createdBy)) || null
    const count = counts.get(String(row.id)) || {}
    return {
      ...base,
      farmName: farm?.name || null,
      regionDisplayName: region?.displayName || region?.name || null,
      cropName: crop?.name || null,
      ownerName: owner ? owner.realName || owner.username : null,
      creatorName: creator ? creator.realName || creator.username : null,
      farm: farm
        ? {
            id: farm.id,
            name: farm.name,
            status: farm.status,
            approvalStatus: farm.approvalStatus,
            ownerUserId: farm.ownerUserId,
            climateLocationId: farm.climateLocationId,
            totalArea: toNumberOrNull(farm.totalArea),
          }
        : null,
      region: region
        ? {
            id: region.id,
            farmId: region.farmId,
            cropId: region.cropId,
            displayName: region.displayName,
            varietyLabel: region.varietyLabel,
            genericWarning: Boolean(region.genericWarning),
            area: toNumberOrNull(region.area),
            plantingMethod: region.plantingMethod,
            carrierFacility: region.carrierFacility,
            status: region.status,
          }
        : null,
      crop: crop
        ? {
            id: crop.id,
            name: crop.name,
            variety: crop.variety,
            growthCycleDays: crop.growthCycleDays,
            yieldMean: toNumberOrNull(crop.yieldMean),
            yieldMin: toNumberOrNull(crop.yieldMin),
            yieldMax: toNumberOrNull(crop.yieldMax),
            status: crop.status,
            referenceVersion: crop.referenceVersion,
          }
        : null,
      owner,
      creator,
      farmingRecordCount: count.farmingRecordCount || 0,
      harvestRecordCount: count.harvestRecordCount || 0,
      harvestAreaTotal: count.harvestAreaTotal || 0,
      harvestYieldTotal: count.harvestYieldTotal || 0,
    }
  })
}

async function listBatches(query = {}, user) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const and = []
  let farmFilterId = null

  if (query.farmId !== undefined && query.farmId !== '') {
    const farm = await scopeService.getScopedFarm(parseId(query.farmId, '农场'), user)
    farmFilterId = farm.id
    and.push({ farmId: farm.id })
  }
  if (query.regionId !== undefined && query.regionId !== '') {
    const regionId = parseId(query.regionId, '区域')
    const region = await FarmRegion.findByPk(regionId)
    if (!region) throw new AppError(40401, '区域不存在', 404)
    await scopeService.getScopedFarm(region.farmId, user)
    if (farmFilterId && Number(farmFilterId) !== Number(region.farmId)) {
      return emptyPage(page, pageSize)
    }
    and.push({ regionId: region.id })
  }
  if (!farmFilterId && !(query.regionId !== undefined && query.regionId !== '') && !scopeService.isAdmin(user)) {
    const farmIds = await scopeService.getAccessibleFarmIds(user)
    if (farmIds.length === 0) return emptyPage(page, pageSize)
    and.push({ farmId: { [Op.in]: farmIds } })
  }
  if (query.cropId !== undefined && query.cropId !== '') {
    and.push({ cropId: parseId(query.cropId, '作物') })
  }
  if (query.ownerUserId !== undefined && query.ownerUserId !== '') {
    and.push({ ownerUserId: parseOptionalId(query.ownerUserId, '负责人') })
  }
  if (query.growthStatus !== undefined && query.growthStatus !== '') {
    and.push({ growthStatus: parseEnumValue(query.growthStatus, GROWTH_STATUSES, '生长状态') })
  }
  if (query.riskStatus !== undefined && query.riskStatus !== '') {
    and.push({ riskStatus: parseEnumValue(query.riskStatus, RISK_STATUSES, '风险状态') })
  }
  const keyword = normalizeOptionalString(query.keyword)
  if (keyword) {
    if (keyword.length > 100) throw new AppError(40001, '搜索关键字不能超过 100 个字符', 400)
    and.push({
      [Op.or]: [
        { batchNo: { [Op.like]: `%${keyword}%` } },
        { batchName: { [Op.like]: `%${keyword}%` } },
      ],
    })
  }
  const { startDate, endDate } = parseDateRange(query, {
    startLabel: '种植开始日期',
    endLabel: '种植结束日期',
  })
  const rangeWhere = dateRangeWhere('plantingDate', startDate, endDate)
  if (rangeWhere.plantingDate) and.push(rangeWhere)

  const where = and.length > 0 ? { [Op.and]: and } : {}
  const result = await PlantingBatch.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['plantingDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: await decorateBatches(result.rows),
    total: result.count,
    page,
    pageSize,
  }
}

async function getBatch(id, user) {
  const { batch } = await getBatchContext(id, user)
  const [serialized] = await decorateBatches([batch])
  return serialized
}

/**
 * 解析生产记录查询涉及的批次范围。
 * 返回 { empty } 或 { empty:false, batchId } 或 { empty:false, batchIds } 或不带约束。
 */
async function resolveBatchScope(user, filters = {}) {
  const { batchId, farmId, regionId, cropId } = filters
  const hasBatchId = batchId !== undefined && batchId !== null && batchId !== ''
  const hasFarmId = farmId !== undefined && farmId !== null && farmId !== ''
  const hasRegionId = regionId !== undefined && regionId !== null && regionId !== ''
  const hasCropId = cropId !== undefined && cropId !== null && cropId !== ''

  if (hasBatchId) {
    const { batch } = await getBatchContext(batchId, user)
    if (hasFarmId && parseId(farmId, '农场') !== Number(batch.farmId)) return { empty: true }
    if (hasRegionId && parseId(regionId, '区域') !== Number(batch.regionId)) return { empty: true }
    if (hasCropId && parseId(cropId, '作物') !== Number(batch.cropId)) return { empty: true }
    return { empty: false, batchId: batch.id }
  }

  let farmIds = null
  if (hasFarmId) {
    const farm = await scopeService.getScopedFarm(parseId(farmId, '农场'), user)
    farmIds = [farm.id]
  }
  let region = null
  if (hasRegionId) {
    region = await FarmRegion.findByPk(parseId(regionId, '区域'))
    if (!region) throw new AppError(40401, '区域不存在', 404)
    await scopeService.getScopedFarm(region.farmId, user)
  }
  const parsedCropId = hasCropId ? parseId(cropId, '作物') : null

  if (!farmIds && !region && !parsedCropId && !scopeService.isAdmin(user)) {
    const accessible = await scopeService.getAccessibleFarmIds(user)
    if (accessible.length === 0) return { empty: true }
    farmIds = accessible
  }

  const batchWhere = {}
  if (farmIds) batchWhere.farmId = { [Op.in]: farmIds }
  if (region) {
    if (farmIds && !farmIds.map(Number).includes(Number(region.farmId))) return { empty: true }
    batchWhere.regionId = region.id
  }
  if (parsedCropId) batchWhere.cropId = parsedCropId
  if (Object.keys(batchWhere).length === 0) return { empty: false }

  const batches = await PlantingBatch.findAll({
    where: batchWhere,
    attributes: ['id'],
  })
  if (batches.length === 0) return { empty: true }
  return { empty: false, batchIds: batches.map((batch) => batch.id) }
}

async function generateNextBatchNo(transaction) {
  const dateKey = getDateKeyInTimeZone('Asia/Shanghai')
  const prefix = `PB${dateKey}-`
  const pattern = new RegExp(`^PB${dateKey}-(\\d+)$`)
  const rows = await PlantingBatch.findAll({
    where: { batchNo: { [Op.like]: `${prefix}%` } },
    attributes: ['batchNo'],
    transaction,
  })
  let maxSequence = 0
  for (const row of rows) {
    const match = pattern.exec(row.batchNo)
    if (match) maxSequence = Math.max(maxSequence, Number(match[1]))
  }
  return `${prefix}${String(maxSequence + 1).padStart(3, '0')}`
}

async function generateAutoBatchName(farm, crop, plantingDate, transaction) {
  const rawBase = `${farm.name}-${crop.name}-${plantingDate}`
  let base = rawBase.length > 130 ? rawBase.slice(0, 130) : rawBase
  let candidate = base
  let suffix = 1
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const existing = await PlantingBatch.findOne({
      where: { batchName: candidate },
      attributes: ['id'],
      transaction,
    })
    if (!existing) return candidate
    suffix += 1
    candidate = `${base.slice(0, 150 - String(suffix).length - 1)}-${suffix}`
  }
  throw new AppError(40901, '批次名称生成冲突，请手动填写批次名称', 409)
}

async function createBatch(payload = {}, user) {
  const regionId = parseId(payload.regionId, '区域')
  if (payload.growthStatus !== undefined && payload.growthStatus !== 'planned') {
    throw new AppError(40001, '批次初始生长状态只能为 planned', 400)
  }
  if (payload.riskStatus !== undefined && payload.riskStatus !== 'normal') {
    throw new AppError(40001, '批次初始风险状态只能为 normal', 400)
  }
  const plantingDate = parseDateOnly(payload.plantingDate, '种植日期')
  const manualBatchNo = normalizeOptionalString(payload.batchNo)
  const manualBatchName = normalizeOptionalString(payload.batchName)
  if (manualBatchNo && manualBatchNo.length > 64) {
    throw new AppError(40001, '批次编号不能超过 64 个字符', 400)
  }
  if (manualBatchName && manualBatchName.length > 150) {
    throw new AppError(40001, '批次名称不能超过 150 个字符', 400)
  }

  const requestedArea =
    payload.area !== undefined && payload.area !== null && payload.area !== ''
      ? assertTwoDecimals(Number(payload.area), '种植面积')
      : null
  if (requestedArea !== null && requestedArea <= 0) {
    throw new AppError(40001, '种植面积必须大于 0', 400)
  }

  const createdId = await sequelize.transaction(async (transaction) => {
    const regionInitial = await FarmRegion.findByPk(regionId, { transaction })
    if (!regionInitial) throw new AppError(40401, '区域不存在', 404)
    const farm = await Farm.findByPk(regionInitial.farmId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!farm) throw new AppError(40401, '农场不存在', 404)
    scopeService.ensureOwnerOrAdmin(user, farm.ownerUserId, '无权在该农场创建批次')
    const region = await FarmRegion.findByPk(regionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!region) throw new AppError(40401, '区域不存在', 404)
    if (Number(region.farmId) !== Number(farm.id)) {
      throw new AppError(40901, '区域归属已变化，请刷新后重试', 409)
    }

    if (payload.farmId !== undefined && payload.farmId !== null && payload.farmId !== '') {
      if (parseId(payload.farmId, '农场') !== Number(farm.id)) {
        throw new AppError(40001, '批次农场由区域决定，不可修改', 400)
      }
    }
    if (payload.cropId !== undefined && payload.cropId !== null && payload.cropId !== '') {
      if (parseId(payload.cropId, '作物') !== Number(region.cropId)) {
        throw new AppError(40001, '批次作物由区域决定，不可修改', 400)
      }
    }

    if (farm.approvalStatus !== 'approved') {
      throw new AppError(40901, '农场审批通过后才能创建种植批次', 409, {
        approvalStatus: farm.approvalStatus,
      })
    }
    if (farm.status !== 'active') {
      throw new AppError(40901, '农场已停用，无法创建种植批次', 409)
    }

    const latestVersion = await FarmConfigVersion.findOne({
      where: { farmId: farm.id },
      order: [
        ['versionNo', 'DESC'],
        ['id', 'DESC'],
      ],
      transaction,
    })
    if (!latestVersion || latestVersion.status !== 'approved') {
      throw new AppError(40901, '农场最新配置版本未审批通过，无法创建种植批次', 409, {
        latestVersionId: latestVersion?.id ?? null,
        latestVersionStatus: latestVersion?.status ?? null,
        activeConfigVersionId: farm.activeConfigVersionId ?? null,
      })
    }
    if (Number(farm.activeConfigVersionId) !== Number(latestVersion.id)) {
      throw new AppError(40901, '农场当前生效配置版本不是最新已通过版本，无法创建种植批次', 409, {
        latestVersionId: latestVersion.id,
        latestVersionStatus: latestVersion.status,
        activeConfigVersionId: farm.activeConfigVersionId ?? null,
      })
    }

    if (region.status !== 'active') {
      throw new AppError(40901, '区域已停用，无法创建种植批次', 409)
    }
    if (!region.cropId) {
      throw new AppError(40901, '区域未关联作物，无法创建种植批次', 409)
    }
    const crop = await Crop.findByPk(region.cropId, { transaction })
    if (!crop || crop.status !== 'active') {
      throw new AppError(40901, '区域关联的作物不存在或已停用，无法创建种植批次', 409)
    }

    const runtimeConfig = await resolveSingleActiveBatchConfig()
    const activeBatches = await PlantingBatch.findAll({
      where: {
        regionId: region.id,
        growthStatus: { [Op.in]: ACTIVE_GROWTH_STATUSES },
      },
      attributes: ['id', 'batchNo', 'batchName', 'area'],
      transaction,
    })
    if (runtimeConfig.singleActiveBatchEnforced && activeBatches.length > 0) {
      const active = activeBatches[0]
      throw new AppError(40901, '该区域已存在活动批次，请先结束或采收当前批次', 409, {
        activeBatchId: active.id,
        activeBatchNo: active.batchNo,
        activeBatchName: active.batchName,
        singleActiveBatchEnforced: true,
      })
    }

    const regionArea = toNumberOrNull(region.area)
    if (regionArea === null || regionArea <= 0) {
      throw new AppError(40901, '区域面积无效，无法创建种植批次', 409)
    }
    const usedArea = round2(
      activeBatches.reduce((sum, batch) => sum + (toNumberOrNull(batch.area) || 0), 0),
    )
    const remainingArea = round2(regionArea - usedArea)
    // 单活动批次约束开启时按“区域剩余面积”校验；放宽时允许多个活动批次共用区域，
    // 此时只校验单批次面积不超过区域面积。
    const areaLimit = runtimeConfig.singleActiveBatchEnforced ? remainingArea : regionArea
    const area =
      requestedArea === null
        ? runtimeConfig.singleActiveBatchEnforced
          ? remainingArea
          : regionArea
        : requestedArea
    if (areaLimit <= 0 || area > areaLimit) {
      throw new AppError(
        40901,
        runtimeConfig.singleActiveBatchEnforced
          ? '区域剩余可种植面积不足'
          : '种植面积不能超过区域面积',
        409,
        {
          regionArea,
          usedArea,
          remainingArea: remainingArea < 0 ? 0 : remainingArea,
          areaLimit: areaLimit < 0 ? 0 : areaLimit,
          requestedArea: area,
        },
      )
    }

    const ownerUserId =
      payload.ownerUserId !== undefined && payload.ownerUserId !== null && payload.ownerUserId !== ''
        ? parseId(payload.ownerUserId, '负责人')
        : parseId(farm.ownerUserId, '农场负责人')
    await assertEligibleUser(ownerUserId, '负责人', { transaction })

    const growthCycleDays = Number(crop.growthCycleDays)
    if (!Number.isInteger(growthCycleDays) || growthCycleDays <= 0) {
      throw new AppError(40901, '作物缺少有效的生长周期，无法创建种植批次', 409)
    }
    const expectedHarvestDate = shiftDateString(plantingDate, growthCycleDays)
    const expectedYieldPerMu = toNumberOrNull(crop.yieldMean)
    if (expectedYieldPerMu === null) {
      throw new AppError(40901, '作物缺少预计亩产均值，无法创建种植批次', 409)
    }

    const template = await CropOperationTemplate.findOne({
      where: { cropId: crop.id },
      attributes: ['referenceVersion'],
      order: [['id', 'ASC']],
      transaction,
    })
    const versionParts = [crop.referenceVersion, template?.referenceVersion].filter(Boolean)
    const referenceVersion = truncate(versionParts.join('|') || 'unknown', 100)

    if (manualBatchNo) {
      const duplicateNo = await PlantingBatch.findOne({
        where: { batchNo: manualBatchNo },
        attributes: ['id'],
        transaction,
      })
      if (duplicateNo) throw new AppError(40901, '批次编号已存在', 409)
    }
    if (manualBatchName) {
      const duplicateName = await PlantingBatch.findOne({
        where: { batchName: manualBatchName },
        attributes: ['id'],
        transaction,
      })
      if (duplicateName) throw new AppError(40901, '批次名称已存在', 409)
    }

    const batchNo = manualBatchNo || (await generateNextBatchNo(transaction))
    const batchName =
      manualBatchName || (await generateAutoBatchName(farm, crop, plantingDate, transaction))

    const batch = await PlantingBatch.create(
      {
        regionId: region.id,
        farmId: farm.id,
        cropId: crop.id,
        batchNo,
        batchName,
        plantingDate,
        expectedHarvestDate,
        area,
        growthStatus: 'planned',
        riskStatus: 'normal',
        ownerUserId,
        growthCycleDays,
        expectedYieldPerMu,
        referenceVersion,
        createdBy: scopeService.userId(user) || null,
      },
      { transaction },
    )
    return batch.id
  }).catch((error) => {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '批次编号或名称已存在', 409)
    }
    throw error
  })

  return getBatch(createdId, user)
}

async function updateBatch(id, payload = {}, user) {
  const updatedId = await sequelize.transaction(async (transaction) => {
    const { batch } = await getBatchContext(id, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    const immutableChecks = {
      farmId: '批次所属农场不可修改',
      regionId: '批次所属区域不可修改',
      cropId: '批次作物由区域决定，不可修改',
      growthStatus: '批次生长状态由模拟与采收流程维护，不可直接修改',
      riskStatus: '批次风险状态由模拟流程维护，不可直接修改',
      growthCycleDays: '生长周期为作物快照，不可修改',
      expectedYieldPerMu: '预计亩产为作物快照，不可修改',
      referenceVersion: '批次参考版本为创建快照，不可修改',
      createdBy: '批次创建人不可修改',
    }
    for (const [field, message] of Object.entries(immutableChecks)) {
      if (payload[field] === undefined) continue
      let same
      if (field === 'growthCycleDays' || field === 'expectedYieldPerMu' || field === 'createdBy') {
        same = Number(payload[field]) === Number(batch[field])
      } else if (field === 'referenceVersion') {
        same = String(payload[field] ?? '') === String(batch[field] ?? '')
      } else if (field === 'growthStatus' || field === 'riskStatus') {
        same = payload[field] === batch[field]
      } else {
        same = parseId(payload[field], field) === Number(batch[field])
      }
      if (!same) throw new AppError(40001, message, 400)
    }

    const editableFields = ['batchNo', 'batchName', 'plantingDate', 'area', 'ownerUserId']
    const hasEditable = editableFields.some((field) => payload[field] !== undefined)
    if (!hasEditable) {
      throw new AppError(40001, '请提供需要修改的字段', 400)
    }

    const updates = {}
    if (payload.batchNo !== undefined) {
      const batchNo = normalizeOptionalString(payload.batchNo)
      if (!batchNo) throw new AppError(40001, '批次编号不能为空', 400)
      if (batchNo.length > 64) throw new AppError(40001, '批次编号不能超过 64 个字符', 400)
      if (batchNo !== batch.batchNo) {
        const duplicate = await PlantingBatch.findOne({
          where: { batchNo, id: { [Op.ne]: batch.id } },
          attributes: ['id'],
          transaction,
        })
        if (duplicate) throw new AppError(40901, '批次编号已存在', 409)
        updates.batchNo = batchNo
      }
    }
    if (payload.batchName !== undefined) {
      const batchName = normalizeOptionalString(payload.batchName)
      if (!batchName) throw new AppError(40001, '批次名称不能为空', 400)
      if (batchName.length > 150) throw new AppError(40001, '批次名称不能超过 150 个字符', 400)
      if (batchName !== batch.batchName) {
        const duplicate = await PlantingBatch.findOne({
          where: { batchName, id: { [Op.ne]: batch.id } },
          attributes: ['id'],
          transaction,
        })
        if (duplicate) throw new AppError(40901, '批次名称已存在', 409)
        updates.batchName = batchName
      }
    }

    let nextPlantingDate = batch.plantingDate
    if (payload.plantingDate !== undefined) {
      const plantingDate = parseDateOnly(payload.plantingDate, '种植日期')
      if (plantingDate !== toDateOnly(batch.plantingDate)) {
        const [earlyFarming, earlyHarvest] = await Promise.all([
          FarmingRecord.count({
            where: { batchId: batch.id, operationDate: { [Op.lt]: plantingDate } },
            transaction,
          }),
          HarvestRecord.count({
            where: { batchId: batch.id, harvestDate: { [Op.lt]: plantingDate } },
            transaction,
          }),
        ])
        if (earlyFarming > 0 || earlyHarvest > 0) {
          throw new AppError(40901, '存在早于新种植日期的农事或采收记录，无法修改种植日期', 409)
        }
        updates.plantingDate = plantingDate
        updates.expectedHarvestDate = shiftDateString(plantingDate, Number(batch.growthCycleDays))
        nextPlantingDate = plantingDate
      }
    }
    if (payload.expectedHarvestDate !== undefined) {
      const expected = parseDateOnly(payload.expectedHarvestDate, '预计采收日期')
      const computed = shiftDateString(toDateOnly(nextPlantingDate), Number(batch.growthCycleDays))
      if (expected !== computed) {
        throw new AppError(40001, '预计采收日期由种植日期与生长周期自动计算，不可直接修改', 400)
      }
    }

    if (payload.area !== undefined) {
      const area = assertTwoDecimals(Number(payload.area), '种植面积')
      if (area <= 0) throw new AppError(40001, '种植面积必须大于 0', 400)
      if (area !== toNumberOrNull(batch.area)) {
        const region = await FarmRegion.findByPk(batch.regionId, { transaction })
        if (!region) throw new AppError(40901, '批次所属区域不存在，无法修改面积', 409)
        const regionArea = toNumberOrNull(region.area) || 0
        const otherActive = await PlantingBatch.findAll({
          where: {
            regionId: batch.regionId,
            id: { [Op.ne]: batch.id },
            growthStatus: { [Op.in]: ACTIVE_GROWTH_STATUSES },
          },
          attributes: ['area'],
          transaction,
        })
        const usedArea = round2(
          otherActive.reduce((sum, item) => sum + (toNumberOrNull(item.area) || 0), 0),
        )
        const remainingArea = round2(regionArea - usedArea)
        const runtimeConfig = await resolveSingleActiveBatchConfig()
        const areaLimit = runtimeConfig.singleActiveBatchEnforced ? remainingArea : regionArea
        if (area > areaLimit) {
          throw new AppError(
            40901,
            runtimeConfig.singleActiveBatchEnforced
              ? '区域剩余可种植面积不足'
              : '种植面积不能超过区域面积',
            409,
            {
              regionArea,
              usedArea,
              remainingArea: remainingArea < 0 ? 0 : remainingArea,
              areaLimit: areaLimit < 0 ? 0 : areaLimit,
              requestedArea: area,
            },
          )
        }
        updates.area = area
      }
    }
    if (payload.ownerUserId !== undefined) {
      const ownerUserId = parseId(payload.ownerUserId, '负责人')
      if (ownerUserId !== Number(batch.ownerUserId)) {
        await assertEligibleUser(ownerUserId, '负责人', { transaction })
        updates.ownerUserId = ownerUserId
      }
    }

    if (Object.keys(updates).length === 0) {
      return batch.id
    }
    try {
      await batch.update(updates, { transaction })
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        throw new AppError(40901, '批次编号或名称已存在', 409)
      }
      throw error
    }
    return batch.id
  })

  return getBatch(updatedId, user)
}

async function deleteBatch(id, user) {
  return sequelize.transaction(async (transaction) => {
    const { batch } = await getBatchContext(id, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    const references = await findReferenceSources(batch.id, BATCH_REFERENCES, { transaction })
    if (references.length > 0) {
      throw new AppError(
        40901,
        `该批次存在以下关联记录：${references.join('、')}，不能删除。`,
        409,
      )
    }
    const result = { id: batch.id, batchNo: batch.batchNo, batchName: batch.batchName }
    await batch.destroy({ transaction })
    return result
  })
}

/* --------------------------- 模拟追溯序列化 --------------------------- */

function serializeRun(run) {
  const plain = run.toJSON ? run.toJSON() : run
  return {
    id: plain.id,
    farmId: plain.farmId,
    configVersionId: plain.configVersionId,
    baseDate: toDateOnly(plain.baseDate),
    currentDate: toDateOnly(plain.currentDate),
    mode: plain.mode,
    initialMode: plain.initialMode,
    randomSeed: plain.randomSeed === undefined ? null : Number(plain.randomSeed),
    durationDays: plain.durationDays === undefined ? null : Number(plain.durationDays),
    progressDays: Number(plain.progressDays || 0),
    status: plain.status,
    createdBy: plain.createdBy,
    createdPortal: plain.createdPortal,
    climateSnapshot: plain.climateSnapshot || null,
    algorithmVersion: plain.algorithmVersion,
    startedAt: iso(plain.startedAt),
    finishedAt: iso(plain.finishedAt),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeRunBatch(row) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    runId: plain.runId,
    batchId: plain.batchId,
    growthStatus: plain.growthStatus,
    riskStatus: plain.riskStatus,
    expectedHarvestDate: toDateOnly(plain.expectedHarvestDate),
    area: toNumberOrNull(plain.area),
    expectedYield: toNumberOrNull(plain.expectedYield),
    adjustedYield: toNumberOrNull(plain.adjustedYield),
    lossRate: toNumberOrNull(plain.lossRate),
    unhandledWarningCount: Number(plain.unhandledWarningCount || 0),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeWarning(row) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    runId: plain.runId,
    farmId: plain.farmId,
    regionId: plain.regionId,
    batchId: plain.batchId,
    warningType: plain.warningType,
    hazardType: plain.hazardType,
    metric: plain.metric,
    direction: plain.direction,
    eventDate: toDateOnly(plain.eventDate),
    warningDate: toDateOnly(plain.warningDate),
    leadDays: plain.leadDays === undefined ? null : Number(plain.leadDays),
    probabilityPct: toNumberOrNull(plain.probabilityPct),
    severity: plain.severity,
    triggerValue: toNumberOrNull(plain.triggerValue),
    thresholdSnapshot: plain.thresholdSnapshot || null,
    status: plain.status,
    handlingMode: plain.handlingMode,
    handledBy: plain.handledBy,
    handledAt: iso(plain.handledAt),
    handlingAction: plain.handlingAction,
    affectsYield: Boolean(plain.affectsYield),
    reminderCount: Number(plain.reminderCount || 0),
    lastRemindedAt: iso(plain.lastRemindedAt),
    lastRemindedBy: plain.lastRemindedBy,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeReport(row) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    runId: plain.runId,
    reportNo: plain.reportNo,
    farmId: plain.farmId,
    status: plain.status,
    summary: plain.summary,
    totalExpectedYield: toNumberOrNull(plain.totalExpectedYield),
    totalAdjustedYield: toNumberOrNull(plain.totalAdjustedYield),
    submittedBy: plain.submittedBy,
    submittedAt: iso(plain.submittedAt),
    reviewedBy: plain.reviewedBy,
    reviewedAt: iso(plain.reviewedAt),
    reviewComment: plain.reviewComment,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

async function getSimulationTrace(batchId) {
  const models = require('../models')
  const RunModel = models.SimulationRun
  const RunBatchModel = models.SimulationRunBatch
  const WarningModel = models.SimulationWarning
  const ReportModel = models.SimulationReport

  let runBatches = []
  if (RunBatchModel) {
    runBatches = await RunBatchModel.findAll({
      where: { batchId },
      order: [['id', 'DESC']],
    })
  }
  const runIds = [...new Set(runBatches.map((row) => row.runId).filter(Boolean))]
  let runs = []
  if (RunModel && runIds.length > 0) {
    runs = await RunModel.findAll({ where: { id: { [Op.in]: runIds } } })
  }
  let warnings = []
  if (WarningModel) {
    warnings = await WarningModel.findAll({
      where: { batchId },
      order: [
        ['warningDate', 'DESC'],
        ['id', 'DESC'],
      ],
    })
  }
  let reports = []
  if (ReportModel && runIds.length > 0) {
    reports = await ReportModel.findAll({ where: { runId: { [Op.in]: runIds } } })
  }
  const runMap = new Map(runs.map((run) => [String(run.id), serializeRun(run)]))
  const reportMap = new Map(reports.map((report) => [String(report.runId), serializeReport(report)]))
  const serializedWarnings = warnings.map(serializeWarning)
  const simulations = runBatches.map((row) => {
    const runId = row.runId
    return {
      run: runMap.get(String(runId)) || null,
      batchResult: serializeRunBatch(row),
      warnings: serializedWarnings.filter((warning) => String(warning.runId) === String(runId)),
      report: reportMap.get(String(runId)) || null,
    }
  })
  return {
    simulations,
    warnings: serializedWarnings,
    reports: reports.map(serializeReport),
  }
}

async function traceBatch(id, user) {
  const { batch } = await getBatchContext(id, user)
  const [batchDetail] = await decorateBatches([batch])

  // 延迟加载，避免与 farmingService/harvestService 的循环依赖。
  const farmingService = require('./farmingService')
  const harvestService = require('./harvestService')
  const [farmingRecords, harvestRecords, simulationTrace] = await Promise.all([
    farmingService.getRecordsForBatch(batch.id),
    harvestService.getHarvestsForBatch(batch.id),
    getSimulationTrace(batch.id),
  ])

  const autoHarvests = harvestRecords.filter((record) => record.source === 'simulation')
  const plannedFarmingCount = farmingRecords.filter((record) => record.status === 'planned').length
  const doneFarmingCount = farmingRecords.filter((record) => record.status === 'done').length

  return {
    batch: batchDetail,
    farm: batchDetail.farm,
    region: batchDetail.region,
    crop: batchDetail.crop,
    owner: batchDetail.owner,
    farmingRecords,
    harvestRecords,
    simulations: simulationTrace.simulations,
    warnings: simulationTrace.warnings,
    reports: simulationTrace.reports,
    autoHarvests,
    summary: {
      farmingRecordCount: farmingRecords.length,
      plannedFarmingCount,
      doneFarmingCount,
      harvestRecordCount: harvestRecords.length,
      harvestAreaTotal: round2(
        harvestRecords.reduce((sum, record) => sum + (Number(record.harvestArea) || 0), 0),
      ),
      harvestYieldTotal: round2(
        harvestRecords.reduce((sum, record) => sum + (Number(record.yield) || 0), 0),
      ),
      simulationCount: simulationTrace.simulations.length,
      warningCount: simulationTrace.warnings.length,
      reportCount: simulationTrace.reports.length,
      autoHarvestCount: autoHarvests.length,
    },
  }
}

module.exports = {
  GROWTH_STATUSES,
  RISK_STATUSES,
  ACTIVE_GROWTH_STATUSES,
  BATCH_REFERENCES,
  getBatchContext,
  resolveBatchScope,
  listBatches,
  getBatch,
  createBatch,
  updateBatch,
  deleteBatch,
  traceBatch,
  decorateBatches,
  getUserWithRoles,
  isOrdinaryUser,
}

const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  HarvestRecord,
  PlantingBatch,
  SimulationRun,
  SimulationRunBatch,
  Farm,
  FarmRegion,
  Crop,
  User,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const { normalizeOptionalString } = require('../utils/validators')
const batchService = require('./batchService')
const {
  parseId,
  parseEnumValue,
  parseDateOnly,
  parseDateRange,
  dateRangeWhere,
  assertTwoDecimals,
  round2,
  toDateOnly,
  toNumberOrNull,
  iso,
  optionalText,
  truncate,
  currentUserId,
  assertEligibleUser,
  resolveDefaultOrdinaryUser,
  serializeUserBrief,
} = require('./productionHelpers')

const SOURCES = ['manual', 'simulation']
const CONFLICT_RESOLUTIONS = ['merge', 'append']

function emptyPage(page, pageSize) {
  return { list: [], total: 0, page, pageSize }
}

function parseArea(value, label, { required = false, fallback = null } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new AppError(40001, `${label}不能为空`, 400)
    return fallback
  }
  const number = parseNullableNumber(value, label)
  if (number < 0) throw new AppError(40001, `${label}不能小于 0`, 400)
  return assertTwoDecimals(number, label)
}

function parseYield(value, label, { fallback = null } = {}) {
  if (value === undefined || value === null || value === '') return fallback
  const number = parseNullableNumber(value, label)
  if (number < 0) throw new AppError(40001, `${label}不能小于 0`, 400)
  if (number > 999999999999.99) throw new AppError(40001, `${label}超出允许范围`, 400)
  return round2(number)
}

function baseHarvest(record) {
  const plain = record.toJSON ? record.toJSON() : record
  return {
    id: plain.id,
    batchId: plain.batchId,
    harvestDate: toDateOnly(plain.harvestDate),
    harvestArea: toNumberOrNull(plain.harvestArea),
    yield: toNumberOrNull(plain.yield),
    harvesterId: plain.harvesterId ?? null,
    source: plain.source,
    simulationRunId: plain.simulationRunId ?? null,
    remark: plain.remark,
    createdBy: plain.createdBy ?? null,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
    editable: plain.source === 'manual',
  }
}

async function getRunReportsMap(runIds) {
  const ids = [...new Set(runIds.filter(Boolean).map(Number))]
  if (ids.length === 0) return new Map()
  const ReportModel = require('../models').SimulationReport
  if (ReportModel) {
    const reports = await ReportModel.findAll({
      where: { runId: { [Op.in]: ids } },
      order: [['id', 'DESC']],
    })
    return new Map(
      reports.map((report) => {
        const plain = report.toJSON ? report.toJSON() : report
        return [
          String(plain.runId),
          {
            id: plain.id,
            runId: plain.runId,
            reportNo: plain.reportNo,
            farmId: plain.farmId,
            status: plain.status,
            reviewedBy: plain.reviewedBy,
            reviewedAt: iso(plain.reviewedAt),
          },
        ]
      }),
    )
  }
  try {
    const rows = await sequelize.query(
      `SELECT id, run_id, report_no, farm_id, status, reviewed_by, reviewed_at
         FROM simulation_reports
        WHERE run_id IN (:ids)
        ORDER BY id DESC`,
      { replacements: { ids }, type: QueryTypes.SELECT },
    )
    return new Map(
      rows.map((row) => [
        String(row.run_id),
        {
          id: row.id,
          runId: row.run_id,
          reportNo: row.report_no,
          farmId: row.farm_id,
          status: row.status,
          reviewedBy: row.reviewed_by,
          reviewedAt: iso(row.reviewed_at),
        },
      ]),
    )
  } catch (error) {
    return new Map()
  }
}

async function decorateHarvests(records) {
  if (records.length === 0) return []
  const batchIds = [...new Set(records.map((record) => record.batchId).filter(Boolean))]
  const batchRows = batchIds.length
    ? await PlantingBatch.findAll({ where: { id: { [Op.in]: batchIds } } })
    : []
  const farmIds = [...new Set(batchRows.map((batch) => batch.farmId).filter(Boolean))]
  const regionIds = [...new Set(batchRows.map((batch) => batch.regionId).filter(Boolean))]
  const cropIds = [...new Set(batchRows.map((batch) => batch.cropId).filter(Boolean))]
  const userIds = [
    ...new Set(
      records
        .flatMap((record) => [record.harvesterId, record.createdBy])
        .filter(Boolean),
    ),
  ]
  const reportMap = await getRunReportsMap(records.map((record) => record.simulationRunId))
  const [farms, regions, crops, users] = await Promise.all([
    farmIds.length ? Farm.findAll({ where: { id: { [Op.in]: farmIds } } }) : [],
    regionIds.length ? FarmRegion.findAll({ where: { id: { [Op.in]: regionIds } } }) : [],
    cropIds.length ? Crop.findAll({ where: { id: { [Op.in]: cropIds } } }) : [],
    userIds.length
      ? User.findAll({
          where: { id: { [Op.in]: userIds } },
          attributes: ['id', 'username', 'realName', 'status'],
        })
      : [],
  ])
  const batchMap = new Map(batchRows.map((batch) => [String(batch.id), batch]))
  const farmMap = new Map(farms.map((farm) => [String(farm.id), farm]))
  const regionMap = new Map(regions.map((region) => [String(region.id), region]))
  const cropMap = new Map(crops.map((crop) => [String(crop.id), crop]))
  const userMap = new Map(users.map((user) => [String(user.id), serializeUserBrief(user)]))

  return records.map((record) => {
    const plain = record.toJSON ? record.toJSON() : record
    const batch = batchMap.get(String(plain.batchId))
    const farm = batch ? farmMap.get(String(batch.farmId)) : null
    const region = batch ? regionMap.get(String(batch.regionId)) : null
    const crop = batch ? cropMap.get(String(batch.cropId)) : null
    const report = plain.simulationRunId
      ? reportMap.get(String(plain.simulationRunId)) || null
      : null
    const harvester = plain.harvesterId
      ? userMap.get(String(plain.harvesterId)) || null
      : null
    return {
      ...baseHarvest(plain),
      report,
      reportId: report?.id ?? null,
      reportNo: report?.reportNo ?? null,
      reportStatus: report?.status ?? null,
      harvester,
      harvesterName: harvester ? harvester.realName || harvester.username : null,
      harvesterRealName: harvester ? harvester.realName || null : null,
      harvesterUsername: harvester ? harvester.username : null,
      creator: plain.createdBy ? userMap.get(String(plain.createdBy)) || null : null,
      batchNo: batch?.batchNo || null,
      batchName: batch?.batchName || null,
      farmName: farm?.name || null,
      regionDisplayName: region?.displayName || region?.name || null,
      cropName: crop?.name || null,
      batch: batch
        ? {
            id: batch.id,
            batchNo: batch.batchNo,
            batchName: batch.batchName,
            farmId: batch.farmId,
            regionId: batch.regionId,
            cropId: batch.cropId,
            plantingDate: toDateOnly(batch.plantingDate),
            expectedHarvestDate: toDateOnly(batch.expectedHarvestDate),
            area: toNumberOrNull(batch.area),
            growthStatus: batch.growthStatus,
            riskStatus: batch.riskStatus,
            ownerUserId: batch.ownerUserId,
          }
        : null,
      farm: farm ? { id: farm.id, name: farm.name, ownerUserId: farm.ownerUserId } : null,
      region: region ? { id: region.id, displayName: region.displayName } : null,
      crop: crop ? { id: crop.id, name: crop.name, variety: crop.variety } : null,
    }
  })
}

async function loadRecordEntity(recordId, { transaction, lock } = {}) {
  const id = parseId(recordId, '采收记录')
  const record = await HarvestRecord.findByPk(id, { transaction, lock })
  if (!record) throw new AppError(40401, '采收记录不存在', 404)
  return record
}

async function getRecord(recordId, user) {
  const record = await loadRecordEntity(recordId)
  await batchService.getBatchContext(record.batchId, user)
  const [serialized] = await decorateHarvests([record])
  return serialized
}

async function listRecords(query = {}, user) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const scope = await batchService.resolveBatchScope(user, {
    batchId: query.batchId,
    farmId: query.farmId,
    regionId: query.regionId,
    cropId: query.cropId,
  })
  if (scope.empty) return emptyPage(page, pageSize)

  const where = {}
  if (scope.batchId) where.batchId = scope.batchId
  else if (scope.batchIds) where.batchId = { [Op.in]: scope.batchIds }
  if (query.source !== undefined && query.source !== '') {
    where.source = parseEnumValue(query.source, SOURCES, '采收来源')
  }
  if (query.harvesterId !== undefined && query.harvesterId !== '') {
    where.harvesterId = parseId(query.harvesterId, '采收人')
  }
  const keyword = normalizeOptionalString(query.keyword)
  if (keyword) {
    if (keyword.length > 100) throw new AppError(40001, '搜索关键字不能超过 100 个字符', 400)
    where.remark = { [Op.like]: `%${keyword}%` }
  }
  const { startDate, endDate } = parseDateRange(query, {
    startLabel: '采收开始日期',
    endLabel: '采收结束日期',
  })
  Object.assign(where, dateRangeWhere('harvestDate', startDate, endDate))

  const result = await HarvestRecord.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['harvestDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: await decorateHarvests(result.rows),
    total: result.count,
    page,
    pageSize,
  }
}

async function getHarvestsForBatch(batchId) {
  const records = await HarvestRecord.findAll({
    where: { batchId },
    order: [
      ['harvestDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return decorateHarvests(records)
}

/**
 * 默认产量：存在该批次已通过报告时取报告调整产量（按采收面积比例折算），
 * 否则按批次预计亩产 × 采收面积计算。
 */
async function computeDefaultYield(batch, harvestArea, transaction) {
  try {
    const rows = await sequelize.query(
      `SELECT srb.adjusted_yield AS adjusted_yield, srb.area AS snapshot_area
         FROM simulation_run_batches srb
         JOIN simulation_reports sr ON sr.run_id = srb.run_id
        WHERE srb.batch_id = :batchId AND sr.status = 'approved'
        ORDER BY sr.reviewed_at DESC, sr.id DESC
        LIMIT 1`,
      {
        replacements: { batchId: batch.id },
        type: QueryTypes.SELECT,
        transaction,
      },
    )
    if (rows.length > 0) {
      const adjustedYield = Number(rows[0].adjusted_yield)
      if (Number.isFinite(adjustedYield)) {
        const snapshotArea = Number(rows[0].snapshot_area)
        const baseArea = Number.isFinite(snapshotArea) && snapshotArea > 0
          ? snapshotArea
          : Number(batch.area)
        if (baseArea > 0) {
          return round2(adjustedYield * (harvestArea / baseArea))
        }
        return round2(adjustedYield)
      }
    }
  } catch (error) {
    // 模拟结果表不可用时退回批次快照默认值，不阻断人工采收录入。
  }
  const expectedYieldPerMu = toNumberOrNull(batch.expectedYieldPerMu) || 0
  return round2(expectedYieldPerMu * harvestArea)
}

async function resolveHarvester(value, farm, user, { transaction, existingHarvesterId = null } = {}) {
  if (value !== undefined && value !== null && value !== '') {
    const harvesterId = parseId(value, '采收人')
    if (Number(harvesterId) !== Number(existingHarvesterId)) {
      await assertEligibleUser(harvesterId, '采收人', { transaction })
    }
    return harvesterId
  }
  if (existingHarvesterId) {
    // 仅修改其他字段时保留原采收人（停用用户历史关联保留）。
    return Number(existingHarvesterId)
  }
  const defaultHarvester = await resolveDefaultOrdinaryUser(farm, user, { transaction })
  if (!defaultHarvester) throw new AppError(40001, '采收人必须为已启用的普通用户', 400)
  await assertEligibleUser(defaultHarvester, '采收人', { transaction })
  return defaultHarvester
}

function conflictPayload(batchId, simulationRecords) {
  return {
    batchId,
    conflicts: simulationRecords.map((record) => ({
      id: record.id,
      source: record.source,
      simulationRunId: record.simulationRunId ?? null,
      harvestDate: toDateOnly(record.harvestDate),
      harvestArea: toNumberOrNull(record.harvestArea),
      yield: toNumberOrNull(record.yield),
    })),
    allowedResolutions: CONFLICT_RESOLUTIONS,
  }
}

async function inferOriginalGrowthStatus(batch, farm, transaction) {
  const latestRunBatch = await SimulationRunBatch.findOne({
    where: { batchId: batch.id },
    attributes: ['growthStatus'],
    include: [{ model: SimulationRun, as: 'run', attributes: ['id', 'status'] }],
    order: [['id', 'DESC']],
    transaction,
  })
  if (latestRunBatch) {
    const runStatus = latestRunBatch.run?.status
    const snapshotStatus = latestRunBatch.growthStatus
    if (['planned', 'growing', 'harvestable'].includes(snapshotStatus)) {
      if (runStatus === 'voided') {
        return snapshotStatus === 'planned' ? 'planned' : 'growing'
      }
      return snapshotStatus
    }
  }
  const currentDate = farm?.simulationCurrentDate
    ? toDateOnly(farm.simulationCurrentDate)
    : null
  if (!currentDate) return 'planned'
  const plantingDate = toDateOnly(batch.plantingDate)
  if (plantingDate && plantingDate > currentDate) return 'planned'
  const expectedHarvestDate = toDateOnly(batch.expectedHarvestDate)
  if (expectedHarvestDate && expectedHarvestDate <= currentDate) return 'harvestable'
  return 'growing'
}

/**
 * 人工采收与批次状态联动：
 * - 人工记录累计采收面积达到批次面积时，批次转为 harvested（释放单活动批次占用）；
 * - 人工记录被删除/调小导致覆盖不足时，若没有模拟自动采收记录，批次恢复原状态。
 * 有 source=simulation 记录的批次由报告审核链路负责，保持 harvested。
 */
async function syncBatchHarvestState(batch, farm, transaction) {
  if (!batch) return
  const records = await HarvestRecord.findAll({
    where: { batchId: batch.id },
    attributes: ['source', 'harvestArea'],
    transaction,
    lock: transaction.LOCK.UPDATE,
  })
  if (records.some((record) => record.source === 'simulation')) return

  const batchArea = toNumberOrNull(batch.area)
  const harvestedArea = records.reduce(
    (total, record) => total + (toNumberOrNull(record.harvestArea) || 0),
    0,
  )
  if (batchArea !== null && batchArea > 0 && harvestedArea + 1e-6 >= batchArea) {
    if (batch.growthStatus !== 'harvested') {
      await batch.update({ growthStatus: 'harvested' }, { transaction })
    }
    return
  }
  if (batch.growthStatus === 'harvested') {
    const nextStatus = await inferOriginalGrowthStatus(batch, farm, transaction)
    await batch.update({ growthStatus: nextStatus }, { transaction })
  }
}

async function createRecord(payload = {}, user) {
  const batchId = parseId(payload.batchId, '种植批次')
  const recordId = await sequelize.transaction(async (transaction) => {
    const { batch, farm } = await batchService.getBatchContext(batchId, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    const plantingDate = toDateOnly(batch.plantingDate)

    let harvestDate
    if (payload.harvestDate !== undefined && payload.harvestDate !== null && payload.harvestDate !== '') {
      harvestDate = parseDateOnly(payload.harvestDate, '采收日期')
    } else {
      harvestDate = toDateOnly(batch.expectedHarvestDate)
    }
    if (harvestDate < plantingDate) {
      throw new AppError(40001, '采收日期不能早于批次种植日期', 400)
    }

    const batchArea = toNumberOrNull(batch.area)
    const harvestArea = parseArea(payload.harvestArea, '采收面积', {
      fallback: batchArea,
    })
    if (harvestArea === null) {
      throw new AppError(40001, '采收面积不能为空', 400)
    }
    if (batchArea !== null && harvestArea > batchArea) {
      throw new AppError(40001, '采收面积不能超过批次面积', 400)
    }

    const existingRecords = await HarvestRecord.findAll({
      where: { batchId: batch.id },
      transaction,
    })
    const simulationRecords = existingRecords.filter((record) => record.source === 'simulation')
    let resolution = null
    if (simulationRecords.length > 0) {
      const requested =
        payload.conflictResolution !== undefined
          ? payload.conflictResolution
          : payload.resolution
      if (requested === undefined || requested === null || requested === '') {
        throw new AppError(
          40901,
          '该批次已存在模拟自动采收记录，请选择合并（merge）或追加（append）策略',
          409,
          conflictPayload(batch.id, simulationRecords),
        )
      }
      resolution = parseEnumValue(requested, CONFLICT_RESOLUTIONS, '采收冲突策略')
    }

    const harvesterId = await resolveHarvester(payload.harvesterId, farm, user, { transaction })
    const defaultYield = await computeDefaultYield(batch, harvestArea, transaction)
    const yieldValue = parseYield(payload.yield, '产量', { fallback: defaultYield })
    const remark = optionalText(payload.remark, '备注', 500)

    if (resolution === 'merge') {
      if (existingRecords.length !== 1) {
        throw new AppError(
          40901,
          '仅当批次仅有一条现有采收记录时才可合并，请先处理人工记录或选择追加',
          409,
          conflictPayload(batch.id, simulationRecords),
        )
      }
      const existing = existingRecords[0]
      const oldRemark = `原${existing.source === 'simulation' ? '模拟' : '人工'}采收：日期 ${toDateOnly(existing.harvestDate)}，面积 ${toNumberOrNull(existing.harvestArea)}，产量 ${toNumberOrNull(existing.yield)}`
      const mergedRemark = truncate(
        remark ? `${oldRemark}；合并备注：${remark}` : oldRemark,
        500,
      )
      await existing.update(
        {
          harvestDate,
          harvestArea,
          yield: yieldValue,
          harvesterId,
          remark: mergedRemark,
        },
        { transaction },
      )
      await syncBatchHarvestState(batch, farm, transaction)
      return existing.id
    }

    const record = await HarvestRecord.create(
      {
        batchId: batch.id,
        harvestDate,
        harvestArea,
        yield: yieldValue,
        harvesterId,
        source: 'manual',
        simulationRunId: null,
        remark,
        createdBy: currentUserId(user) || null,
      },
      { transaction },
    )
    await syncBatchHarvestState(batch, farm, transaction)
    return record.id
  }).catch((error) => {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '该批次已存在相同模拟运行的自动采收记录', 409)
    }
    throw error
  })

  return getRecord(recordId, user)
}

async function updateRecord(recordId, payload = {}, user) {
  const id = await sequelize.transaction(async (transaction) => {
    const record = await loadRecordEntity(recordId, { transaction, lock: transaction.LOCK.UPDATE })
    const { batch, farm } = await batchService.getBatchContext(record.batchId, user, {
      transaction,
    })
    if (record.source === 'simulation') {
      throw new AppError(40901, '自动采收记录不可直接修改，请通过报告审核的合并/追加流程处理', 409)
    }
    if (payload.batchId !== undefined) {
      if (parseId(payload.batchId, '种植批次') !== Number(record.batchId)) {
        throw new AppError(40001, '采收记录不能更换批次', 400)
      }
    }
    if (payload.source !== undefined && payload.source !== 'manual') {
      throw new AppError(40001, '人工采收记录的来源不可修改', 400)
    }
    const editable = ['harvestDate', 'harvestArea', 'yield', 'harvesterId', 'remark']
    if (!editable.some((field) => payload[field] !== undefined)) {
      throw new AppError(40001, '请提供需要修改的字段', 400)
    }

    const updates = {}
    if (payload.harvestDate !== undefined) {
      const harvestDate = parseDateOnly(payload.harvestDate, '采收日期')
      if (harvestDate < toDateOnly(batch.plantingDate)) {
        throw new AppError(40001, '采收日期不能早于批次种植日期', 400)
      }
      updates.harvestDate = harvestDate
    }
    if (payload.harvestArea !== undefined) {
      const batchArea = toNumberOrNull(batch.area)
      const harvestArea = parseArea(payload.harvestArea, '采收面积', { required: true })
      if (batchArea !== null && harvestArea > batchArea) {
        throw new AppError(40001, '采收面积不能超过批次面积', 400)
      }
      updates.harvestArea = harvestArea
    }
    if (payload.yield !== undefined) {
      updates.yield = parseYield(payload.yield, '产量', { fallback: 0 })
    }
    if (payload.harvesterId !== undefined) {
      updates.harvesterId = await resolveHarvester(payload.harvesterId, farm, user, {
        transaction,
        existingHarvesterId: record.harvesterId,
      })
    }
    if (payload.remark !== undefined) {
      updates.remark = optionalText(payload.remark, '备注', 500)
    }
    await record.update(updates, { transaction })
    await syncBatchHarvestState(batch, farm, transaction)
    return record.id
  })
  return getRecord(id, user)
}

async function deleteRecord(recordId, user) {
  return sequelize.transaction(async (transaction) => {
    const record = await loadRecordEntity(recordId, { transaction, lock: transaction.LOCK.UPDATE })
    const { batch, farm } = await batchService.getBatchContext(record.batchId, user, {
      transaction,
    })
    if (record.source === 'simulation') {
      throw new AppError(40901, '自动采收记录不可直接删除，请通过报告审核的合并/追加流程处理', 409)
    }
    const result = {
      id: record.id,
      batchId: record.batchId,
      harvestDate: toDateOnly(record.harvestDate),
      yield: toNumberOrNull(record.yield),
      source: record.source,
    }
    await record.destroy({ transaction })
    await syncBatchHarvestState(batch, farm, transaction)
    return result
  })
}

module.exports = {
  SOURCES,
  CONFLICT_RESOLUTIONS,
  listRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
  getHarvestsForBatch,
}

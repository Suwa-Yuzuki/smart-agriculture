const { Op } = require('sequelize')
const {
  sequelize,
  FarmingRecord,
  FarmingRecordOperator,
  CropOperationTemplate,
  PlantingBatch,
  Farm,
  FarmRegion,
  Crop,
  User,
} = require('../models')
const AppError = require('../utils/AppError')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const { normalizeOptionalString } = require('../utils/validators')
const { shiftDateString } = require('../utils/timeRange')
const scopeService = require('./scopeService')
const batchService = require('./batchService')
const {
  parseId,
  parseOptionalId,
  parseEnumValue,
  parseDateOnly,
  parseDateRange,
  dateRangeWhere,
  round2,
  toDateOnly,
  toNumberOrNull,
  iso,
  optionalText,
  currentUserId,
  getUserWithRoles,
  isOrdinaryUser,
  resolveDefaultOrdinaryUser,
  serializeUserBrief,
} = require('./productionHelpers')

const OPERATION_TYPE_LABELS = {
  sowing: '播种/定植',
  fertilizing: '施肥',
  irrigation: '灌溉',
  weeding: '除草',
}
const OPERATION_TYPES = Object.keys(OPERATION_TYPE_LABELS)
const SOURCE_TYPES = ['template', 'manual']
const STATUSES = ['planned', 'done']

function emptyPage(page, pageSize) {
  return { list: [], total: 0, page, pageSize }
}

function normalizeOperatorIds(value) {
  if (!Array.isArray(value)) throw new AppError(40001, '作业人必须为数组', 400)
  const ids = value.map((id) => parseId(id, '作业人'))
  const unique = [...new Set(ids)]
  if (unique.length === 0) throw new AppError(40001, '作业人至少一人', 400)
  return unique
}

async function validateOperators(operatorIds, { transaction, allowExisting = [] } = {}) {
  const allowedExisting = new Set(allowExisting.map(Number))
  for (const id of operatorIds) {
    const user = await getUserWithRoles(id, { transaction })
    if (!isOrdinaryUser(user) && !allowedExisting.has(Number(id))) {
      throw new AppError(40001, '作业人必须为已启用的普通用户', 400)
    }
  }
}

function parseAmount(value, label) {
  const number = parseNullableNumber(value, label)
  if (number === null) return null
  if (number < 0) throw new AppError(40001, `${label}不能小于 0`, 400)
  if (number > 9999999999.99) throw new AppError(40001, `${label}超出允许范围`, 400)
  return round2(number)
}

function baseRecord(record) {
  const plain = record.toJSON ? record.toJSON() : record
  return {
    id: plain.id,
    batchId: plain.batchId,
    operationType: plain.operationType,
    operationTypeLabel: OPERATION_TYPE_LABELS[plain.operationType] || plain.operationType,
    operationDate: toDateOnly(plain.operationDate),
    content: plain.content,
    material: plain.material,
    amountPerMu: toNumberOrNull(plain.amountPerMu),
    amountUnit: plain.amountUnit,
    sourceTemplateId: plain.sourceTemplateId ?? null,
    sourceType: plain.sourceType,
    simulationRunId:
      plain.simulationRunId === null || plain.simulationRunId === undefined
        ? null
        : Number(plain.simulationRunId),
    status: plain.status,
    remark: plain.remark,
    referenceVersion: plain.referenceVersion,
    createdBy: plain.createdBy,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeTemplateBrief(template) {
  if (!template) return null
  const plain = template.toJSON ? template.toJSON() : template
  return {
    id: plain.id,
    cropId: plain.cropId,
    operationType: plain.operationType,
    dayOffset: Number(plain.dayOffset || 0),
    sequenceNo: Number(plain.sequenceNo || 0),
    content: plain.content,
    material: plain.material,
    amountPerMu: toNumberOrNull(plain.amountPerMu),
    amountUnit: plain.amountUnit,
    referenceVersion: plain.referenceVersion,
  }
}

async function decorateRecords(records) {
  if (records.length === 0) return []
  const recordIds = records.map((record) => record.id)
  const [links, templates] = await Promise.all([
    FarmingRecordOperator.findAll({ where: { farmingRecordId: { [Op.in]: recordIds } } }),
    (async () => {
      const ids = [...new Set(records.map((record) => record.sourceTemplateId).filter(Boolean))]
      if (!ids.length) return []
      return CropOperationTemplate.findAll({ where: { id: { [Op.in]: ids } } })
    })(),
  ])
  const operatorIds = [...new Set(links.map((link) => link.userId).filter(Boolean))]
  const creatorIds = [...new Set(records.map((record) => record.createdBy).filter(Boolean))]
  const userIds = [...new Set([...operatorIds, ...creatorIds])]
  const batchIds = [...new Set(records.map((record) => record.batchId).filter(Boolean))]
  const batches = batchIds.length
    ? await PlantingBatch.findAll({ where: { id: { [Op.in]: batchIds } } })
    : []
  const farmIds = [...new Set(batches.map((batch) => batch.farmId).filter(Boolean))]
  const regionIds = [...new Set(batches.map((batch) => batch.regionId).filter(Boolean))]
  const cropIds = [...new Set(batches.map((batch) => batch.cropId).filter(Boolean))]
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
  const userMap = new Map(users.map((user) => [String(user.id), serializeUserBrief(user)]))
  const templateMap = new Map(templates.map((template) => [String(template.id), serializeTemplateBrief(template)]))
  const batchMap = new Map(batches.map((batch) => [String(batch.id), batch]))
  const farmMap = new Map(farms.map((farm) => [String(farm.id), farm]))
  const regionMap = new Map(regions.map((region) => [String(region.id), region]))
  const cropMap = new Map(crops.map((crop) => [String(crop.id), crop]))
  const linkMap = new Map()
  for (const link of links) {
    const key = String(link.farmingRecordId)
    if (!linkMap.has(key)) linkMap.set(key, [])
    linkMap.get(key).push(link.userId)
  }

  return records.map((record) => {
    const plain = record.toJSON ? record.toJSON() : record
    const base = baseRecord(plain)
    const batch = batchMap.get(String(plain.batchId))
    const farm = batch ? farmMap.get(String(batch.farmId)) : null
    const region = batch ? regionMap.get(String(batch.regionId)) : null
    const crop = batch ? cropMap.get(String(batch.cropId)) : null
    const operatorUserIds = linkMap.get(String(plain.id)) || []
    const operators = operatorUserIds
      .map((userId) => userMap.get(String(userId)))
      .filter(Boolean)
    return {
      ...base,
      operatorIds: operatorUserIds,
      operatorUserIds,
      operatorNames: operators.map((operator) => operator.realName || operator.username),
      operators,
      sourceTemplate: plain.sourceTemplateId
        ? templateMap.get(String(plain.sourceTemplateId)) || null
        : null,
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
      creator: plain.createdBy ? userMap.get(String(plain.createdBy)) || null : null,
      operatorCount: operators.length,
    }
  })
}

async function loadRecordEntity(recordId, { transaction, lock } = {}) {
  const id = parseId(recordId, '农事记录')
  const record = await FarmingRecord.findByPk(id, { transaction, lock })
  if (!record) throw new AppError(40401, '农事记录不存在', 404)
  return record
}

async function loadRecordContext(recordId, user, options = {}) {
  const record = await loadRecordEntity(recordId, options)
  const { batch, farm } = await batchService.getBatchContext(record.batchId, user, {
    transaction: options.transaction,
    lock: options.lockBatch ? options.lock : undefined,
  })
  return { record, batch, farm }
}

async function getRecordsByIds(ids) {
  if (!ids.length) return []
  const records = await FarmingRecord.findAll({ where: { id: { [Op.in]: ids } } })
  return decorateRecords(records)
}

async function getRecord(recordId, user) {
  const record = await loadRecordEntity(recordId)
  await batchService.getBatchContext(record.batchId, user)
  const [recordEntity] = await decorateRecords([record])
  return recordEntity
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
  if (query.operationType !== undefined && query.operationType !== '') {
    where.operationType = parseEnumValue(query.operationType, OPERATION_TYPES, '农事类型')
  }
  if (query.status !== undefined && query.status !== '') {
    where.status = parseEnumValue(query.status, STATUSES, '农事状态')
  }
  const operatorFilter =
    query.operatorId !== undefined && query.operatorId !== ''
      ? query.operatorId
      : query.operatorUserId
  if (operatorFilter !== undefined && operatorFilter !== '') {
    const operatorId = parseId(operatorFilter, '作业人')
    const links = await FarmingRecordOperator.findAll({
      where: { userId: operatorId },
      attributes: ['farmingRecordId'],
    })
    const ids = [...new Set(links.map((link) => link.farmingRecordId))]
    if (ids.length === 0) return emptyPage(page, pageSize)
    where.id = { [Op.in]: ids }
  }
  const keyword = normalizeOptionalString(query.keyword)
  if (keyword) {
    if (keyword.length > 100) throw new AppError(40001, '搜索关键字不能超过 100 个字符', 400)
    where[Op.or] = [
      { content: { [Op.like]: `%${keyword}%` } },
      { material: { [Op.like]: `%${keyword}%` } },
    ]
  }
  const { startDate, endDate } = parseDateRange(query, {
    startLabel: '作业开始日期',
    endLabel: '作业结束日期',
  })
  Object.assign(where, dateRangeWhere('operationDate', startDate, endDate))

  const result = await FarmingRecord.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['operationDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: await decorateRecords(result.rows),
    total: result.count,
    page,
    pageSize,
  }
}

/**
 * 加载并校验来源模板。模板须属于批次作物且操作类型一致；
 * 作业日期允许在模板默认日期基础上修正，因此不要求日期完全相等。
 */
async function resolveTemplate(templateId, batch, operationType, { transaction } = {}) {
  const template = await CropOperationTemplate.findByPk(templateId, { transaction })
  if (!template) throw new AppError(40001, '来源模板不存在', 400)
  if (Number(template.cropId) !== Number(batch.cropId)) {
    throw new AppError(40001, '来源模板与批次作物不匹配', 400)
  }
  if (operationType && template.operationType !== operationType) {
    throw new AppError(40001, '来源模板的农事类型与操作类型不匹配', 400)
  }
  return template
}

async function createRecord(payload = {}, user) {
  const batchId = parseId(payload.batchId, '种植批次')
  const recordId = await sequelize.transaction(async (transaction) => {
    const { batch, farm } = await batchService.getBatchContext(batchId, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (batch.growthStatus === 'harvested') {
      throw new AppError(40901, '批次已采收，不可新增农事记录', 409)
    }
    const plantingDate = toDateOnly(batch.plantingDate)

    const templateId = parseOptionalId(payload.sourceTemplateId, '来源模板')
    const sourceType =
      payload.sourceType === undefined
        ? templateId
          ? 'template'
          : 'manual'
        : parseEnumValue(payload.sourceType, SOURCE_TYPES, '来源类型')
    if (sourceType === 'template' && !templateId) {
      throw new AppError(40001, '模板来源农事记录必须指定来源模板', 400)
    }
    if (sourceType === 'manual' && templateId) {
      throw new AppError(40001, '手工农事记录不能指定来源模板', 400)
    }

    let template = null
    if (templateId) {
      template = await resolveTemplate(templateId, batch, null, { transaction })
    }

    const operationType =
      payload.operationType !== undefined
        ? parseEnumValue(payload.operationType, OPERATION_TYPES, '农事类型')
        : template
          ? template.operationType
          : null
    if (!operationType) throw new AppError(40001, '农事类型不能为空', 400)
    if (template && template.operationType !== operationType) {
      throw new AppError(40001, '来源模板的农事类型与操作类型不匹配', 400)
    }

    let operationDate
    if (payload.operationDate !== undefined && payload.operationDate !== null && payload.operationDate !== '') {
      operationDate = parseDateOnly(payload.operationDate, '作业日期')
    } else if (template) {
      operationDate = shiftDateString(plantingDate, Number(template.dayOffset || 0))
    } else {
      throw new AppError(40001, '作业日期不能为空', 400)
    }
    if (operationDate < plantingDate) {
      throw new AppError(40001, '作业日期不能早于批次种植日期', 400)
    }

    const content =
      payload.content !== undefined
        ? optionalText(payload.content, '作业内容', 500)
        : template?.content ?? null
    const material =
      payload.material !== undefined
        ? optionalText(payload.material, '使用物料', 100)
        : template?.material ?? null
    const amountPerMu =
      payload.amountPerMu !== undefined
        ? parseAmount(payload.amountPerMu, '每亩用量')
        : template
          ? toNumberOrNull(template.amountPerMu)
          : null
    const amountUnit =
      payload.amountUnit !== undefined
        ? optionalText(payload.amountUnit, '用量单位', 20) || 'kg/亩'
        : template?.amountUnit || 'kg/亩'
    const remark = optionalText(payload.remark, '备注', 500)
    const status = parseEnumValue(payload.status, STATUSES, '农事状态', 'done')

    let operatorIds
    const operatorInput =
      payload.operatorIds !== undefined ? payload.operatorIds : payload.operatorUserIds
    if (operatorInput !== undefined) {
      operatorIds = normalizeOperatorIds(operatorInput)
    } else {
      const defaultOperator = await resolveDefaultOrdinaryUser(farm, user, { transaction })
      if (!defaultOperator) throw new AppError(40001, '作业人至少一人', 400)
      operatorIds = [defaultOperator]
    }
    await validateOperators(operatorIds, { transaction })

    const record = await FarmingRecord.create(
      {
        batchId: batch.id,
        operationType,
        operationDate,
        content,
        material,
        amountPerMu,
        amountUnit,
        sourceTemplateId: template ? template.id : null,
        sourceType: template ? 'template' : 'manual',
        status,
        remark,
        referenceVersion: template ? template.referenceVersion || null : null,
        createdBy: currentUserId(user) || null,
      },
      { transaction },
    )
    await FarmingRecordOperator.bulkCreate(
      operatorIds.map((userId) => ({ farmingRecordId: record.id, userId })),
      { transaction },
    )
    return record.id
  })

  return getRecord(recordId, user)
}

async function updateRecord(recordId, payload = {}, user) {
  const id = await sequelize.transaction(async (transaction) => {
    const { record, batch } = await loadRecordContext(recordId, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
      lockBatch: true,
    })
    if (batch.growthStatus === 'harvested') {
      throw new AppError(40901, '批次已采收，不可修改农事记录', 409)
    }
    if (payload.batchId !== undefined) {
      if (parseId(payload.batchId, '种植批次') !== Number(record.batchId)) {
        throw new AppError(40001, '农事记录不能更换批次', 400)
      }
    }
    const editable = [
      'operationType',
      'operationDate',
      'content',
      'material',
      'amountPerMu',
      'amountUnit',
      'remark',
      'sourceTemplateId',
      'sourceType',
      'status',
      'operatorIds',
      'operatorUserIds',
    ]
    if (!editable.some((field) => payload[field] !== undefined)) {
      throw new AppError(40001, '请提供需要修改的字段', 400)
    }

    let nextSourceType = record.sourceType
    if (record.sourceType === 'simulation') {
      if (payload.sourceType !== undefined && payload.sourceType !== 'simulation') {
        throw new AppError(40001, '模拟自动填报记录不能修改来源类型', 400)
      }
      nextSourceType = 'simulation'
    } else if (payload.sourceType !== undefined) {
      if (payload.sourceType === 'simulation') {
        throw new AppError(40001, '手工记录不能改为模拟自动填报来源', 400)
      }
      nextSourceType = parseEnumValue(payload.sourceType, SOURCE_TYPES, '来源类型')
    } else if (payload.sourceTemplateId !== undefined) {
      nextSourceType = payload.sourceTemplateId ? 'template' : 'manual'
    }
    let nextTemplateId =
      payload.sourceTemplateId !== undefined
        ? parseOptionalId(payload.sourceTemplateId, '来源模板')
        : record.sourceTemplateId
    if (nextSourceType === 'manual') {
      if (payload.sourceTemplateId) {
        throw new AppError(40001, '手工农事记录不能指定来源模板', 400)
      }
      nextTemplateId = null
    } else if (!nextTemplateId) {
      throw new AppError(40001, '模板来源农事记录必须指定来源模板', 400)
    }

    let template = null
    if (nextTemplateId) {
      template = await CropOperationTemplate.findByPk(nextTemplateId, { transaction })
      if (!template) throw new AppError(40001, '来源模板不存在', 400)
      if (Number(template.cropId) !== Number(batch.cropId)) {
        throw new AppError(40001, '来源模板与批次作物不匹配', 400)
      }
    }

    const operationType =
      payload.operationType !== undefined
        ? parseEnumValue(payload.operationType, OPERATION_TYPES, '农事类型')
        : record.operationType
    if (template && template.operationType !== operationType) {
      throw new AppError(40001, '来源模板的农事类型与操作类型不匹配', 400)
    }
    const plantingDate = toDateOnly(batch.plantingDate)
    const operationDate =
      payload.operationDate !== undefined
        ? parseDateOnly(payload.operationDate, '作业日期')
        : toDateOnly(record.operationDate)
    if (operationDate < plantingDate) {
      throw new AppError(40001, '作业日期不能早于批次种植日期', 400)
    }

    const updates = {
      operationType,
      operationDate,
      sourceType: nextSourceType,
      sourceTemplateId: template ? template.id : null,
      referenceVersion: template ? template.referenceVersion || null : null,
    }
    if (payload.content !== undefined) {
      updates.content = optionalText(payload.content, '作业内容', 500)
    }
    if (payload.material !== undefined) {
      updates.material = optionalText(payload.material, '使用物料', 100)
    }
    if (payload.amountPerMu !== undefined) {
      updates.amountPerMu = parseAmount(payload.amountPerMu, '每亩用量')
    }
    if (payload.amountUnit !== undefined) {
      updates.amountUnit = optionalText(payload.amountUnit, '用量单位', 20) || 'kg/亩'
    }
    if (payload.remark !== undefined) {
      updates.remark = optionalText(payload.remark, '备注', 500)
    }
    if (payload.status !== undefined) {
      updates.status = parseEnumValue(payload.status, STATUSES, '农事状态')
    }

    let nextOperatorIds = null
    const nextOperatorInput =
      payload.operatorIds !== undefined ? payload.operatorIds : payload.operatorUserIds
    if (nextOperatorInput !== undefined) {
      nextOperatorIds = normalizeOperatorIds(nextOperatorInput)
      const existingLinks = await FarmingRecordOperator.findAll({
        where: { farmingRecordId: record.id },
        attributes: ['userId'],
        transaction,
      })
      await validateOperators(nextOperatorIds, {
        transaction,
        allowExisting: existingLinks.map((link) => link.userId),
      })
    }

    await record.update(updates, { transaction })
    if (nextOperatorIds) {
      await FarmingRecordOperator.destroy({
        where: { farmingRecordId: record.id },
        transaction,
      })
      await FarmingRecordOperator.bulkCreate(
        nextOperatorIds.map((userId) => ({ farmingRecordId: record.id, userId })),
        { transaction },
      )
    }
    return record.id
  })

  return getRecord(id, user)
}

async function deleteRecord(recordId, user) {
  return sequelize.transaction(async (transaction) => {
    const { record, batch } = await loadRecordContext(recordId, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
      lockBatch: true,
    })
    if (batch.growthStatus === 'harvested') {
      throw new AppError(40901, '批次已采收，不可删除农事记录', 409)
    }
    const result = {
      id: record.id,
      batchId: record.batchId,
      operationType: record.operationType,
      operationDate: toDateOnly(record.operationDate),
    }
    await FarmingRecordOperator.destroy({
      where: { farmingRecordId: record.id },
      transaction,
    })
    await record.destroy({ transaction })
    return result
  })
}

async function getRecordsForBatch(batchId) {
  const records = await FarmingRecord.findAll({
    where: { batchId },
    order: [
      ['operationDate', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return decorateRecords(records)
}

async function templateSuggestions(query = {}, user) {
  const batchId = parseId(query.batchId, '种植批次')
  const operationType =
    query.operationType !== undefined && query.operationType !== ''
      ? parseEnumValue(query.operationType, OPERATION_TYPES, '农事类型')
      : null
  const { batch } = await batchService.getBatchContext(batchId, user)
  const where = { cropId: batch.cropId }
  if (operationType) where.operationType = operationType
  const templates = await CropOperationTemplate.findAll({
    where,
    order: [
      ['operationType', 'ASC'],
      ['dayOffset', 'ASC'],
      ['sequenceNo', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  if (templates.length === 0) return []

  const templateIds = templates.map((template) => template.id)
  const records = await FarmingRecord.findAll({
    where: {
      batchId: batch.id,
      sourceTemplateId: { [Op.in]: templateIds },
    },
    attributes: ['id', 'sourceTemplateId', 'status'],
  })
  const counts = new Map()
  for (const record of records) {
    const key = String(record.sourceTemplateId)
    if (!counts.has(key)) counts.set(key, { total: 0, planned: 0, done: 0 })
    const item = counts.get(key)
    item.total += 1
    if (record.status === 'planned') item.planned += 1
    if (record.status === 'done') item.done += 1
  }
  const plantingDate = toDateOnly(batch.plantingDate)
  return templates.map((template) => {
    const plain = template.toJSON ? template.toJSON() : template
    const count = counts.get(String(plain.id)) || { total: 0, planned: 0, done: 0 }
    return {
      templateId: plain.id,
      cropId: plain.cropId,
      operationType: plain.operationType,
      operationTypeLabel: OPERATION_TYPE_LABELS[plain.operationType] || plain.operationType,
      dayOffset: Number(plain.dayOffset || 0),
      sequenceNo: Number(plain.sequenceNo || 0),
      defaultDate: shiftDateString(plantingDate, Number(plain.dayOffset || 0)),
      content: plain.content,
      material: plain.material,
      amountPerMu: toNumberOrNull(plain.amountPerMu),
      amountUnit: plain.amountUnit,
      referenceVersion: plain.referenceVersion,
      alreadyRecorded: count.total > 0,
      recordedCount: count.total,
      plannedCount: count.planned,
      doneCount: count.done,
    }
  })
}

/**
 * P1：按文档B为批次幂等生成 planned 农事计划记录。
 * 同一批次+同一来源模板已有记录时跳过，不重复生成。
 */
async function generatePlanRecords(batchId, user, payload = {}) {
  const { batch } = await batchService.getBatchContext(batchId, user)
  const operation = await sequelize.transaction(async (transaction) => {
    const { batch: lockedBatch, farm } = await batchService.getBatchContext(batchId, user, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (lockedBatch.growthStatus === 'harvested') {
      throw new AppError(40901, '批次已采收，不可生成计划农事记录', 409)
    }
    const templates = await CropOperationTemplate.findAll({
      where: { cropId: lockedBatch.cropId },
      order: [
        ['operationType', 'ASC'],
        ['dayOffset', 'ASC'],
        ['sequenceNo', 'ASC'],
        ['id', 'ASC'],
      ],
      transaction,
    })
    const existing = await FarmingRecord.findAll({
      where: {
        batchId: lockedBatch.id,
        sourceTemplateId: { [Op.ne]: null },
      },
      attributes: ['sourceTemplateId'],
      transaction,
    })
    const existingTemplateIds = new Set(existing.map((record) => Number(record.sourceTemplateId)))

    let operatorIds
    const operatorInput =
      payload.operatorIds !== undefined ? payload.operatorIds : payload.operatorUserIds
    if (operatorInput !== undefined) {
      operatorIds = normalizeOperatorIds(operatorInput)
    } else {
      const defaultOperator = await resolveDefaultOrdinaryUser(farm, user, { transaction })
      if (!defaultOperator) throw new AppError(40001, '作业人至少一人', 400)
      operatorIds = [defaultOperator]
    }
    await validateOperators(operatorIds, { transaction })

    const plantingDate = toDateOnly(lockedBatch.plantingDate)
    const createdIds = []
    let skippedCount = 0
    for (const template of templates) {
      if (existingTemplateIds.has(Number(template.id))) {
        skippedCount += 1
        continue
      }
      const record = await FarmingRecord.create(
        {
          batchId: lockedBatch.id,
          operationType: template.operationType,
          operationDate: shiftDateString(plantingDate, Number(template.dayOffset || 0)),
          content: template.content,
          material: template.material,
          amountPerMu: template.amountPerMu,
          amountUnit: template.amountUnit,
          sourceTemplateId: template.id,
          sourceType: 'template',
          status: 'planned',
          remark: null,
          referenceVersion: template.referenceVersion,
          createdBy: currentUserId(user) || null,
        },
        { transaction },
      )
      createdIds.push(record.id)
    }
    if (createdIds.length > 0) {
      await FarmingRecordOperator.bulkCreate(
        createdIds.flatMap((recordId) =>
          operatorIds.map((userId) => ({ farmingRecordId: recordId, userId })),
        ),
        { transaction },
      )
    }
    return {
      batchId: batch.id,
      totalTemplates: templates.length,
      createdIds,
      skippedCount,
    }
  })

  const records = await getRecordsByIds(operation.createdIds)
  return {
    batchId: operation.batchId,
    totalTemplates: operation.totalTemplates,
    createdCount: operation.createdIds.length,
    skippedCount: operation.skippedCount,
    records,
  }
}

module.exports = {
  OPERATION_TYPE_LABELS,
  OPERATION_TYPES,
  SOURCE_TYPES,
  STATUSES,
  listRecords,
  getRecord,
  createRecord,
  updateRecord,
  deleteRecord,
  templateSuggestions,
  generatePlanRecords,
  getRecordsForBatch,
}

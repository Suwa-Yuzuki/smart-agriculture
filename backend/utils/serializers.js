const { toZonedIsoString } = require('./datetime')
const { METRIC_UNITS } = require('./metrics')

function serializeRole(role) {
  if (!role) return null
  const plain = role.toJSON ? role.toJSON() : role
  return {
    id: plain.id,
    name: plain.name,
    code: plain.code,
    description: plain.description,
    status: plain.status,
    isSystem: Boolean(plain.isSystem),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializeUser(user) {
  if (!user) return null
  const plain = user.toJSON ? user.toJSON() : user
  const result = {
    id: plain.id,
    username: plain.username,
    realName: plain.realName,
    phone: plain.phone,
    email: plain.email,
    status: plain.status,
    mustChangePassword: Boolean(plain.mustChangePassword),
    lastLoginAt: plain.lastLoginAt,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
  if (Array.isArray(plain.roles)) {
    result.roles = plain.roles.map(serializeRole)
  }
  return result
}

function serializeSession(access) {
  return {
    user: serializeUser(access.user),
    permissions: access.permissions,
    menus: access.user.mustChangePassword ? [] : access.menus,
    mustChangePassword: Boolean(access.user.mustChangePassword),
    hasAdminPortal: Boolean(access.hasAdminPortal),
    hasUserPortal: Boolean(access.hasUserPortal),
  }
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isNaN(number) ? null : number
}

function serializeFarm(farm) {
  if (!farm) return null
  const plain = farm.toJSON ? farm.toJSON() : farm
  return {
    id: plain.id,
    name: plain.name,
    location: plain.location,
    area: numberOrNull(plain.area),
    managerName: plain.managerName,
    contact: plain.contact,
    description: plain.description,
    status: plain.status,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializeFarmArea(area) {
  if (!area) return null
  const plain = area.toJSON ? area.toJSON() : area
  const result = {
    id: plain.id,
    farmId: plain.farmId,
    name: plain.name,
    area: numberOrNull(plain.area),
    location: plain.location,
    description: plain.description,
    status: plain.status,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
  if (plain.farm) {
    result.farmName = plain.farm.name
    result.farmStatus = plain.farm.status
  }
  return result
}

function serializeCropCategory(category) {
  if (!category) return null
  const plain = category.toJSON ? category.toJSON() : category
  const result = {
    id: plain.id,
    name: plain.name,
    description: plain.description,
    sort: Number(plain.sort || 0),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
  if (plain.cropCount !== undefined) {
    result.cropCount = Number(plain.cropCount || 0)
  }
  return result
}

function serializeCrop(crop) {
  if (!crop) return null
  const plain = crop.toJSON ? crop.toJSON() : crop
  return {
    id: plain.id,
    categoryId: plain.categoryId,
    categoryName: plain.category?.name || null,
    name: plain.name,
    variety: plain.variety,
    growthCycleDays: numberOrNull(plain.growthCycleDays),
    suitableTempMin: numberOrNull(plain.suitableTempMin),
    suitableTempMax: numberOrNull(plain.suitableTempMax),
    suitableHumidityMin: numberOrNull(plain.suitableHumidityMin),
    suitableHumidityMax: numberOrNull(plain.suitableHumidityMax),
    suitableLightMin: numberOrNull(plain.suitableLightMin),
    suitableLightMax: numberOrNull(plain.suitableLightMax),
    requirements: plain.requirements,
    status: plain.status,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializePlantingPlan(plan) {
  if (!plan) return null
  const plain = plan.toJSON ? plan.toJSON() : plan
  return {
    id: plain.id,
    name: plain.name,
    cropId: plain.cropId,
    cropName: plain.crop?.name || null,
    farmId: plain.farmId,
    farmName: plain.farm?.name || null,
    areaId: plain.areaId,
    areaName: plain.farmArea?.name || null,
    plannedArea: numberOrNull(plain.plannedArea),
    startDate: plain.startDate,
    endDate: plain.endDate,
    managerName: plain.managerName,
    status: plain.status,
    remark: plain.remark,
    createdBy: plain.createdBy,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializePlantingBatch(batch) {
  if (!batch) return null
  const plain = batch.toJSON ? batch.toJSON() : batch
  return {
    id: plain.id,
    batchNo: plain.batchNo,
    name: plain.name,
    cropId: plain.cropId,
    cropName: plain.crop?.name || null,
    farmId: plain.farmId,
    farmName: plain.farm?.name || null,
    areaId: plain.areaId,
    areaName: plain.farmArea?.name || null,
    plantingDate: plain.plantingDate,
    area: numberOrNull(plain.area),
    expectedHarvestDate: plain.expectedHarvestDate,
    status: plain.status,
    managerName: plain.managerName,
    remark: plain.remark,
    createdBy: plain.createdBy,
    farmingRecordCount: Number(plain.farmingRecordCount || 0),
    harvestRecordCount: Number(plain.harvestRecordCount || 0),
    harvestAreaTotal: Number(plain.harvestAreaTotal || 0),
    harvestYieldTotal: Number(plain.harvestYieldTotal || 0),
    averageYield:
      plain.averageYield === null || plain.averageYield === undefined
        ? null
        : Number(plain.averageYield),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializeFarmingRecord(record) {
  if (!record) return null
  const plain = record.toJSON ? record.toJSON() : record
  return {
    id: plain.id,
    batchId: plain.batchId,
    batchNo: plain.batch?.batchNo || null,
    batchName: plain.batch?.name || null,
    cropName: plain.batch?.crop?.name || null,
    farmName: plain.batch?.farm?.name || null,
    areaName: plain.batch?.farmArea?.name || null,
    type: plain.type,
    operationTime: plain.operationTime,
    operatorName: plain.operatorName,
    content: plain.content,
    material: plain.material,
    dosage: plain.dosage,
    remark: plain.remark,
    createdBy: plain.createdBy,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializeHarvestRecord(record) {
  if (!record) return null
  const plain = record.toJSON ? record.toJSON() : record
  return {
    id: plain.id,
    batchId: plain.batchId,
    batchNo: plain.batch?.batchNo || null,
    batchName: plain.batch?.name || null,
    cropName: plain.batch?.crop?.name || null,
    farmName: plain.batch?.farm?.name || null,
    areaName: plain.batch?.farmArea?.name || null,
    harvestDate: plain.harvestDate,
    harvestArea: numberOrNull(plain.harvestArea),
    yield: numberOrNull(plain.yield),
    operatorName: plain.operatorName,
    remark: plain.remark,
    createdBy: plain.createdBy,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializeEnvironmentData(data) {
  if (!data) return null
  const plain = data.toJSON ? data.toJSON() : data
  return {
    id: plain.id,
    deviceId: plain.deviceId,
    deviceNo: plain.device?.deviceNo || null,
    deviceName: plain.device?.name || null,
    farmId: plain.farmId,
    farmName: plain.farm?.name || null,
    areaId: plain.areaId,
    areaName: plain.farmArea?.name || null,
    metric: plain.metric,
    value: numberOrNull(plain.value),
    unit: METRIC_UNITS[plain.metric] || '',
    collectTime: toZonedIsoString(plain.collectTime),
    simulated: true,
  }
}

function serializeDevice(device, latestData = null) {
  if (!device) return null
  const plain = device.toJSON ? device.toJSON() : device
  return {
    id: plain.id,
    deviceNo: plain.deviceNo,
    name: plain.name,
    type: plain.type,
    unit: METRIC_UNITS[plain.type] || '',
    farmId: plain.farmId,
    farmName: plain.farm?.name || null,
    areaId: plain.areaId,
    areaName: plain.farmArea?.name || null,
    status: plain.status,
    remark: plain.remark,
    latestData: latestData
      ? {
          id: latestData.id,
          metric: latestData.metric,
          value: numberOrNull(latestData.value),
          unit: METRIC_UNITS[latestData.metric] || '',
          collectTime: toZonedIsoString(latestData.collectTime),
          simulated: true,
        }
      : null,
    createdAt: toZonedIsoString(plain.createdAt),
    updatedAt: toZonedIsoString(plain.updatedAt),
  }
}

function serializeEnvironmentThreshold(threshold) {
  if (!threshold) return null
  const plain = threshold.toJSON ? threshold.toJSON() : threshold
  return {
    id: plain.id,
    farmId: plain.farmId,
    farmName: plain.farm?.name || null,
    areaId: plain.areaId,
    areaName: plain.farmArea?.name || null,
    metric: plain.metric,
    unit: METRIC_UNITS[plain.metric] || '',
    lowerLimit: numberOrNull(plain.lowerLimit),
    upperLimit: numberOrNull(plain.upperLimit),
    enabled: Boolean(plain.enabled),
    remark: plain.remark,
    createdBy: plain.createdBy,
    createdAt: toZonedIsoString(plain.createdAt),
    updatedAt: toZonedIsoString(plain.updatedAt),
  }
}

function serializeWarningRecord(warning) {
  if (!warning) return null
  const plain = warning.toJSON ? warning.toJSON() : warning
  const sourceData = plain.sourceData
    ? {
        id: plain.sourceData.id,
        metric: plain.sourceData.metric,
        value: numberOrNull(plain.sourceData.value),
        collectTime: toZonedIsoString(plain.sourceData.collectTime),
      }
    : null
  return {
    id: plain.id,
    farmId: plain.farmId,
    farmName: plain.farm?.name || null,
    areaId: plain.areaId,
    areaName: plain.farmArea?.name || null,
    deviceId: plain.deviceId,
    deviceNo: plain.device?.deviceNo || null,
    deviceName: plain.device?.name || null,
    deviceFarmName: plain.device?.farm?.name || null,
    deviceAreaName: plain.device?.farmArea?.name || null,
    envDataId: plain.envDataId,
    thresholdId: plain.thresholdId,
    metric: plain.metric,
    unit: METRIC_UNITS[plain.metric] || '',
    direction: plain.direction,
    triggerValue: numberOrNull(plain.triggerValue),
    latestValue: numberOrNull(plain.latestValue),
    lowerLimitSnapshot: numberOrNull(plain.lowerLimitSnapshot),
    upperLimitSnapshot: numberOrNull(plain.upperLimitSnapshot),
    triggeredAt: toZonedIsoString(plain.triggeredAt),
    latestTriggeredAt: toZonedIsoString(plain.latestTriggeredAt),
    triggerCount: Number(plain.triggerCount || 0),
    status: plain.status,
    handledBy: plain.handledBy,
    handledByName:
      plain.handler?.realName || plain.handler?.username || null,
    handledAt: toZonedIsoString(plain.handledAt),
    handleNote: plain.handleNote,
    sourceData,
    createdAt: toZonedIsoString(plain.createdAt),
    updatedAt: toZonedIsoString(plain.updatedAt),
  }
}

function serializeOperationLog(log) {
  if (!log) return null
  const plain = log.toJSON ? log.toJSON() : log
  return {
    id: plain.id,
    userId: plain.userId,
    username: plain.username,
    module: plain.module,
    action: plain.action,
    targetType: plain.targetType,
    targetId: plain.targetId,
    detail: plain.detail,
    result: plain.result,
    ip: plain.ip,
    createdAt: toZonedIsoString(plain.createdAt),
  }
}

module.exports = {
  serializeRole,
  serializeUser,
  serializeSession,
  serializeFarm,
  serializeFarmArea,
  serializeCropCategory,
  serializeCrop,
  serializePlantingPlan,
  serializePlantingBatch,
  serializeFarmingRecord,
  serializeHarvestRecord,
  serializeEnvironmentData,
  serializeDevice,
  serializeEnvironmentThreshold,
  serializeWarningRecord,
  serializeOperationLog,
}

const AppError = require('../utils/AppError')
const {
  Farm,
  PlantingBatch,
  SimulationRun,
  SimulationReport,
  FarmConfigVersion,
  ClimateLocation,
} = require('../models')

function isAdmin(user) {
  return Boolean(
    user?.roles?.some((role) => role.code === 'admin') ||
      user?.permissions?.includes('data:view-all'),
  )
}

function userId(user) {
  return user?.user?.id
}

function farmScopeWhere(user) {
  return isAdmin(user) ? {} : { ownerUserId: userId(user) }
}

function ensureOwnerOrAdmin(user, ownerUserId, message = '无权访问该数据') {
  if (!isAdmin(user) && Number(ownerUserId) !== Number(userId(user))) {
    throw new AppError(40301, message, 403)
  }
}

async function getScopedFarm(farmId, user, options = {}) {
  const farm = await Farm.findByPk(farmId, options)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该农场')
  return farm
}

async function getScopedConfigVersion(versionId, user, options = {}) {
  const version = await FarmConfigVersion.findByPk(versionId, options)
  if (!version) throw new AppError(40401, '配置版本不存在', 404)
  const farm = await Farm.findByPk(version.farmId, options)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该配置版本')
  return { version, farm }
}

async function getScopedBatch(batchId, user, options = {}) {
  const batch = await PlantingBatch.findByPk(batchId, options)
  if (!batch) throw new AppError(40401, '批次不存在', 404)
  ensureOwnerOrAdmin(user, batch.ownerUserId, '无权访问该批次')
  return batch
}

async function getScopedRun(runId, user, options = {}) {
  const run = await SimulationRun.findByPk(runId, options)
  if (!run) throw new AppError(40401, '模拟运行不存在', 404)
  const farm = await Farm.findByPk(run.farmId, options)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该模拟运行')
  return { run, farm }
}

async function getScopedReport(reportId, user, options = {}) {
  const report = await SimulationReport.findByPk(reportId, options)
  if (!report) throw new AppError(40401, '模拟报告不存在', 404)
  const farm = await Farm.findByPk(report.farmId, options)
  if (!farm) throw new AppError(40401, '农场不存在', 404)
  ensureOwnerOrAdmin(user, farm.ownerUserId, '无权访问该模拟报告')
  return { report, farm }
}

async function getVisibleClimateLocation(locationId, user, options = {}) {
  const location = await ClimateLocation.findByPk(locationId, options)
  if (!location) throw new AppError(40401, '气候场景不存在', 404)
  if (
    !location.isBuiltin &&
    !isAdmin(user) &&
    Number(location.ownerUserId) !== Number(userId(user))
  ) {
    throw new AppError(40301, '无权访问该气候场景', 403)
  }
  return location
}

async function getAccessibleFarmIds(user, extraWhere = {}) {
  const where = { ...farmScopeWhere(user), ...extraWhere }
  const farms = await Farm.findAll({ where, attributes: ['id'] })
  return farms.map((farm) => farm.id)
}

module.exports = {
  isAdmin,
  userId,
  farmScopeWhere,
  ensureOwnerOrAdmin,
  getScopedFarm,
  getScopedConfigVersion,
  getScopedBatch,
  getScopedRun,
  getScopedReport,
  getVisibleClimateLocation,
  getAccessibleFarmIds,
}

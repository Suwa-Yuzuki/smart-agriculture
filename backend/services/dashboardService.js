const { Op } = require('sequelize')
const {
  User,
  Farm,
  FarmArea,
  Crop,
  PlantingBatch,
  Device,
  EnvironmentData,
  WarningRecord,
} = require('../models')
const { getTodayDateString } = require('../utils/timeRange')
const { parseDateTime } = require('../utils/datetime')
const { METRICS } = require('../utils/metrics')
const environmentDataService = require('./environmentDataService')
const warningService = require('./warningService')

const DAY_MS = 24 * 60 * 60 * 1000

async function getEnvironmentTrends() {
  return Promise.all(
    METRICS.map((metric) =>
      environmentDataService.getEnvironmentTrend({
        metric,
        granularity: 'hour',
      }),
    ),
  )
}

async function getUserOverview() {
  const [
    farmCount,
    areaCount,
    cropCount,
    growingBatchCount,
    activeDeviceCount,
    pendingWarningCount,
    warningResult,
    latestEnvironment,
    environmentTrend,
  ] = await Promise.all([
    Farm.count(),
    FarmArea.count(),
    Crop.count(),
    PlantingBatch.count({ where: { status: 'growing' } }),
    Device.count({ where: { status: 'active' } }),
    WarningRecord.count({ where: { status: 'pending' } }),
    warningService.listWarnings({ page: 1, pageSize: 5 }),
    environmentDataService.getLatestEnvironmentData({}),
    getEnvironmentTrends(),
  ])

  return {
    farmCount,
    areaCount,
    cropCount,
    growingBatchCount,
    activeDeviceCount,
    pendingWarningCount,
    latestWarnings: warningResult.list,
    latestEnvironment: latestEnvironment.list,
    environmentTrend,
  }
}

async function getAdminOverview() {
  const now = new Date()
  const todayStart = parseDateTime(getTodayDateString(now))
  const todayEnd = new Date(todayStart.getTime() + DAY_MS)

  const [
    userCount,
    farmCount,
    areaCount,
    cropCount,
    batchCount,
    growingBatchCount,
    activeDeviceCount,
    environmentDataTotal,
    environmentDataToday,
    pendingWarningCount,
    handledWarningCount,
    warningResult,
    environmentTrend,
  ] = await Promise.all([
    User.count(),
    Farm.count(),
    FarmArea.count(),
    Crop.count(),
    PlantingBatch.count(),
    PlantingBatch.count({ where: { status: 'growing' } }),
    Device.count({ where: { status: 'active' } }),
    EnvironmentData.count(),
    EnvironmentData.count({
      where: {
        collectTime: {
          [Op.gte]: todayStart,
          [Op.lt]: todayEnd,
        },
      },
    }),
    WarningRecord.count({ where: { status: 'pending' } }),
    WarningRecord.count({ where: { status: 'handled' } }),
    warningService.listWarnings({ page: 1, pageSize: 5 }),
    getEnvironmentTrends(),
  ])

  return {
    userCount,
    farmCount,
    areaCount,
    cropCount,
    batchCount,
    growingBatchCount,
    activeDeviceCount,
    environmentDataTotal,
    environmentDataToday,
    pendingWarningCount,
    handledWarningCount,
    recentWarnings: warningResult.list,
    environmentTrend,
  }
}

module.exports = {
  getUserOverview,
  getAdminOverview,
}

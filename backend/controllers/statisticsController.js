const statisticsService = require('../services/statisticsService')
const { sendSuccess } = require('../utils/response')

async function getEnvironmentTrend(req, res) {
  sendSuccess(res, await statisticsService.getEnvironmentStatistics(req.query))
}

async function getWarningStatistics(req, res) {
  sendSuccess(res, await statisticsService.getWarningStatistics(req.query))
}

async function getPlantingAreaStatistics(req, res) {
  sendSuccess(res, await statisticsService.getPlantingAreaStatistics(req.query))
}

async function getYieldStatistics(req, res) {
  sendSuccess(res, await statisticsService.getYieldStatistics(req.query))
}

module.exports = {
  getEnvironmentTrend,
  getWarningStatistics,
  getPlantingAreaStatistics,
  getYieldStatistics,
}

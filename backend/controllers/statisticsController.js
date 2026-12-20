const statisticsService = require('../services/statisticsService')
const { sendSuccess } = require('../utils/response')

async function getOverview(req, res) {
  const data = await statisticsService.getStatisticsOverview(req.query, req.user)
  sendSuccess(res, data)
}

async function getTrend(req, res) {
  const data = await statisticsService.getStatisticsTrend(req.query, req.user)
  sendSuccess(res, data)
}

async function getBreakdown(req, res) {
  const data = await statisticsService.getStatisticsBreakdown(req.query, req.user)
  sendSuccess(res, data)
}

module.exports = {
  getOverview,
  getTrend,
  getBreakdown,
}

const dashboardService = require('../services/dashboardService')
const { sendSuccess } = require('../utils/response')

async function getUserOverview(req, res) {
  const data = await dashboardService.getUserOverview(req.user)
  sendSuccess(res, data)
}

async function getAdminOverview(req, res) {
  const data = await dashboardService.getAdminOverview(req.user)
  sendSuccess(res, data)
}

module.exports = {
  getUserOverview,
  getAdminOverview,
}

const dashboardService = require('../services/dashboardService')
const { sendSuccess } = require('../utils/response')

async function getUserOverview(_req, res) {
  sendSuccess(res, await dashboardService.getUserOverview())
}

async function getAdminOverview(_req, res) {
  sendSuccess(res, await dashboardService.getAdminOverview())
}

module.exports = {
  getUserOverview,
  getAdminOverview,
}

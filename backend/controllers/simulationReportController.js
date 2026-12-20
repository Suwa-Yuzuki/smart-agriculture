const simulationReportService = require('../services/simulationReportService')
const { sendSuccess } = require('../utils/response')

async function listReports(req, res) {
  sendSuccess(res, await simulationReportService.listReports(req.query, req.user))
}

async function listUnsubmittedReports(req, res) {
  sendSuccess(res, await simulationReportService.listUnsubmittedReports(req.query, req.user))
}

async function getReport(req, res) {
  sendSuccess(res, await simulationReportService.getReportDetail(req.params.id, req.user))
}

async function updateReportSummary(req, res) {
  const data = await simulationReportService.updateReportSummary(
    req.params.id,
    req.body,
    req.user,
    { ip: req.ip },
  )
  sendSuccess(res, data)
}

async function submitReport(req, res) {
  const data = await simulationReportService.submitReport(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function reviewReport(req, res) {
  const data = await simulationReportService.reviewReport(
    req.params.id,
    req.body,
    req.user,
    { ip: req.ip },
  )
  sendSuccess(res, data)
}

async function destroyReport(req, res) {
  const data = await simulationReportService.destroyReport(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function remindReport(req, res) {
  const data = await simulationReportService.remindReport(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

module.exports = {
  listReports,
  listUnsubmittedReports,
  getReport,
  updateReportSummary,
  submitReport,
  reviewReport,
  destroyReport,
  remindReport,
}

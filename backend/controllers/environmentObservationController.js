const environmentObservationService = require('../services/environmentObservationService')
const { sendSuccess } = require('../utils/response')

async function listEnvironmentObservations(req, res) {
  const data = await environmentObservationService.listEnvironmentObservations(
    req.query,
    req.user,
  )
  sendSuccess(res, data)
}

async function getLatestEnvironmentObservations(req, res) {
  const data = await environmentObservationService.getLatestEnvironmentObservations(
    req.query,
    req.user,
  )
  sendSuccess(res, data)
}

async function getEnvironmentObservationTrend(req, res) {
  const data = await environmentObservationService.getEnvironmentObservationTrend(
    req.query,
    req.user,
  )
  sendSuccess(res, data)
}

async function getEnvironmentObservationById(req, res) {
  const data = await environmentObservationService.getEnvironmentObservationById(
    req.params.id,
    req.user,
  )
  sendSuccess(res, data)
}

module.exports = {
  listEnvironmentObservations,
  getLatestEnvironmentObservations,
  getEnvironmentObservationTrend,
  getEnvironmentObservationById,
}

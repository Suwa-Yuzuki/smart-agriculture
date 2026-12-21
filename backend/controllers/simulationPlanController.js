const simulationPlanService = require('../services/simulationPlanService')
const { sendSuccess } = require('../utils/response')

async function getReadiness(req, res) {
  const data = await simulationPlanService.getSimulationReadiness(req.params.id, req.user)
  sendSuccess(res, data)
}

async function submitSimulationApproval(req, res) {
  const data = await simulationPlanService.submitSimulationApproval(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

module.exports = {
  getReadiness,
  submitSimulationApproval,
}

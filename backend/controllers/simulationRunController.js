const simulationRunService = require('../services/simulationRunService')
const { sendSuccess } = require('../utils/response')

async function startRun(req, res) {
  const data = await simulationRunService.startRun(req.params.id, req.body, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function listRuns(req, res) {
  sendSuccess(res, await simulationRunService.listRuns(req.query, req.user))
}

async function getRun(req, res) {
  sendSuccess(res, await simulationRunService.getRunDetail(req.params.id, req.user))
}

async function advanceRun(req, res) {
  const data = await simulationRunService.advanceRun(req.params.id, req.body, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function pauseRun(req, res) {
  const data = await simulationRunService.pauseRun(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function resumeRun(req, res) {
  const data = await simulationRunService.resumeRun(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function updateDuration(req, res) {
  const data = await simulationRunService.updateRunDuration(
    req.params.id,
    req.body,
    req.user,
    { ip: req.ip },
  )
  sendSuccess(res, data)
}

async function resetRun(req, res) {
  const data = await simulationRunService.resetRun(req.params.id, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function switchMode(req, res) {
  const data = await simulationRunService.switchRunMode(req.params.id, req.body, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function finishRun(req, res) {
  const data = await simulationRunService.finishRun(req.params.id, req.user, { ip: req.ip })
  sendSuccess(res, data)
}

async function replayRun(req, res) {
  const data = await simulationRunService.replayRun(req.params.id, req.user, { ip: req.ip })
  sendSuccess(res, data)
}

module.exports = {
  startRun,
  listRuns,
  getRun,
  advanceRun,
  pauseRun,
  resumeRun,
  updateDuration,
  resetRun,
  switchMode,
  finishRun,
  replayRun,
}

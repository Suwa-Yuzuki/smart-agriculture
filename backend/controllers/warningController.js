const warningService = require('../services/warningService')
const { sendSuccess } = require('../utils/response')

async function listWarnings(req, res) {
  sendSuccess(res, await warningService.listWarnings(req.query, req.user))
}

async function getWarning(req, res) {
  sendSuccess(res, await warningService.getWarningDetail(req.params.id, req.user))
}

async function handleWarning(req, res) {
  const data = await warningService.handleWarning(req.params.id, req.body, req.user, {
    ip: req.ip,
  })
  sendSuccess(res, data)
}

async function remindWarning(req, res) {
  const data = await warningService.remindWarning(req.params.id, req.user, { ip: req.ip })
  sendSuccess(res, data)
}

module.exports = {
  listWarnings,
  getWarning,
  handleWarning,
  remindWarning,
}

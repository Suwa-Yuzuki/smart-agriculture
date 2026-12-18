const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listOperationLogs(req, res) {
  sendSuccess(res, await operationLogService.listLogs(req.query))
}

module.exports = {
  listOperationLogs,
}

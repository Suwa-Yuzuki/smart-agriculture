const warningService = require('../services/warningService')
const operationLogService = require('../services/operationLogService')
const socket = require('../sockets')
const { sendSuccess } = require('../utils/response')

async function listWarnings(req, res) {
  sendSuccess(res, await warningService.listWarnings(req.query))
}

async function getWarning(req, res) {
  sendSuccess(res, { warning: await warningService.getWarning(req.params.id) })
}

async function handleWarning(req, res) {
  const result = await warningService.handleWarning(
    req.params.id,
    req.body.handleNote,
    req.user.user.id,
  )
  socket.emitWarningHandled({
    id: result.id,
    status: result.status,
    handledBy: result.handledBy,
    handledAt: result.handledAt,
    handleNote: result.handleNote,
  })
  await operationLogService.logRequest(req, {
    module: '智能预警',
    action: '处理预警',
    targetType: 'warning_record',
    targetId: result.id,
    detail: `处理预警 #${result.id}，触发次数 ${result.triggerCount}`,
    result: 'success',
  })
  sendSuccess(res, result)
}

module.exports = {
  listWarnings,
  getWarning,
  handleWarning,
}

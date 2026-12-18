const { OperationLog } = require('../models')

async function log({
  userId = null,
  username,
  module,
  action,
  targetType = null,
  targetId = null,
  detail = null,
  result = 'success',
  ip = null,
}) {
  try {
    await OperationLog.create({
      userId: userId || null,
      username: username || 'unknown',
      module,
      action,
      targetType,
      targetId: targetId == null ? null : String(targetId),
      detail,
      result,
      ip,
    })
  } catch (error) {
    // 操作日志写入失败不应影响主业务，详细错误输出到服务端日志。
    console.error('Failed to write operation log:', error.message)
  }
}

function logRequest(req, fields) {
  return log({
    userId: req.user?.user?.id ?? null,
    username: req.user?.user?.username || 'unknown',
    ip: req.ip,
    ...fields,
  })
}

module.exports = {
  log,
  logRequest,
}

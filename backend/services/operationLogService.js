const { Op } = require('sequelize')
const { OperationLog } = require('../models')
const { parsePagination } = require('../utils/pagination')
const { parseOptionalTimeRange } = require('../utils/timeRange')
const { serializeOperationLog } = require('../utils/serializers')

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

async function listLogs(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  if (query.username) where.username = { [Op.like]: `%${query.username}%` }
  if (query.module) where.module = query.module
  if (query.action) where.action = query.action
  if (query.result) where.result = query.result
  const { start, end } = parseOptionalTimeRange(query)
  if (start || end) {
    where.createdAt = {}
    if (start) where.createdAt[Op.gte] = start
    if (end) where.createdAt[Op.lt] = end
  }
  const result = await OperationLog.findAndCountAll({
    where,
    limit,
    offset,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: result.rows.map(serializeOperationLog),
    total: result.count,
    page,
    pageSize,
  }
}

module.exports = {
  log,
  logRequest,
  listLogs,
}

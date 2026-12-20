const { Op } = require('sequelize')
const { Notification, User, Role } = require('../models')
const { parsePagination } = require('../utils/pagination')
const { emitToUser } = require('../sockets')
const AppError = require('../utils/AppError')

function serializeNotification(row) {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    title: row.title,
    content: row.content,
    targetType: row.targetType,
    targetId: row.targetId,
    readAt: row.readAt,
    isRead: Boolean(row.readAt),
    createdAt: row.createdAt,
  }
}

async function createNotification(payload, options = {}) {
  const row = await Notification.create(
    {
      userId: payload.userId,
      type: payload.type,
      title: payload.title,
      content: payload.content || null,
      targetType: payload.targetType || null,
      targetId: payload.targetId ?? null,
    },
    { transaction: options.transaction },
  )
  if (options.emit !== false) {
    emitToUser(row.userId, 'notification:new', serializeNotification(row))
  }
  return row
}

async function createNotifications(payloads, options = {}) {
  if (!payloads || payloads.length === 0) return []
  const rows = await Notification.bulkCreate(
    payloads.map((payload) => ({
      userId: payload.userId,
      type: payload.type,
      title: payload.title,
      content: payload.content || null,
      targetType: payload.targetType || null,
      targetId: payload.targetId ?? null,
    })),
    { transaction: options.transaction, returning: true },
  )
  if (options.emit !== false) {
    rows.forEach((row) => emitToUser(row.userId, 'notification:new', serializeNotification(row)))
  }
  return rows
}

async function getAdminUserIds(options = {}) {
  const admins = await User.findAll({
    include: [
      {
        model: Role,
        as: 'roles',
        attributes: [],
        where: { code: 'admin', status: 'active' },
        through: { attributes: [] },
        required: true,
      },
    ],
    attributes: ['id'],
    where: { status: 'active' },
    transaction: options.transaction,
  })
  return admins.map((user) => user.id)
}

async function notifyAdmins(payload, options = {}) {
  const userIds = await getAdminUserIds(options)
  if (!userIds.length) return []
  return createNotifications(
    userIds.map((userId) => ({ ...payload, userId })),
    options,
  )
}

async function listNotifications(userId, query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = { userId }
  if (query.type) where.type = query.type
  if (query.isRead === 'true' || query.isRead === true) {
    where.readAt = { [Op.ne]: null }
  } else if (query.isRead === 'false' || query.isRead === false) {
    where.readAt = null
  }
  const [result, unreadCount] = await Promise.all([
    Notification.findAndCountAll({
      where,
      limit,
      offset,
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
    }),
    Notification.count({ where: { userId, readAt: null } }),
  ])
  return {
    list: result.rows.map(serializeNotification),
    total: result.count,
    page,
    pageSize,
    unreadCount,
  }
}

async function getUnreadCount(userId) {
  return Notification.count({ where: { userId, readAt: null } })
}

async function markRead(userId, notificationId) {
  const row = await Notification.findOne({ where: { id: notificationId, userId } })
  if (!row) {
    throw new AppError(40401, '通知不存在', 404)
  }
  if (!row.readAt) await row.update({ readAt: new Date() })
  return row
}

async function markAllRead(userId) {
  const [affected] = await Notification.update(
    { readAt: new Date() },
    { where: { userId, readAt: null } },
  )
  return { affected }
}

module.exports = {
  serializeNotification,
  createNotification,
  createNotifications,
  getAdminUserIds,
  notifyAdmins,
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
}

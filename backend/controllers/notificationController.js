const notificationService = require('../services/notificationService')
const { sendSuccess } = require('../utils/response')

async function listNotifications(req, res) {
  const data = await notificationService.listNotifications(req.user.user.id, req.query)
  sendSuccess(res, data)
}

async function getUnreadCount(req, res) {
  sendSuccess(res, { count: await notificationService.getUnreadCount(req.user.user.id) })
}

async function markRead(req, res) {
  const data = await notificationService.markRead(req.user.user.id, req.params.id)
  sendSuccess(res, notificationService.serializeNotification(data))
}

async function markAllRead(req, res) {
  sendSuccess(res, await notificationService.markAllRead(req.user.user.id))
}

module.exports = {
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
}

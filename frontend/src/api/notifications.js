import request from './request'

export async function listNotifications(params) {
  const { data } = await request.get('/notifications', { params })
  return data
}

export async function getUnreadCount() {
  const { data } = await request.get('/notifications/unread-count')
  return data
}

export async function markNotificationRead(id) {
  const { data } = await request.patch(`/notifications/${id}/read`)
  return data
}

export async function markAllNotificationsRead() {
  const { data } = await request.post('/notifications/read-all')
  return data
}

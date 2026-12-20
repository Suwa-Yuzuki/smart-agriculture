import request from './request'

export async function listUsers(params) {
  const { data } = await request.get('/users', { params })
  return data
}

// 2.0：已认证用户可读取启用普通用户选项（负责人/作业人/采收人）。
export async function listUserOptions(params) {
  const { data } = await request.get('/users/options', { params })
  return data
}

export async function getUser(id) {
  const { data } = await request.get(`/users/${id}`)
  return data
}

export async function createUser(payload) {
  const { data } = await request.post('/users', payload)
  return data
}

export async function updateUser(id, payload) {
  const { data } = await request.put(`/users/${id}`, payload)
  return data
}

export async function updateUserStatus(id, status) {
  const { data } = await request.patch(`/users/${id}/status`, { status })
  return data
}

export async function assignUserRoles(id, roleIds) {
  const { data } = await request.put(`/users/${id}/roles`, { roleIds })
  return data
}

export async function resetUserPassword(id, newPassword) {
  const { data } = await request.post(`/users/${id}/reset-password`, { newPassword })
  return data
}

export async function deleteUser(id) {
  await request.delete(`/users/${id}`)
}

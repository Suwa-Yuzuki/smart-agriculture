import request from './request'

export async function listRoles(params) {
  const { data } = await request.get('/roles', { params })
  return data
}

export async function createRole(payload) {
  const { data } = await request.post('/roles', payload)
  return data
}

export async function updateRole(id, payload) {
  const { data } = await request.put(`/roles/${id}`, payload)
  return data
}

export async function deleteRole(id) {
  await request.delete(`/roles/${id}`)
}

export async function getRolePermissions(id) {
  const { data } = await request.get(`/roles/${id}/permissions`)
  return data
}

export async function setRolePermissions(id, payload) {
  const { data } = await request.put(`/roles/${id}/permissions`, payload)
  return data
}

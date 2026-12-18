import request from './request'

export async function listDevices(params) {
  const { data } = await request.get('/devices', { params })
  return data
}

export async function getDevice(id) {
  const { data } = await request.get(`/devices/${id}`)
  return data
}

export async function createDevice(payload) {
  const { data } = await request.post('/devices', payload)
  return data
}

export async function updateDevice(id, payload) {
  const { data } = await request.put(`/devices/${id}`, payload)
  return data
}

export async function updateDeviceStatus(id, status) {
  const { data } = await request.patch(`/devices/${id}/status`, { status })
  return data
}

export async function deleteDevice(id) {
  await request.delete(`/devices/${id}`)
}

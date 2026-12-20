import request from './request'

export async function listFarms(params) {
  const { data } = await request.get('/farms', { params })
  return data
}

export async function getFarm(id) {
  const { data } = await request.get(`/farms/${id}`)
  return data
}

export async function createFarm(payload) {
  const { data } = await request.post('/farms', payload)
  return data
}

export async function updateFarm(id, payload) {
  const { data } = await request.put(`/farms/${id}`, payload)
  return data
}

export async function submitFarm(id) {
  const { data } = await request.post(`/farms/${id}/submit`)
  return data
}

export async function getFarmAvailableArea(id) {
  const { data } = await request.get(`/farms/${id}/available-area`)
  return data
}

export async function updateFarmStatus(id, status) {
  const { data } = await request.patch(`/farms/${id}/status`, { status })
  return data
}

export async function deleteFarm(id) {
  await request.delete(`/farms/${id}`)
}

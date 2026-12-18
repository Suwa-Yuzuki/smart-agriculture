import request from './request'

export async function listFarmAreas(params) {
  const { data } = await request.get('/farm-areas', { params })
  return data
}

export async function getFarmArea(id) {
  const { data } = await request.get(`/farm-areas/${id}`)
  return data
}

export async function createFarmArea(payload) {
  const { data } = await request.post('/farm-areas', payload)
  return data
}

export async function updateFarmArea(id, payload) {
  const { data } = await request.put(`/farm-areas/${id}`, payload)
  return data
}

export async function deleteFarmArea(id) {
  await request.delete(`/farm-areas/${id}`)
}

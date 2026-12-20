import request from './request'

export async function listFarmRegions(params) {
  const { data } = await request.get('/farm-regions', { params })
  return data
}

export async function getFarmRegion(id) {
  const { data } = await request.get(`/farm-regions/${id}`)
  return data
}

export async function createFarmRegion(farmId, payload) {
  const { data } = await request.post(`/farms/${farmId}/regions`, payload)
  return data
}

export async function updateFarmRegion(id, payload) {
  const { data } = await request.put(`/farm-regions/${id}`, payload)
  return data
}

export async function deleteFarmRegion(id) {
  await request.delete(`/farm-regions/${id}`)
}

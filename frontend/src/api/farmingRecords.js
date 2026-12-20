import request from './request'

export async function listFarmingRecords(params) {
  const { data } = await request.get('/farming-records', { params })
  return data
}

export async function getFarmingRecord(id) {
  const { data } = await request.get(`/farming-records/${id}`)
  return data
}

export async function createFarmingRecord(payload) {
  const { data } = await request.post('/farming-records', payload)
  return data
}

export async function updateFarmingRecord(id, payload) {
  const { data } = await request.put(`/farming-records/${id}`, payload)
  return data
}

export async function deleteFarmingRecord(id) {
  await request.delete(`/farming-records/${id}`)
}

export async function getFarmingTemplateSuggestions(params) {
  const { data } = await request.get('/farming-records/template-suggestions', { params })
  return data
}

import request from './request'

export async function listHarvestRecords(params) {
  const { data } = await request.get('/harvest-records', { params })
  return data
}

export async function getHarvestRecord(id) {
  const { data } = await request.get(`/harvest-records/${id}`)
  return data
}

export async function createHarvestRecord(payload) {
  const { data } = await request.post('/harvest-records', payload)
  return data
}

export async function updateHarvestRecord(id, payload) {
  const { data } = await request.put(`/harvest-records/${id}`, payload)
  return data
}

export async function deleteHarvestRecord(id) {
  await request.delete(`/harvest-records/${id}`)
}

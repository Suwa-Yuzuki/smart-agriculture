import request from './request'

export async function listPlantingBatches(params) {
  const { data } = await request.get('/planting-batches', { params })
  return data
}

export async function getPlantingBatch(id) {
  const { data } = await request.get(`/planting-batches/${id}`)
  return data
}

export async function createPlantingBatch(payload) {
  const { data } = await request.post('/planting-batches', payload)
  return data
}

export async function updatePlantingBatch(id, payload) {
  const { data } = await request.put(`/planting-batches/${id}`, payload)
  return data
}

export async function deletePlantingBatch(id) {
  await request.delete(`/planting-batches/${id}`)
}

export async function getPlantingBatchTrace(id) {
  const { data } = await request.get(`/planting-batches/${id}/trace`)
  return data
}

export async function createBatchPlanRecords(id) {
  const { data } = await request.post(`/planting-batches/${id}/plan-records`)
  return data
}

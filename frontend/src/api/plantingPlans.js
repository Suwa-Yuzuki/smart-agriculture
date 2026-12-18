import request from './request'

export async function listPlantingPlans(params) {
  const { data } = await request.get('/planting-plans', { params })
  return data
}

export async function getPlantingPlan(id) {
  const { data } = await request.get(`/planting-plans/${id}`)
  return data
}

export async function createPlantingPlan(payload) {
  const { data } = await request.post('/planting-plans', payload)
  return data
}

export async function updatePlantingPlan(id, payload) {
  const { data } = await request.put(`/planting-plans/${id}`, payload)
  return data
}

export async function deletePlantingPlan(id) {
  await request.delete(`/planting-plans/${id}`)
}

import request from './request'

export async function listCrops(params) {
  const { data } = await request.get('/crops', { params })
  return data
}

export async function getCrop(id) {
  const { data } = await request.get(`/crops/${id}`)
  return data
}

export async function getCropOperationTemplates(id, params) {
  const { data } = await request.get(`/crops/${id}/operation-templates`, { params })
  return data
}

export async function createCrop(payload) {
  const { data } = await request.post('/crops', payload)
  return data
}

export async function updateCrop(id, payload) {
  const { data } = await request.put(`/crops/${id}`, payload)
  return data
}

export async function deleteCrop(id) {
  await request.delete(`/crops/${id}`)
}

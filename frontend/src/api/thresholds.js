import request from './request'

export async function listThresholds(params) {
  const { data } = await request.get('/thresholds', { params })
  return data
}

export async function createThreshold(payload) {
  const { data } = await request.post('/thresholds', payload)
  return data
}

export async function updateThreshold(id, payload) {
  const { data } = await request.put(`/thresholds/${id}`, payload)
  return data
}

export async function updateThresholdStatus(id, enabled) {
  const { data } = await request.patch(`/thresholds/${id}/status`, { enabled })
  return data
}

export async function deleteThreshold(id) {
  await request.delete(`/thresholds/${id}`)
}

export async function getEffectiveThresholds(params) {
  const { data } = await request.get('/thresholds/effective', { params })
  return data
}

import request from './request'

export async function listClimateLocations(params) {
  const { data } = await request.get('/climate-locations', { params })
  return data
}

export async function getClimateLocation(id) {
  const { data } = await request.get(`/climate-locations/${id}`)
  return data
}

export async function createClimateLocation(payload) {
  const { data } = await request.post('/climate-locations', payload)
  return data
}

export async function updateClimateLocation(id, payload) {
  const { data } = await request.put(`/climate-locations/${id}`, payload)
  return data
}

export async function updateClimateLocationStatus(id, status) {
  const { data } = await request.patch(`/climate-locations/${id}/status`, { status })
  return data
}

export async function deleteClimateLocation(id) {
  await request.delete(`/climate-locations/${id}`)
}

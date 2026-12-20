import request from './request'

export async function listEnvironmentObservations(params) {
  const { data } = await request.get('/environment-observations', { params })
  return data
}

export async function getLatestEnvironmentObservations(params) {
  const { data } = await request.get('/environment-observations/latest', { params })
  return data
}

export async function getEnvironmentObservationTrend(params) {
  const { data } = await request.get('/environment-observations/trend', { params })
  return data
}

export async function getEnvironmentObservation(id) {
  const { data } = await request.get(`/environment-observations/${id}`)
  return data
}

import request from './request'

export async function listEnvironmentData(params) {
  const { data } = await request.get('/environment-data', { params })
  return data
}

export async function getLatestEnvironmentData(params) {
  const { data } = await request.get('/environment-data/latest', { params })
  return data
}

export async function getEnvironmentTrend(params) {
  const { data } = await request.get('/environment-data/trend', { params })
  return data
}

export async function getEnvironmentData(id) {
  const { data } = await request.get(`/environment-data/${id}`)
  return data
}

export async function cleanupEnvironmentData(payload) {
  const { data } = await request.post('/environment-data/cleanup', payload)
  return data
}

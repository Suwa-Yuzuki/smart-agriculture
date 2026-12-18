import request from './request'

export async function listWarnings(params) {
  const { data } = await request.get('/warnings', { params })
  return data
}

export async function getWarning(id) {
  const { data } = await request.get(`/warnings/${id}`)
  return data
}

export async function handleWarning(id, payload) {
  const { data } = await request.post(`/warnings/${id}/handle`, payload)
  return data
}

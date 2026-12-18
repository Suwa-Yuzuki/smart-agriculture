import request from './request'

export async function listOperationLogs(params) {
  const { data } = await request.get('/operation-logs', { params })
  return data
}

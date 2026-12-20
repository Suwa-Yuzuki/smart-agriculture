import request from './request'

export async function listSimulationReports(params) {
  const { data } = await request.get('/simulation-reports', { params })
  return data
}

export async function listUnsubmittedReports(params) {
  const { data } = await request.get('/simulation-reports/unsubmitted', { params })
  return data
}

export async function getSimulationReport(id) {
  const { data } = await request.get(`/simulation-reports/${id}`)
  return data
}

export async function updateSimulationReport(id, payload) {
  const { data } = await request.put(`/simulation-reports/${id}`, payload)
  return data
}

export async function submitSimulationReport(id) {
  const { data } = await request.post(`/simulation-reports/${id}/submit`)
  return data
}

// payload: { decision: 'approve' | 'reject' | 'void', comment, harvestConflicts: [{ batchId, resolution: 'merge' | 'append' }] }
export async function reviewSimulationReport(id, payload) {
  const { data } = await request.post(`/simulation-reports/${id}/review`, payload)
  return data
}

export async function destroySimulationReport(id) {
  await request.delete(`/simulation-reports/${id}`)
}

export async function remindSimulationReport(id) {
  const { data } = await request.post(`/simulation-reports/${id}/remind`)
  return data
}

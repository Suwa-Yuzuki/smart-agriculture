import request from './request'

export async function createSimulationRun(farmId, payload) {
  const { data } = await request.post(`/farms/${farmId}/simulation-runs`, payload)
  return data
}

export async function listSimulationRuns(params) {
  const { data } = await request.get('/simulation-runs', { params })
  return data
}

export async function getSimulationRun(id) {
  const { data } = await request.get(`/simulation-runs/${id}`)
  return data
}

export async function advanceSimulationRun(id, payload) {
  const { data } = await request.post(`/simulation-runs/${id}/advance`, payload)
  return data
}

export async function pauseSimulationRun(id) {
  const { data } = await request.post(`/simulation-runs/${id}/pause`)
  return data
}

export async function resumeSimulationRun(id) {
  const { data } = await request.post(`/simulation-runs/${id}/resume`)
  return data
}

export async function resetSimulationRun(id) {
  const { data } = await request.post(`/simulation-runs/${id}/reset`)
  return data
}

export async function updateSimulationRunDuration(id, payload) {
  const { data } = await request.patch(`/simulation-runs/${id}/duration`, payload)
  return data
}

export async function switchSimulationRunMode(id, payload) {
  const { data } = await request.patch(`/simulation-runs/${id}/mode`, payload)
  return data
}

export async function finishSimulationRun(id) {
  const { data } = await request.post(`/simulation-runs/${id}/finish`)
  return data
}

export async function replaySimulationRun(id) {
  const { data } = await request.post(`/simulation-runs/${id}/replay`)
  return data
}

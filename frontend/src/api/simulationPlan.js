import request from './request'

export async function getSimulationReadiness(farmId) {
  const { data } = await request.get(`/farms/${farmId}/simulation-readiness`)
  return data
}

export async function submitSimulationApproval(farmId) {
  const { data } = await request.post(`/farms/${farmId}/simulation-approval`)
  return data
}

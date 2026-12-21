import request from './request'

export async function listFarmConfigVersions(params) {
  const { data } = await request.get('/farm-config-versions', { params })
  return data
}

export async function createFarmConfigVersion(payload) {
  const { data } = await request.post('/farm-config-versions', payload)
  return data
}

export async function deleteFarmConfigVersion(id) {
  const { data } = await request.delete(`/farm-config-versions/${id}`)
  return data
}

export async function getFarmConfigVersion(id) {
  const { data } = await request.get(`/farm-config-versions/${id}`)
  return data
}

// 批量保存逐区域阈值：[{ regionId, metrics: [{ conditionKey, lowerValue, upperValue, unit, rawValue, source, alertEnabled }] }]
export async function saveFarmConfigMetrics(id, payload) {
  const { data } = await request.put(`/farm-config-versions/${id}/metrics`, payload)
  return data
}

export async function resetFarmConfigMetrics(id, payload = {}) {
  const { data } = await request.post(`/farm-config-versions/${id}/metrics/reset`, payload)
  return data
}

export async function addFarmConfigDetector(id, payload) {
  const { data } = await request.post(`/farm-config-versions/${id}/detectors`, payload)
  return data
}

export async function updateFarmConfigDetector(id, detectorId, payload) {
  const { data } = await request.put(`/farm-config-versions/${id}/detectors/${detectorId}`, payload)
  return data
}

export async function deleteFarmConfigDetector(id, detectorId) {
  await request.delete(`/farm-config-versions/${id}/detectors/${detectorId}`)
}

export async function submitFarmConfigVersion(id) {
  const { data } = await request.post(`/farm-config-versions/${id}/submit`)
  return data
}

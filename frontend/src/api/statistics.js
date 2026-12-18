import request from './request'

export async function getEnvironmentStatistics(params) {
  const { data } = await request.get('/statistics/environment-trend', { params })
  return data
}

export async function getWarningStatistics(params) {
  const { data } = await request.get('/statistics/warnings', { params })
  return data
}

export async function getPlantingAreaStatistics(params) {
  const { data } = await request.get('/statistics/planting-area', { params })
  return data
}

export async function getYieldStatistics(params) {
  const { data } = await request.get('/statistics/yield', { params })
  return data
}

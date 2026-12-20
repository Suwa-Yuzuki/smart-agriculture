import request from './request'

export async function getStatisticsOverview(params) {
  const { data } = await request.get('/statistics/overview', { params })
  return data
}

export async function getStatisticsTrend(params) {
  const { data } = await request.get('/statistics/trend', { params })
  return data
}

export async function getStatisticsBreakdown(params) {
  const { data } = await request.get('/statistics/breakdown', { params })
  return data
}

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

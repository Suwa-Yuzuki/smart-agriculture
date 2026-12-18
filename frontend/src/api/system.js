import request from './request'

export async function getPublicConfig() {
  const { data } = await request.get('/system/public-config')
  return data
}

export async function getSystemConfigs() {
  const { data } = await request.get('/system-configs')
  return data
}

export async function updateSystemConfigs(payload) {
  const { data } = await request.put('/system-configs', payload)
  return data
}

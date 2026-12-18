import request from './request'

export async function getPublicConfig() {
  const { data } = await request.get('/system/public-config')
  return data
}

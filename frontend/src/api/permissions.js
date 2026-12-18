import request from './request'

export async function getPermissionTree() {
  const { data } = await request.get('/permissions/tree')
  return data
}

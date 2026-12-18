import request from './request'

export async function getUserOverview() {
  const { data } = await request.get('/dashboard/user-overview')
  return data
}

export async function getAdminOverview() {
  const { data } = await request.get('/dashboard/admin-overview')
  return data
}

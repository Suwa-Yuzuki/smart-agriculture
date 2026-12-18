import request from './request'

export async function register(payload) {
  const { data } = await request.post('/auth/register', payload)
  return data
}

export async function login(payload) {
  const { data } = await request.post('/auth/login', payload)
  return data
}

export async function getMe() {
  const { data } = await request.get('/auth/me')
  return data
}

export async function logout() {
  await request.post('/auth/logout')
}

export async function updateProfile(payload) {
  const { data } = await request.put('/users/me', payload)
  return data
}

export async function changePassword(payload) {
  await request.put('/users/me/password', payload)
}

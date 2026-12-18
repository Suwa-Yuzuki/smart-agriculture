export const TOKEN_KEY = 'smart_agri_token'
export const PORTAL_KEY = 'smart_agri_portal'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || ''
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export function getStoredPortal() {
  return localStorage.getItem(PORTAL_KEY) === 'admin' ? 'admin' : 'user'
}

export function setStoredPortal(portal) {
  localStorage.setItem(PORTAL_KEY, portal === 'admin' ? 'admin' : 'user')
}

export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY)
}

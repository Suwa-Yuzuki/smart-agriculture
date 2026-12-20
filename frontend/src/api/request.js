import axios from 'axios'
import { clearStoredAuth, getStoredPortal, getToken } from '@/utils/auth'

const service = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

const CLIENT_TIME_ZONE = (() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
})()

const SKIP_401_REDIRECT = ['/auth/login', '/auth/register', '/auth/me']

service.interceptors.request.use((config) => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  if (CLIENT_TIME_ZONE) {
    config.headers['X-Client-Timezone'] = CLIENT_TIME_ZONE
  }
  return config
})

service.interceptors.response.use(
  (response) => {
    const payload = response.data
    if (payload && typeof payload.code !== 'undefined' && payload.code !== 0) {
      const error = new Error(payload.message || '请求失败')
      error.code = payload.code
      error.status = response.status
      error.data = payload.data
      return Promise.reject(error)
    }
    return payload
  },
  (error) => {
    const status = error.response?.status
    const payload = error.response?.data
    const requestUrl = error.config?.url || ''
    const currentPath = window.location.pathname
    const storedPortal = getStoredPortal()

    if (
      status === 401 &&
      !SKIP_401_REDIRECT.some((url) => requestUrl === url || requestUrl.startsWith(`${url}?`))
    ) {
      clearStoredAuth()
      const loginPath =
        currentPath.startsWith('/admin') || storedPortal === 'admin' ? '/admin/login' : '/login'
      if (!currentPath.endsWith('/login')) {
        window.location.replace(loginPath)
      }
    }

    if (status === 403 && payload?.code === 40310) {
      const target = currentPath.startsWith('/admin') ? '/admin/profile' : '/user/profile'
      if (currentPath !== target) {
        window.location.replace(target)
      }
    }

    const requestError = new Error(payload?.message || error.message || '网络请求失败')
    requestError.code = payload?.code
    requestError.status = status
    requestError.data = payload?.data
    return Promise.reject(requestError)
  },
)

export default service

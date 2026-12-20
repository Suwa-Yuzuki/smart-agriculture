import { defineStore } from 'pinia'
import * as authApi from '@/api/auth'
import { clearStoredAuth, getStoredPortal, getToken, setStoredPortal, setToken } from '@/utils/auth'
import { disconnectSocket } from '@/utils/socket'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: getToken(),
    portal: getStoredPortal(),
    user: null,
    permissions: [],
    menus: [],
    hasAdminPortal: false,
    hasUserPortal: false,
    initialized: false,
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.token && state.user),
    mustChangePassword: (state) => Boolean(state.user?.mustChangePassword),
    displayName: (state) => state.user?.realName || state.user?.username || '',
    homePath: (state) => (state.portal === 'admin' ? '/admin/home' : '/user/home'),
    loginPath: (state) => (state.portal === 'admin' ? '/admin/login' : '/login'),
  },
  actions: {
    applySession(data) {
      this.user = data.user
      this.permissions = data.permissions || []
      this.menus = data.menus || []
      this.hasAdminPortal = Boolean(data.hasAdminPortal)
      this.hasUserPortal = Boolean(data.hasUserPortal)
      this.initialized = true
    },
    async login({ username, password, portal }) {
      const data = await authApi.login({ username, password, portal })
      setToken(data.token)
      setStoredPortal(portal)
      this.token = data.token
      this.portal = portal
      this.applySession(data)
      return data
    },
    async fetchMe() {
      if (!this.token) return null
      const data = await authApi.getMe()
      this.applySession(data)
      return data
    },
    clearSession() {
      disconnectSocket()
      this.token = ''
      this.user = null
      this.permissions = []
      this.menus = []
      this.hasAdminPortal = false
      this.hasUserPortal = false
      this.initialized = false
      clearStoredAuth()
    },
    async logout() {
      try {
        if (this.token) await authApi.logout()
      } catch {
        // 网络异常或令牌失效时也应完成本地退出。
      }
      this.clearSession()
    },
    can(permission) {
      return !permission || this.permissions.includes(permission)
    },
    canAny(permissions) {
      if (!Array.isArray(permissions) || permissions.length === 0) return false
      return permissions.some((permission) => this.permissions.includes(permission))
    },
    hasPortal(portal) {
      return portal === 'admin' ? this.hasAdminPortal : this.hasUserPortal
    },
  },
})

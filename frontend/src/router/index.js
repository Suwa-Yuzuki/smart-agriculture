import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { loadPlatformName, platformName } from '@/utils/platform'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      redirect: '/login',
    },
    {
      path: '/login',
      name: 'Login',
      component: () => import('@/views/auth/LoginView.vue'),
      meta: { public: true, guestOnly: true, portal: 'user' },
    },
    {
      path: '/admin/login',
      name: 'AdminLogin',
      component: () => import('@/views/auth/LoginView.vue'),
      meta: { public: true, guestOnly: true, portal: 'admin' },
    },
    {
      path: '/register',
      name: 'Register',
      component: () => import('@/views/auth/RegisterView.vue'),
      meta: { public: true, guestOnly: true },
    },
    {
      path: '/user',
      component: () => import('@/layout/UserLayout.vue'),
      redirect: '/user/dashboard',
      meta: { requiresAuth: true, portal: 'user' },
      children: [
        {
          path: 'dashboard',
          name: 'UserDashboard',
          component: () => import('@/views/user/Dashboard.vue'),
          meta: {
            title: '首页概览',
            permission: 'user:dashboard',
          },
        },
        {
          path: 'farms',
          name: 'UserFarms',
          component: () => import('@/views/user/farm/FarmIndex.vue'),
          meta: {
            title: '农场管理',
            permission: 'user:farms',
          },
        },
        {
          path: 'crops',
          name: 'UserCrops',
          component: () => import('@/views/user/crop/CropIndex.vue'),
          meta: {
            title: '农作物管理',
            permission: 'user:crops',
          },
        },
        {
          path: 'planting',
          name: 'UserPlanting',
          component: () => import('@/views/user/planting/PlantingIndex.vue'),
          meta: {
            title: '种植管理',
            permission: 'user:planting',
          },
        },
        {
          path: 'farming',
          name: 'UserFarming',
          component: () => import('@/views/user/farming/FarmingIndex.vue'),
          meta: {
            title: '农事、采收与批次追溯',
            permission: 'user:farming',
          },
        },
        {
          path: 'devices',
          name: 'UserDevices',
          component: () => import('@/views/user/device/DeviceIndex.vue'),
          meta: {
            title: '设备管理',
            permission: 'user:devices',
          },
        },
        {
          path: 'environment',
          name: 'UserEnvironment',
          component: () => import('@/views/user/environment/EnvironmentIndex.vue'),
          meta: {
            title: '环境监测',
            permission: 'user:env',
          },
        },
        {
          path: 'warnings',
          name: 'UserWarnings',
          component: () => import('@/views/user/warning/WarningIndex.vue'),
          meta: {
            title: '预警管理',
            permission: 'user:warnings',
          },
        },
        {
          path: 'statistics',
          name: 'UserStatistics',
          component: () => import('@/views/user/statistics/StatisticsIndex.vue'),
          meta: {
            title: '数据统计',
            permission: 'user:stats',
          },
        },
        {
          path: 'profile',
          name: 'UserProfile',
          component: () => import('@/views/user/profile/ProfileIndex.vue'),
          meta: {
            title: '个人中心',
            permission: 'user:profile',
            allowWhenPasswordChange: true,
          },
        },
      ],
    },
    {
      path: '/admin',
      component: () => import('@/layout/AdminLayout.vue'),
      redirect: '/admin/dashboard',
      meta: { requiresAuth: true, portal: 'admin' },
      children: [
        {
          path: 'dashboard',
          name: 'AdminDashboard',
          component: () => import('@/views/admin/Dashboard.vue'),
          meta: {
            title: '系统首页',
            permission: 'admin:dashboard',
          },
        },
        {
          path: 'farms',
          name: 'AdminFarms',
          component: () => import('@/views/admin/farm/FarmIndex.vue'),
          meta: {
            title: '农场与区域管理',
            permission: 'admin:farms',
          },
        },
        {
          path: 'crops',
          name: 'AdminCrops',
          component: () => import('@/views/admin/crop/CropIndex.vue'),
          meta: {
            title: '农作物档案管理',
            permission: 'admin:crops',
          },
        },
        {
          path: 'batches',
          name: 'AdminBatches',
          component: () => import('@/views/admin/planting/BatchIndex.vue'),
          meta: {
            title: '种植批次管理',
            permission: 'admin:batches',
          },
        },
        {
          path: 'farming',
          name: 'AdminFarming',
          component: () => import('@/views/admin/farming/FarmingIndex.vue'),
          meta: {
            title: '农事与采收管理',
            permission: 'admin:farming',
          },
        },
        {
          path: 'devices',
          name: 'AdminDevices',
          component: () => import('@/views/admin/device/DeviceIndex.vue'),
          meta: {
            title: '模拟设备管理',
            permission: 'admin:devices',
          },
        },
        {
          path: 'environment',
          name: 'AdminEnvironment',
          component: () => import('@/views/admin/environment/EnvironmentIndex.vue'),
          meta: {
            title: '环境监测数据管理',
            permission: 'admin:env',
          },
        },
        {
          path: 'thresholds',
          name: 'AdminThresholds',
          component: () => import('@/views/admin/threshold/ThresholdIndex.vue'),
          meta: {
            title: '环境阈值配置',
            permission: 'admin:thresholds',
          },
        },
        {
          path: 'warnings',
          name: 'AdminWarnings',
          component: () => import('@/views/admin/warning/WarningIndex.vue'),
          meta: {
            title: '智能预警管理',
            permission: 'admin:warnings',
          },
        },
        {
          path: 'statistics',
          name: 'AdminStatistics',
          component: () => import('@/views/admin/statistics/StatisticsIndex.vue'),
          meta: {
            title: '农业数据统计分析',
            permission: 'admin:stats',
          },
        },
        {
          path: 'users',
          name: 'AdminUsers',
          component: () => import('@/views/admin/system/UserIndex.vue'),
          meta: {
            title: '用户管理',
            permission: 'admin:users',
          },
        },
        {
          path: 'roles',
          name: 'AdminRoles',
          component: () => import('@/views/admin/system/RoleIndex.vue'),
          meta: {
            title: '角色权限管理',
            permission: 'admin:roles',
          },
        },
        {
          path: 'system-config',
          name: 'AdminSystemConfig',
          component: () => import('@/views/admin/system/ConfigIndex.vue'),
          meta: {
            title: '系统基础配置',
            permission: 'admin:config',
          },
        },
        {
          path: 'operation-logs',
          name: 'AdminOperationLogs',
          component: () => import('@/views/admin/system/LogIndex.vue'),
          meta: {
            title: '操作日志',
            permission: 'admin:logs',
          },
        },
        {
          path: 'profile',
          name: 'AdminProfile',
          component: () => import('@/views/user/profile/ProfileIndex.vue'),
          meta: {
            title: '个人中心',
            allowWhenPasswordChange: true,
          },
        },
      ],
    },
    {
      path: '/403',
      name: 'Forbidden',
      component: () => import('@/views/common/ForbiddenView.vue'),
      meta: { public: true, title: '无权限访问' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'NotFound',
      component: () => import('@/views/common/NotFoundView.vue'),
      meta: { public: true, title: '页面不存在' },
    },
  ],
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()

  if (authStore.token && !authStore.initialized) {
    try {
      await authStore.fetchMe()
    } catch {
      authStore.clearSession()
    }
  }

  if (to.meta.guestOnly) {
    if (!authStore.isAuthenticated) return true
    const target = authStore.mustChangePassword
      ? `/${authStore.portal}/profile`
      : authStore.homePath
    return { path: target }
  }

  if (to.meta.public) return true

  if (to.meta.requiresAuth) {
    if (!authStore.isAuthenticated) {
      const loginPath = to.meta.portal === 'admin' ? '/admin/login' : '/login'
      return { path: loginPath, query: { redirect: to.fullPath } }
    }

    if (authStore.mustChangePassword) {
      if (to.meta.allowWhenPasswordChange && to.meta.portal === authStore.portal) {
        return true
      }
      return { path: authStore.portal === 'admin' ? '/admin/profile' : '/user/profile' }
    }

    const portal = to.meta.portal
    if (portal && !authStore.hasPortal(portal)) return { name: 'Forbidden' }
    if (to.meta.permission && !authStore.can(to.meta.permission)) {
      return { name: 'Forbidden' }
    }
  }

  return true
})

let platformLoadStarted = false

function applyDocumentTitle(to) {
  document.title = to.meta.title ? `${to.meta.title} - ${platformName.value}` : platformName.value
}

router.afterEach((to) => {
  applyDocumentTitle(to)
  if (!platformLoadStarted) {
    platformLoadStarted = true
    loadPlatformName().then(() => applyDocumentTitle(router.currentRoute.value))
  }
})

export default router

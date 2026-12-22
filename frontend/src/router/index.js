import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { loadPlatformName, platformName } from '@/utils/platform'

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.path !== from.path) return { top: 0 }
    return false
  },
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
      redirect: '/user/home',
      meta: { requiresAuth: true, portal: 'user' },
      children: [
        {
          path: 'home',
          name: 'UserHome',
          component: () => import('@/views/user/Home.vue'),
          meta: {
            title: '首页',
            permission: 'user:dashboard',
            permissionAny: ['dashboard:view'],
          },
        },
        {
          path: 'farms',
          name: 'UserFarms',
          component: () => import('@/views/shared/FarmListPage.vue'),
          meta: {
            title: '农场环境模拟与生长周期',
            permission: 'user:farms',
            permissionAny: ['farm:view'],
          },
        },
        {
          path: 'farms/apply',
          name: 'UserFarmApply',
          component: () => import('@/views/user/FarmApply.vue'),
          meta: {
            title: '农场申请',
            permission: 'user:farms',
            permissionAny: ['farm:create'],
            activeMenu: '/user/farms',
          },
        },
        {
          path: 'farms/:id',
          name: 'UserFarmDetail',
          component: () => import('@/views/shared/FarmDetailPage.vue'),
          meta: {
            title: '农场环境模拟与生长周期',
            permission: 'user:farms',
            permissionAny: ['farm:view'],
            activeMenu: '/user/farms',
          },
        },
        {
          path: 'simulation-config',
          name: 'UserSimulationConfig',
          component: () => import('@/views/shared/SimulationConfigPage.vue'),
          meta: {
            title: '种植模拟与环境配置',
            permission: 'user:sim-config',
            permissionAny: ['farm-config:submit', 'farm-config:view'],
          },
        },
        {
          path: 'batches',
          name: 'UserBatches',
          component: () => import('@/views/shared/BatchesPage.vue'),
          meta: {
            title: '种植批次管理',
            permission: 'user:batches',
            permissionAny: ['batch:view'],
          },
        },
        {
          path: 'farming-harvest',
          name: 'UserFarmingHarvest',
          component: () => import('@/views/shared/FarmingHarvestPage.vue'),
          meta: {
            title: '农事与采收管理',
            permission: 'user:farming',
            permissionAny: ['farming:view', 'harvest:view'],
          },
        },
        {
          path: 'environment-observations',
          name: 'UserEnvironmentObservations',
          component: () => import('@/views/shared/EnvironmentObservationsPage.vue'),
          meta: {
            title: '环境监测数据管理',
            permission: 'user:environment',
            permissionAny: ['simulation:view'],
          },
        },
        {
          path: 'warnings',
          name: 'UserWarnings',
          component: () => import('@/views/shared/WarningsPage.vue'),
          meta: {
            title: '智能预警管理',
            permission: 'user:warnings',
            permissionAny: ['warning:view'],
          },
        },
        {
          path: 'reports',
          name: 'UserReports',
          component: () => import('@/views/shared/ReportsPage.vue'),
          meta: {
            title: '模拟报告',
            permission: 'user:reports',
            permissionAny: ['report:view'],
          },
        },
        {
          path: 'statistics',
          name: 'UserStatistics',
          component: () => import('@/views/shared/StatisticsPage.vue'),
          meta: {
            title: '农业数据统计分析',
            permission: 'user:statistics',
            permissionAny: ['statistics:view'],
          },
        },
        {
          path: 'notifications',
          name: 'UserNotifications',
          component: () => import('@/views/shared/NotificationsPage.vue'),
          meta: {
            title: '通知消息',
            permission: 'user:notifications',
            permissionAny: ['notification:view'],
          },
        },
        {
          path: 'reference',
          name: 'UserReference',
          component: () => import('@/views/user/Reference.vue'),
          meta: {
            title: '作物档案与气候场景',
            permission: 'user:crops',
            permissionAny: ['crop:view', 'climate:view'],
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
      redirect: '/admin/home',
      meta: { requiresAuth: true, portal: 'admin' },
      children: [
        {
          path: 'home',
          name: 'AdminHome',
          component: () => import('@/views/admin/Home.vue'),
          meta: {
            title: '系统首页',
            permission: 'admin:dashboard',
            permissionAny: ['dashboard:view'],
          },
        },
        {
          path: 'approvals',
          name: 'AdminApprovals',
          component: () => import('@/views/shared/ApprovalsPage.vue'),
          meta: {
            title: '审批中心',
            permission: 'admin:approvals',
            permissionAny: ['approval:view'],
          },
        },
        {
          path: 'farms',
          name: 'AdminFarms',
          component: () => import('@/views/shared/FarmListPage.vue'),
          meta: {
            title: '农场管理',
            permission: 'admin:farms',
            permissionAny: ['farm:view'],
          },
        },
        {
          path: 'farms/:id',
          name: 'AdminFarmDetail',
          component: () => import('@/views/shared/FarmDetailPage.vue'),
          meta: {
            title: '农场管理',
            permission: 'admin:farms',
            permissionAny: ['farm:view'],
            activeMenu: '/admin/farms',
          },
        },
        {
          path: 'batches',
          name: 'AdminBatches',
          component: () => import('@/views/shared/BatchesPage.vue'),
          meta: {
            title: '种植批次管理',
            permission: 'admin:batches',
            permissionAny: ['batch:view'],
          },
        },
        {
          path: 'farming-harvest',
          name: 'AdminFarmingHarvest',
          component: () => import('@/views/shared/FarmingHarvestPage.vue'),
          meta: {
            title: '农事与采收管理',
            permission: 'admin:farming',
            permissionAny: ['farming:view', 'harvest:view'],
          },
        },
        {
          path: 'simulation-config',
          name: 'AdminSimulationConfig',
          component: () => import('@/views/shared/SimulationConfigPage.vue'),
          meta: {
            title: '种植模拟与环境配置',
            permission: 'admin:sim-config',
            permissionAny: ['farm-config:submit', 'farm-config:view'],
          },
        },
        {
          path: 'environment-observations',
          name: 'AdminEnvironmentObservations',
          component: () => import('@/views/shared/EnvironmentObservationsPage.vue'),
          meta: {
            title: '环境监测数据管理',
            permission: 'admin:environment',
            permissionAny: ['simulation:view'],
          },
        },
        {
          path: 'warnings',
          name: 'AdminWarnings',
          component: () => import('@/views/shared/WarningsPage.vue'),
          meta: {
            title: '智能预警管理',
            permission: 'admin:warnings',
            permissionAny: ['warning:view'],
          },
        },
        {
          path: 'reports',
          name: 'AdminReports',
          component: () => import('@/views/shared/ReportsPage.vue'),
          meta: {
            title: '模拟报告审核',
            permission: 'admin:reports',
            permissionAny: ['report:review', 'report:view'],
          },
        },
        {
          path: 'statistics',
          name: 'AdminStatistics',
          component: () => import('@/views/shared/StatisticsPage.vue'),
          meta: {
            title: '农业数据统计分析',
            permission: 'admin:statistics',
            permissionAny: ['statistics:view'],
          },
        },
        {
          path: 'crops',
          name: 'AdminCrops',
          component: () => import('@/views/shared/CropsPage.vue'),
          meta: {
            title: '作物档案管理',
            permission: 'admin:crops',
            permissionAny: ['crop:manage', 'crop:view'],
          },
        },
        {
          path: 'climates',
          name: 'AdminClimates',
          component: () => import('@/views/shared/ClimatesPage.vue'),
          meta: {
            title: '气候场景管理',
            permission: 'admin:climates',
            permissionAny: ['climate:manage', 'climate:view'],
          },
        },
        {
          path: 'users',
          name: 'AdminUsers',
          component: () => import('@/views/admin/system/UserIndex.vue'),
          meta: {
            title: '用户管理',
            permission: 'admin:users',
            permissionAny: ['user:view'],
          },
        },
        {
          path: 'roles',
          name: 'AdminRoles',
          component: () => import('@/views/admin/system/RoleIndex.vue'),
          meta: {
            title: '角色权限管理',
            permission: 'admin:roles',
            permissionAny: ['role:view', 'permission:view'],
          },
        },
        {
          path: 'system-configs',
          name: 'AdminSystemConfigs',
          component: () => import('@/views/admin/system/ConfigIndex.vue'),
          meta: {
            title: '系统配置',
            permission: 'admin:config',
            permissionAny: ['config:view', 'config:update'],
          },
        },
        {
          path: 'operation-logs',
          name: 'AdminOperationLogs',
          component: () => import('@/views/admin/system/LogIndex.vue'),
          meta: {
            title: '操作日志',
            permission: 'admin:logs',
            permissionAny: ['log:view'],
          },
        },
        {
          path: 'notifications',
          name: 'AdminNotifications',
          component: () => import('@/views/shared/NotificationsPage.vue'),
          meta: {
            title: '通知消息',
            permission: 'admin:notifications',
            permissionAny: ['notification:view'],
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

    const required = to.meta.permission
    const alternatives = Array.isArray(to.meta.permissionAny) ? to.meta.permissionAny : []
    if (required && !authStore.can(required) && !authStore.canAny(alternatives)) {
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

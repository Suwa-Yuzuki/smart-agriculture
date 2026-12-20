<template>
  <el-container class="portal-shell">
    <el-aside width="232px" class="portal-side">
      <div class="brand" @click="goHome">
        <div class="brand-logo">
          <el-icon :size="22"><Sunny /></el-icon>
        </div>
        <div class="brand-text">
          <strong>智慧农业</strong>
          <span>信息管理平台 · {{ portalLabel }}</span>
        </div>
      </div>

      <div v-if="authStore.mustChangePassword" class="side-tip">
        请先修改初始密码，修改完成后重新登录即可使用完整功能。
      </div>
      <el-menu v-else :default-active="activeMenu" router class="side-menu">
        <el-menu-item v-for="item in visibleMenus" :key="item.path" :index="item.path">
          <el-icon>
            <component :is="iconComponents[item.icon] || MenuIcon" />
          </el-icon>
          <span>{{ item.title }}</span>
        </el-menu-item>
      </el-menu>
    </el-aside>

    <el-container class="portal-body">
      <el-header class="portal-header">
        <div class="page-heading">{{ route.meta.title || portalLabel }}</div>
        <div class="header-right">
          <el-badge :value="unreadCount" :max="99" :hidden="unreadCount === 0">
            <el-button class="notify-button" circle text @click="goNotifications">
              <el-icon :size="18"><Bell /></el-icon>
            </el-button>
          </el-badge>
          <el-dropdown trigger="click" @command="handleCommand">
            <span class="user-trigger">
              <span class="user-avatar">{{ avatarText }}</span>
              <span class="user-meta">
                <strong>{{ authStore.displayName }}</strong>
                <small>{{ roleText }}</small>
              </span>
              <el-icon><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-if="canShowProfile" command="profile">个人中心</el-dropdown-item>
                <el-dropdown-item command="notifications" :divided="canShowProfile">
                  通知消息
                </el-dropdown-item>
                <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </el-header>

      <el-main class="portal-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import {
  ArrowDown,
  Bell,
  Calendar,
  ChatDotRound,
  Document,
  Finished,
  Grape,
  House,
  Lock,
  Location,
  MapLocation,
  Monitor,
  Menu as MenuIcon,
  Notebook,
  Odometer,
  Setting,
  Sunny,
  Tickets,
  Tools,
  TrendCharts,
  User,
  UserFilled,
} from '@element-plus/icons-vue'
import { getUnreadCount } from '@/api/notifications'
import { useAuthStore } from '@/stores/auth'
import { getSocket } from '@/utils/socket'

const props = defineProps({
  portal: {
    type: String,
    required: true,
  },
  portalLabel: {
    type: String,
    required: true,
  },
  menuItems: {
    type: Array,
    default: () => [],
  },
})

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const iconComponents = {
  Bell,
  Calendar,
  ChatDotRound,
  Document,
  Finished,
  House,
  Lock,
  Location,
  MapLocation,
  Grape,
  Monitor,
  Notebook,
  Odometer,
  Setting,
  Tickets,
  Tools,
  TrendCharts,
  User,
  UserFilled,
}

const activeMenu = computed(() => route.meta.activeMenu || route.path)

const visibleMenus = computed(() => {
  if (authStore.mustChangePassword) return []
  return props.menuItems.filter((item) => authStore.can(item.permission))
})

const unreadCount = ref(0)

let socket = null

async function loadUnreadCount() {
  try {
    const data = await getUnreadCount()
    unreadCount.value = Number(data?.count ?? data?.unreadCount ?? data ?? 0) || 0
  } catch {
    // 通知计数获取失败不影响页面使用。
  }
}

function scheduleUnreadReload() {
  loadUnreadCount()
}

function goNotifications() {
  router.push(`/${props.portal}/notifications`)
}

const canShowProfile = computed(
  () =>
    authStore.mustChangePassword ||
    authStore.can('profile:update') ||
    authStore.can('profile:password'),
)

const roleText = computed(() => {
  const roles = authStore.user?.roles || []
  if (roles.length === 0) return '未分配角色'
  return roles.map((role) => role.name).join('、')
})

const avatarText = computed(() => {
  const name = authStore.displayName || '农'
  return name.slice(0, 1).toUpperCase()
})

function goHome() {
  router.push(authStore.homePath)
}

async function handleCommand(command) {
  if (command === 'profile') {
    router.push(`/${props.portal}/profile`)
    return
  }
  if (command === 'notifications') {
    goNotifications()
    return
  }
  if (command === 'logout') {
    try {
      await ElMessageBox.confirm('确定要退出当前账号吗？', '退出登录', {
        type: 'warning',
        confirmButtonText: '退出登录',
        cancelButtonText: '取消',
      })
    } catch {
      return
    }
    await authStore.logout()
    await router.replace(props.portal === 'admin' ? '/admin/login' : '/login')
  }
}

onMounted(() => {
  loadUnreadCount()
  socket = getSocket()
  if (socket) {
    socket.on('notification:new', scheduleUnreadReload)
    socket.on('approval:update', scheduleUnreadReload)
    socket.on('report:submitted', scheduleUnreadReload)
    socket.on('report:reviewed', scheduleUnreadReload)
    socket.on('warning:reminded', scheduleUnreadReload)
    socket.on('connect', scheduleUnreadReload)
  }
})

onBeforeUnmount(() => {
  if (socket) {
    socket.off('notification:new', scheduleUnreadReload)
    socket.off('approval:update', scheduleUnreadReload)
    socket.off('report:submitted', scheduleUnreadReload)
    socket.off('report:reviewed', scheduleUnreadReload)
    socket.off('warning:reminded', scheduleUnreadReload)
    socket.off('connect', scheduleUnreadReload)
  }
})
</script>

<style scoped>
.portal-shell {
  min-height: 100vh;
  background: #f4f7f4;
}

.portal-side {
  display: flex;
  flex-direction: column;
  padding-bottom: 16px;
  background: linear-gradient(180deg, #123a29 0%, #1c523a 100%);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 22px 18px 18px;
  cursor: pointer;
}

.brand-logo {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  border-radius: 12px;
  color: #215f41;
  background: #e4f4e8;
}

.brand-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.brand-text strong {
  color: #f0faf2;
  font-size: 16px;
  letter-spacing: 1px;
}

.brand-text span {
  margin-top: 3px;
  overflow: hidden;
  color: rgba(236, 247, 238, 0.55);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side-tip {
  margin: 8px 16px 0;
  padding: 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.1);
  color: #d9f0df;
  font-size: 12px;
  line-height: 1.7;
}

.side-menu {
  flex: 1;
  border-right: none;
  background: transparent;
}

.side-menu :deep(.el-menu-item) {
  height: 44px;
  margin: 4px 12px;
  border-radius: 10px;
  color: rgba(235, 247, 238, 0.78);
  line-height: 44px;
}

.side-menu :deep(.el-menu-item:hover) {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.08);
}

.side-menu :deep(.el-menu-item.is-active) {
  color: #1c5d3e;
  background: #edf7f0;
  font-weight: 600;
}

.portal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  padding: 0 28px;
  border-bottom: 1px solid #e7eee9;
  background: #ffffff;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 18px;
}

.notify-button {
  color: #4c6a58;
}

.page-heading {
  color: #1c392b;
  font-size: 18px;
  font-weight: 600;
}

.user-trigger {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  outline: none;
}

.user-avatar {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: #1c5d3e;
  background: #e3f2e7;
  font-weight: 600;
}

.user-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  line-height: 1.2;
}

.user-meta strong {
  max-width: 160px;
  overflow: hidden;
  color: #234232;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-meta small {
  max-width: 180px;
  margin-top: 3px;
  overflow: hidden;
  color: #8a9a90;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.portal-main {
  padding: 24px 28px;
}

@media (max-width: 860px) {
  .portal-side {
    width: 190px !important;
  }

  .portal-header {
    padding: 0 16px;
  }

  .portal-main {
    padding: 16px;
  }

  .user-meta {
    display: none;
  }
}
</style>

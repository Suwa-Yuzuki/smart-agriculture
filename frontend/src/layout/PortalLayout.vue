<template>
  <el-container @keydown.esc="closeMobileMenu" :class="{ compact }" class="portal-shell">
    <button v-if="!compact" class="scrim" aria-label="关闭导航" @click="compact = true"></button>
    <el-aside width="224px" class="portal-side">
      <button class="brand" :title="platformName" @click="goHome">
        <img src="/favicon.svg" alt="" width="37" height="37" /><span
          >{{ platformName === DEFAULT_PLATFORM_NAME ? '智慧农业' : platformName
          }}<small>{{ portalLabel }}工作台</small></span
        >
      </button>
      <div v-if="authStore.mustChangePassword" class="side-tip">
        请先修改初始密码，修改完成后重新登录即可使用完整功能。
      </div>
      <el-menu
        v-else
        :default-active="activeMenu"
        router
        class="side-menu"
        @select="closeMobileMenu"
      >
        <template v-for="group in groups" :key="group.name">
          <div class="group-name">{{ group.name }}</div>
          <el-menu-item
            v-for="item in group.items"
            :key="item.path"
            :index="item.path"
            :title="item.title"
          >
            <el-icon><component :is="iconComponents[item.icon] || MenuIcon" /></el-icon>
            <span>{{ item.label }}</span>
            <small v-if="item.icon === 'ChatDotRound' && unreadCount">{{ unreadCount }}</small>
          </el-menu-item>
        </template>
      </el-menu>
    </el-aside>

    <el-container class="portal-body">
      <el-header class="portal-header">
        <el-button
          class="toggle"
          text
          circle
          aria-label="切换导航栏"
          :aria-expanded="!compact"
          @click="compact = !compact"
          ><el-icon :size="19"><Expand v-if="compact" /><Fold v-else /></el-icon
        ></el-button>
        <div class="page-heading">
          <span
            >{{ currentGroup || portalLabel }}<el-icon><ArrowRight /></el-icon></span
          >{{ route.meta.title || portalLabel }}
        </div>
        <div class="header-right">
          <el-select
            v-if="visibleMenus.length"
            v-model="destination"
            class="jump"
            filterable
            aria-label="搜索功能"
            placeholder="搜索功能"
            @change="jump"
          >
            <template #prefix
              ><el-icon><Search /></el-icon
            ></template>
            <el-option
              v-for="item in visibleMenus"
              :key="item.path"
              :value="item.path"
              :label="item.title + (item.label === item.title ? '' : ' / ' + item.label)"
              :aria-label="item.title"
              >{{ item.title }}</el-option
            >
          </el-select>
          <el-badge :value="unreadCount" :max="99" :hidden="unreadCount === 0">
            <el-button
              aria-label="通知消息"
              class="notify-button"
              circle
              text
              @click="goNotifications"
            >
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
                <el-dropdown-item v-if="canShowProfile" command="profile"
                  >个人中心</el-dropdown-item
                >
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
  ArrowRight,
  Expand,
  Fold,
  Search,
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
import { platformName, DEFAULT_PLATFORM_NAME } from '@/utils/platform'
import { getSocket } from '@/utils/socket'

const mobile = window.matchMedia('(max-width: 860px)')
const compact = ref(mobile.matches)
function resize() {
  compact.value = mobile.matches
}
function closeMobileMenu() {
  if (mobile.matches) compact.value = true
}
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
  Sunny,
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
  return props.menuItems
    .filter((item) => authStore.can(item.permission))
    .map((item) => ({ ...item, label: shortNames[item.title] || item.title }))
})

const shortNames = {
  农场环境模拟与生长周期: '农场与生长周期',
  种植模拟与环境配置: '模拟与环境配置',
  种植批次管理: '种植批次',
  农事与采收管理: '农事与采收',
  环境监测数据管理: '环境监测',
  农业数据统计分析: '统计分析',
  智能预警管理: '智能预警',
  作物档案与气候场景: '作物与气候',
  首页: '农场概览',
  系统首页: '系统概览',
}
const sections = [
  ['工作台', ['home', 'approvals', 'notifications']],
  ['生产管理', ['farms', 'simulation-config', 'batches', 'farming-harvest']],
  ['监测与分析', ['environment-observations', 'warnings', 'reports', 'statistics']],
  ['基础资料', ['reference', 'crops', 'climates', 'profile']],
  ['系统管理', ['users', 'roles', 'system-configs', 'operation-logs']],
]
const groups = computed(() => {
  const menu = new Map(visibleMenus.value.map((item) => [item.path.split('/').pop(), item]))
  const result = sections
    .map(([name, keys]) => ({
      name,
      items: keys
        .map((key) => {
          const item = menu.get(key)
          menu.delete(key)
          return item
        })
        .filter(Boolean),
    }))
    .filter((group) => group.items.length)
  if (menu.size) result.push({ name: '其他', items: Array.from(menu.values()) })
  return result
})
const currentGroup = computed(
  () => groups.value.find((g) => g.items.some((m) => m.path === activeMenu.value))?.name,
)
const destination = ref('')
function jump(path) {
  router.push(path)
  destination.value = ''
  closeMobileMenu()
}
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
  closeMobileMenu()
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
  mobile.addEventListener('change', resize)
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
  mobile.removeEventListener('change', resize)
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
  min-height: 100dvh;
  background: #f4f6f8;
}
.portal-side {
  position: sticky;
  top: 0;
  height: 100dvh;
  background: white;
  border-right: 1px solid #e5e9ec;
  scrollbar-width: thin;
  scrollbar-color: #dce4e5 transparent;
  padding: 0 14px 24px;
}
.compact .portal-side,
.scrim {
  display: none;
}
.brand {
  display: flex;
  align-items: center;
  text-align: left;
  gap: 12px;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.05em;
  color: #122f2a;
  background: white;
  border: 0;
  padding: 22px 10px;
  cursor: pointer;
  width: 100%;
}
.brand span {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.brand small {
  display: block;
  color: #71807e;
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.1em;
  margin-top: 2px;
}
.side-tip {
  color: #734d1e;
  font-size: 14px;
  background: #fff3da;
  padding: 14px;
}
.side-menu {
  border: 0;
}
.group-name {
  font-size: 12px;
  letter-spacing: 0.06em;
  color: #808c99;
  padding: 18px 14px 8px;
}
.group-name:first-child {
  padding-top: 6px;
}
.side-menu :deep(.el-menu-item) {
  height: 41px;
  line-height: 41px;
  margin: 2px 0;
  border-radius: 9px;
  color: #465464;
  padding: 0 14px !important;
  gap: 12px;
}
.side-menu :deep(.el-icon) {
  font-size: 18px;
  width: 18px;
  margin: 0;
}
.side-menu :deep(.el-menu-item:hover) {
  background: #f0f6f6;
}
.side-menu :deep(.el-menu-item.is-active) {
  color: white;
  background: #007860;
  font-weight: 600;
}
.side-menu small {
  margin-left: auto;
  font-size: 12px;
  color: #aa4d19;
  background: #ffeed8;
  padding: 0 6px;
  line-height: 19px;
  border-radius: 6px;
}
.portal-header,
.header-right,
.page-heading,
.page-heading span,
.user-trigger {
  display: flex;
  align-items: center;
}
.portal-header {
  background: white;
  height: 68px;
  border-bottom: 1px solid #e5e9ec;
  padding: 0 28px 0 20px;
  position: sticky;
  top: 0;
  z-index: 20;
}
.page-heading {
  margin: 0 auto 0 12px;
  font-size: 15px;
  font-weight: 600;
  color: #172c33;
}
.page-heading span {
  font-size: 14px;
  font-weight: 400;
  color: #697685;
}
.page-heading .el-icon {
  margin: 0 12px;
  font-size: 12px;
}
.header-right {
  gap: 24px;
}
.jump {
  width: 190px;
}
.jump :deep(.el-select__wrapper) {
  background: #f5f7f8;
  box-shadow: none;
  border-radius: 9px;
  min-height: 36px;
}
.user-trigger {
  gap: 10px;
  cursor: pointer;
  border-left: 1px solid #e6e9ee;
  padding-left: 22px;
}
.user-avatar {
  display: grid;
  place-items: center;
  background: #d9f3e9;
  color: #03604e;
  border-radius: 50%;
  width: 36px;
  height: 36px;
  font-weight: 600;
}
.user-meta {
  display: grid;
  gap: 3px;
  font-size: 13px;
}
.user-meta > * {
  max-width: 145px;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.user-meta small {
  color: #6f7987;
  font-size: 12px;
}
.portal-main {
  overflow: visible;
  padding: 24px clamp(18px, 2.1vw, 36px) 42px;
  min-width: 0;
}
@media (max-width: 1000px) {
  .jump {
    display: none;
  }
}
@media (max-width: 860px) {
  .portal-side {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 102;
  }
  .scrim {
    display: block;
    position: fixed;
    inset: 0;
    border: 0;
    background: #11283466;
    z-index: 101;
  }
  .portal-header {
    padding: 0 14px;
    height: 58px;
  }
  .portal-main {
    padding: 14px;
  }
}
@media (max-width: 620px) {
  .user-meta,
  .page-heading span {
    display: none;
  }
  .page-heading {
    font-size: 14px;
    margin-left: 4px;
  }
  .header-right {
    gap: 14px;
  }
  .user-trigger {
    padding-left: 10px;
    gap: 4px;
  }
}
</style>

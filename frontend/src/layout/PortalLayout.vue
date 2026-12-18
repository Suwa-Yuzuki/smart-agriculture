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
      <el-menu v-else :default-active="route.path" router class="side-menu">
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
              <el-dropdown-item command="logout" :divided="canShowProfile"
                >退出登录</el-dropdown-item
              >
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </el-header>

      <el-main class="portal-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import {
  ArrowDown,
  Bell,
  Calendar,
  Document,
  Grape,
  House,
  Lock,
  MapLocation,
  Monitor,
  Menu as MenuIcon,
  Notebook,
  Odometer,
  Setting,
  Sunny,
  TrendCharts,
  User,
  UserFilled,
} from '@element-plus/icons-vue'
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
  Document,
  House,
  Lock,
  MapLocation,
  Grape,
  Monitor,
  Notebook,
  Odometer,
  Setting,
  TrendCharts,
  User,
  UserFilled,
}

const visibleMenus = computed(() => {
  if (authStore.mustChangePassword) return []
  return props.menuItems.filter((item) => authStore.can(item.permission))
})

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
  getSocket()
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

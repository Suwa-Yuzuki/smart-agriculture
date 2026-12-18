<template>
  <div class="dashboard-page">
    <section class="welcome-banner">
      <div>
        <p class="eyebrow">管理端 · 系统首页</p>
        <h2>{{ greeting }}，{{ authStore.displayName }}</h2>
        <p class="banner-text">
          欢迎进入系统管理控制台。用户与角色权限、农场与区域、作物档案、种植批次、农事与采收、模拟设备、环境监测、阈值预警、统计分析与系统管理已全部接入。
        </p>
      </div>
      <div class="banner-badge">系统管理员</div>
    </section>

    <DashboardOverview mode="admin" />

    <el-row :gutter="18" class="entry-row">
      <el-col v-if="authStore.can('admin:farms')" :xs="24" :md="12">
        <el-card shadow="never" class="entry-card">
          <div class="entry-content">
            <div class="entry-icon farms-icon">
              <el-icon :size="24"><MapLocation /></el-icon>
            </div>
            <div>
              <h3>农场与区域管理</h3>
              <p>维护农场档案，并按农场管理区域/地块信息。</p>
              <el-button type="primary" link @click="router.push('/admin/farms')">
                进入农场与区域管理
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col v-if="authStore.can('admin:crops')" :xs="24" :md="12">
        <el-card shadow="never" class="entry-card">
          <div class="entry-content">
            <div class="entry-icon crops-icon">
              <el-icon :size="24"><Grape /></el-icon>
            </div>
            <div>
              <h3>农作物档案管理</h3>
              <p>维护作物分类、品种与适种条件、种植要求。</p>
              <el-button type="primary" link @click="router.push('/admin/crops')">
                进入农作物档案管理
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col v-if="authStore.can('admin:batches')" :xs="24" :md="12">
        <el-card shadow="never" class="entry-card">
          <div class="entry-content">
            <div class="entry-icon batches-icon">
              <el-icon :size="24"><Calendar /></el-icon>
            </div>
            <div>
              <h3>种植批次管理</h3>
              <p>维护种植批次、跟踪批次状态并查看全过程追溯。</p>
              <el-button type="primary" link @click="router.push('/admin/batches')">
                进入种植批次管理
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col v-if="authStore.can('admin:farming')" :xs="24" :md="12">
        <el-card shadow="never" class="entry-card">
          <div class="entry-content">
            <div class="entry-icon farming-icon">
              <el-icon :size="24"><Notebook /></el-icon>
            </div>
            <div>
              <h3>农事与采收管理</h3>
              <p>维护农事作业与采收记录，数据同步进入批次追溯。</p>
              <el-button type="primary" link @click="router.push('/admin/farming')">
                进入农事与采收管理
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col v-if="authStore.can('admin:users')" :xs="24" :md="12">
        <el-card shadow="never" class="entry-card">
          <div class="entry-content">
            <div class="entry-icon users-icon">
              <el-icon :size="24"><UserFilled /></el-icon>
            </div>
            <div>
              <h3>用户管理</h3>
              <p>查询用户、分配角色、启停账号以及重置密码。</p>
              <el-button type="primary" link @click="router.push('/admin/users')">
                进入用户管理
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </div>
          </div>
        </el-card>
      </el-col>
      <el-col v-if="authStore.can('admin:roles')" :xs="24" :md="12">
        <el-card shadow="never" class="entry-card">
          <div class="entry-content">
            <div class="entry-icon roles-icon">
              <el-icon :size="24"><Lock /></el-icon>
            </div>
            <div>
              <h3>角色权限管理</h3>
              <p>维护角色信息，并按权限树调整角色权限。</p>
              <el-button type="primary" link @click="router.push('/admin/roles')">
                进入角色权限管理
                <el-icon><ArrowRight /></el-icon>
              </el-button>
            </div>
          </div>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never" class="info-card">
      <template #header>
        <div class="card-title">当前账号</div>
      </template>
      <div class="account-grid">
        <div>
          <span>用户名</span><strong>{{ user.username }}</strong>
        </div>
        <div>
          <span>姓名 / 昵称</span><strong>{{ user.realName || '-' }}</strong>
        </div>
        <div>
          <span>角色</span><strong>{{ roleText }}</strong>
        </div>
        <div>
          <span>权限数量</span><strong>{{ authStore.permissions.length }} 项</strong>
        </div>
        <div>
          <span>最近登录</span><strong>{{ formatDateTime(user.lastLoginAt) }}</strong>
        </div>
        <div><span>账号状态</span><strong>正常</strong></div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowRight,
  Calendar,
  Grape,
  Lock,
  MapLocation,
  Notebook,
  UserFilled,
} from '@element-plus/icons-vue'
import DashboardOverview from '@/components/DashboardOverview.vue'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'

const router = useRouter()
const authStore = useAuthStore()
const user = computed(() => authStore.user || {})

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '上午好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const roleText = computed(() => {
  const roles = user.value.roles || []
  return roles.length > 0 ? roles.map((role) => role.name).join('、') : '-'
})
</script>

<style scoped>
.dashboard-page {
  display: grid;
  gap: 18px;
}

.welcome-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  padding: 28px 30px;
  border-radius: 18px;
  color: #eff9f1;
  background:
    radial-gradient(circle at 90% 15%, rgba(170, 222, 185, 0.26), transparent 26%),
    linear-gradient(120deg, #123c2b, #2c7954);
}

.eyebrow {
  margin: 0 0 10px;
  color: rgba(235, 248, 239, 0.65);
  font-size: 12px;
  letter-spacing: 1px;
}

.welcome-banner h2 {
  margin: 0 0 10px;
  font-size: 24px;
}

.banner-text {
  max-width: 650px;
  margin: 0;
  color: rgba(236, 247, 238, 0.76);
  font-size: 13px;
  line-height: 1.8;
}

.banner-badge {
  flex: 0 0 auto;
  padding: 7px 14px;
  border: 1px solid rgba(235, 248, 239, 0.3);
  border-radius: 999px;
  font-size: 12px;
}

.entry-row {
  margin: 0;
}

.entry-row :deep(.el-col) {
  margin-bottom: 18px;
}

.entry-card {
  height: 100%;
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.entry-content {
  display: flex;
  align-items: flex-start;
  gap: 18px;
}

.entry-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 54px;
  height: 54px;
  border-radius: 15px;
}

.users-icon {
  color: #2f7d4f;
  background: #e7f4eb;
}

.farms-icon {
  color: #2f7d4f;
  background: #e7f4eb;
}

.crops-icon {
  color: #66752a;
  background: #f1f5df;
}

.batches-icon {
  color: #3e6a7c;
  background: #e8f2f6;
}

.farming-icon {
  color: #7a5a2d;
  background: #f7efe1;
}

.roles-icon {
  color: #7a5a24;
  background: #f8f0dd;
}

.entry-content h3 {
  margin: 2px 0 8px;
  color: #223f31;
  font-size: 17px;
}

.entry-content p {
  margin: 0 0 10px;
  color: #7c8e84;
  font-size: 13px;
  line-height: 1.7;
}

.entry-content :deep(.el-button) {
  padding-left: 0;
}

.info-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.card-title {
  color: #204434;
  font-size: 15px;
  font-weight: 600;
}

.account-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.account-grid > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.account-grid span {
  color: #8b9b92;
  font-size: 12px;
}

.account-grid strong {
  color: #2a4938;
  font-size: 14px;
}

@media (max-width: 860px) {
  .account-grid {
    grid-template-columns: 1fr 1fr;
  }
}
</style>

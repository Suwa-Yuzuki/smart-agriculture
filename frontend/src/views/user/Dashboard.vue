<template>
  <div class="dashboard-page">
    <section class="welcome-banner">
      <div>
        <p class="eyebrow">用户端 · 首页概览</p>
        <h2>{{ greeting }}，{{ authStore.displayName }}</h2>
        <p class="banner-text">
          欢迎使用智慧农业信息管理平台。农场与区域、作物档案、种植计划与批次、农事与采收、模拟设备、环境监测、预警处理与数据统计已全部接入。
        </p>
      </div>
      <div class="banner-badge">用户端</div>
    </section>

    <DashboardOverview mode="user" />

    <el-row :gutter="18" class="info-row">
      <el-col :xs="24" :md="12">
        <el-card shadow="never" class="info-card">
          <template #header>
            <div class="card-title">账号信息</div>
          </template>
          <div class="info-list">
            <div>
              <span>用户名</span><strong>{{ user.username }}</strong>
            </div>
            <div>
              <span>姓名 / 昵称</span><strong>{{ user.realName || '-' }}</strong>
            </div>
            <div>
              <span>最近登录</span><strong>{{ formatDateTime(user.lastLoginAt) }}</strong>
            </div>
            <div><span>账号状态</span><strong>正常</strong></div>
          </div>
        </el-card>
      </el-col>
      <el-col :xs="24" :md="12">
        <el-card shadow="never" class="info-card">
          <template #header>
            <div class="card-title">账号权限</div>
          </template>
          <p class="permission-count">
            当前账号拥有 <strong>{{ authStore.permissions.length }}</strong> 项权限
          </p>
          <div class="role-tags">
            <el-tag v-for="role in user.roles || []" :key="role.id" effect="plain">
              {{ role.name }}
            </el-tag>
          </div>
          <p class="permission-hint">
            功能菜单和操作按钮会根据角色权限自动显示，权限调整后将在下次请求时生效。
          </p>
        </el-card>
      </el-col>
    </el-row>

    <el-card shadow="never" class="notice-card">
      <template #header>
        <div class="card-title">接下来可以做什么</div>
      </template>
      <div class="guide-list">
        <div class="guide-item">
          <strong>完善个人资料</strong>
          <span>在“个人中心”维护姓名、手机号和邮箱，并定期修改登录密码。</span>
          <el-button type="primary" link @click="router.push('/user/profile')"
            >前往个人中心</el-button
          >
        </div>
        <el-divider v-if="authStore.can('user:farms')" />
        <div v-if="authStore.can('user:farms')" class="guide-item">
          <strong>查看农场与区域</strong>
          <span>按农场展开查看区域/地块、面积与启停状态。</span>
          <el-button type="primary" link @click="router.push('/user/farms')">
            前往农场管理
          </el-button>
        </div>
        <el-divider v-if="authStore.can('user:crops')" />
        <div v-if="authStore.can('user:crops')" class="guide-item">
          <strong>查看作物档案</strong>
          <span>按分类查看作物、适种条件与种植要求。</span>
          <el-button type="primary" link @click="router.push('/user/crops')">
            前往农作物管理
          </el-button>
        </div>
        <el-divider v-if="authStore.can('user:planting')" />
        <div v-if="authStore.can('user:planting')" class="guide-item">
          <strong>维护种植计划与批次</strong>
          <span>安排种植计划，登记种植批次，并按批次查看农事与采收追溯。</span>
          <el-button type="primary" link @click="router.push('/user/planting')">
            前往种植管理
          </el-button>
        </div>
        <el-divider v-if="authStore.can('user:farming')" />
        <div v-if="authStore.can('user:farming')" class="guide-item">
          <strong>记录农事与采收</strong>
          <span>登记农事作业和采收数据，并联动批次全过程追溯。</span>
          <el-button type="primary" link @click="router.push('/user/farming')">
            前往农事与采收
          </el-button>
        </div>
        <el-divider />
        <div class="guide-item">
          <strong>更多业务模块</strong>
          <span
            >模拟设备、环境监测、阈值预警、统计分析与操作日志均已接入，可通过左侧菜单进入对应页面。</span
          >
        </div>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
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
  overflow: hidden;
  border-radius: 18px;
  color: #eff9f1;
  background:
    radial-gradient(circle at 90% 15%, rgba(170, 222, 185, 0.28), transparent 26%),
    linear-gradient(120deg, #174632, #2c7954);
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

.info-row {
  margin: 0;
}

.info-row :deep(.el-col) {
  margin-bottom: 18px;
}

.info-card,
.notice-card {
  height: 100%;
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.card-title {
  color: #204434;
  font-size: 15px;
  font-weight: 600;
}

.info-list {
  display: grid;
  gap: 15px;
}

.info-list > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: 12px;
  border-bottom: 1px dashed #e9efeb;
}

.info-list > div:last-child {
  padding-bottom: 0;
  border-bottom: none;
}

.info-list span {
  color: #809188;
  font-size: 13px;
}

.info-list strong {
  color: #264636;
  font-size: 13px;
  font-weight: 600;
}

.permission-count {
  margin: 0 0 16px;
  color: #4c6256;
  font-size: 14px;
}

.permission-count strong {
  color: #2f7d4f;
  font-size: 24px;
}

.role-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.permission-hint {
  margin: 18px 0 0;
  color: #8b9b92;
  font-size: 12px;
  line-height: 1.8;
}

.guide-list {
  display: grid;
  gap: 16px;
}

.guide-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
}

.guide-item strong {
  color: #264636;
  font-size: 13px;
}

.guide-item span {
  flex: 1;
  min-width: 240px;
  color: #7b8d83;
  font-size: 13px;
  line-height: 1.7;
}

.guide-list :deep(.el-divider) {
  margin: 0;
}
</style>

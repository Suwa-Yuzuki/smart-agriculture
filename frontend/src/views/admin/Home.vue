<template>
  <div class="dashboard-page">
    <section class="welcome-banner">
      <div>
        <p class="eyebrow">管理端 · 系统首页</p>
        <h2>{{ greeting }}，{{ authStore.displayName }}</h2>
        <p class="banner-text">
          全平台用户、农场、审批待办、预警与报告概况；查看“已完成模拟但未提交报告”清单并发送提醒，掌握报告通过率与产量概览。
        </p>
        <div class="banner-actions">
          <el-button
            v-if="authStore.canAny(['admin:approvals', 'approval:view'])"
            size="small"
            @click="router.push('/admin/approvals')"
          >
            审批中心
          </el-button>
          <el-button
            v-if="authStore.canAny(['admin:warnings', 'warning:view'])"
            size="small"
            @click="router.push('/admin/warnings')"
          >
            智能预警管理
          </el-button>
          <el-button
            v-if="authStore.canAny(['admin:reports', 'report:review'])"
            size="small"
            plain
            @click="router.push('/admin/reports')"
          >
            模拟报告审核
          </el-button>
        </div>
      </div>
      <div class="banner-side">
        <span class="banner-badge">系统管理员</span>
        <el-button size="small" :loading="loading" @click="loadOverview">刷新</el-button>
      </div>
    </section>

    <el-alert
      v-if="loadError"
      type="error"
      :closable="false"
      show-icon
      title="首页数据加载失败"
      :description="loadError"
    >
      <template #default>
        <el-button size="small" @click="loadOverview">重试</el-button>
      </template>
    </el-alert>

    <div v-loading="loading" class="home-body">
      <template v-if="overview">
        <div class="stat-grid">
          <button
            v-for="card in cards"
            :key="card.label"
            type="button"
            class="stat-card"
            :class="{ alert: card.alert }"
            :disabled="!card.to"
            @click="card.to && router.push(card.to)"
          >
            <span>{{ card.label }}</span>
            <strong>{{ card.value }}</strong>
            <small v-if="card.hint">{{ card.hint }}</small>
          </button>
        </div>

        <div class="content-grid">
          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>审批待办概况</strong>
                  <small>点击前往审批中心对应类型</small>
                </div>
                <el-button link type="primary" @click="router.push('/admin/approvals')">
                  进入审批中心
                </el-button>
              </div>
            </template>
            <div class="approval-grid">
              <button
                v-for="item in approvalChips"
                :key="item.type"
                type="button"
                class="approval-chip"
                :class="{ active: item.count > 0 }"
                @click="router.push({ path: '/admin/approvals', query: { type: item.type, status: 'pending' } })"
              >
                <el-tag :type="item.tagType" size="small" effect="plain">{{ item.label }}</el-tag>
                <strong>{{ item.count }}</strong>
                <small>待处理</small>
              </button>
            </div>
          </el-card>

          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>报告通过率与产量概览</strong>
                  <small>统计只取已通过报告与采收数据</small>
                </div>
                <el-button
                  v-if="authStore.canAny(['admin:statistics', 'statistics:view'])"
                  link
                  type="primary"
                  @click="router.push('/admin/statistics')"
                >
                  统计分析
                </el-button>
              </div>
            </template>
            <div class="overview-metrics">
              <div>
                <span>报告通过率</span>
                <strong>{{ formatPercent(overview.reportPassRate) }}</strong>
              </div>
              <div>
                <span>总产量（kg）</span>
                <strong>{{ formatNumber(overview.totalYield) }}</strong>
              </div>
              <div>
                <span>待处理预警</span>
                <strong :class="{ danger: Number(overview.pendingWarningCount || 0) > 0 }">
                  {{ overview.pendingWarningCount ?? 0 }}
                </strong>
              </div>
              <div>
                <span>已处理预警</span>
                <strong>{{ overview.handledWarningCount ?? 0 }}</strong>
              </div>
            </div>
          </el-card>
        </div>

        <div class="content-grid">
          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>已完成模拟但未提交报告</strong>
                  <small>可向负责人发送未提交提醒</small>
                </div>
                <el-button link type="primary" @click="router.push('/admin/reports')">报告审核</el-button>
              </div>
            </template>
            <el-table
              v-if="unsubmittedReports.length > 0"
              :data="unsubmittedReports"
              size="small"
              stripe
              empty-text="暂无未提交报告"
            >
              <el-table-column label="报告" min-width="160">
                <template #default="{ row }">
                  <div class="cell-stack">
                    <strong>{{ row.reportNo || `报告#${row.id}` }}</strong>
                    <small>{{ row.farmName || '-' }}</small>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="负责人" min-width="100">
                <template #default="{ row }">{{ row.ownerName || row.submittedByName || '-' }}</template>
              </el-table-column>
              <el-table-column label="最近提醒" width="140">
                <template #default="{ row }">{{ formatDateTimeShort(row.lastRemindedAt) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="155" fixed="right">
                <template #default="{ row }">
                  <el-button link type="primary" @click="router.push({ path: '/admin/reports', query: { reportId: row.id } })">
                    详情
                  </el-button>
                  <el-button v-if="canRemind" link type="warning" @click="remind(row)">发送提醒</el-button>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-else description="暂无已完成但未提交的报告" :image-size="72" />
          </el-card>

          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>近期预警</strong>
                  <small>待处理 {{ overview.pendingWarningCount ?? 0 }} 条，已处理 {{ overview.handledWarningCount ?? 0 }} 条</small>
                </div>
                <el-button link type="primary" @click="router.push('/admin/warnings')">预警管理</el-button>
              </div>
            </template>
            <div v-if="recentWarnings.length > 0" class="simple-list">
              <div v-for="warning in recentWarnings.slice(0, 6)" :key="warning.id" class="simple-item">
                <div class="simple-main">
                  <div class="simple-title">
                    <el-tag :type="warningStatusTag(warning.status)" size="small">
                      {{ warningStatusLabel(warning.status) }}
                    </el-tag>
                    <span>
                      {{
                        warning.warningType === 'natural_hazard'
                          ? hazardLabel(warning.hazardType)
                          : envMetricLabel(warning.metric || warning.metricKey)
                      }}
                    </span>
                  </div>
                  <small>
                    {{ warning.farmName || '-' }} / {{ warning.regionDisplayName || warning.regionName || '-' }}
                    · {{ warning.warningDate || '-' }}
                  </small>
                </div>
                <el-button
                  link
                  type="primary"
                  @click="router.push({ path: '/admin/warnings', query: { id: warning.id } })"
                >
                  详情
                </el-button>
              </div>
            </div>
            <el-empty v-else description="暂无预警记录" :image-size="70" />
          </el-card>
        </div>

        <div class="quick-grid">
          <el-button
            v-for="entry in quickEntries"
            :key="entry.path"
            class="quick-entry"
            @click="router.push(entry.path)"
          >
            <el-icon><component :is="entry.icon" /></el-icon>
            <span>
              <strong>{{ entry.title }}</strong>
              <small>{{ entry.desc }}</small>
            </span>
          </el-button>
        </div>
      </template>
      <el-empty
        v-else-if="!loading && !loadError"
        description="暂无系统首页数据"
        :image-size="86"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Bell,
  Document,
  Finished,
  MapLocation,
  Setting,
  TrendCharts,
  UserFilled,
} from '@element-plus/icons-vue'
import * as dashboardApi from '@/api/dashboard'
import * as simulationReportsApi from '@/api/simulationReports'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { formatNumber, listOf } from '@/utils/list'
import {
  envMetricLabel,
  hazardLabel,
  warningStatusLabel,
  warningStatusTag,
} from '@/utils/v2'
import { getSocket } from '@/utils/socket'

const router = useRouter()
const authStore = useAuthStore()

const loading = ref(false)
const loadError = ref('')
const overview = ref(null)

let socket = null
let reloadTimer = null

const greeting = computed(() => {
  const hour = new Date().getHours()
  if (hour < 6) return '夜深了'
  if (hour < 12) return '上午好'
  if (hour < 18) return '下午好'
  return '晚上好'
})

const canRemind = computed(
  () =>
    authStore.can('report:remind') ||
    authStore.canAny(['admin:reports', 'report:review', 'admin:dashboard']),
)

const recentWarnings = computed(() => listOf(overview.value?.recentWarnings))
const unsubmittedReports = computed(() => listOf(overview.value?.unsubmittedReports))

function formatPercent(value) {
  if (value === null || value === undefined || value === '') return '-'
  const num = Number(value)
  if (!Number.isFinite(num)) return '-'
  // 统计接口返回 0-1 的比率，展示时换算为百分比。
  const percent = num * 100
  return `${Number.isInteger(percent) ? percent : Number(percent.toFixed(2))}%`
}

const cards = computed(() => {
  const data = overview.value || {}
  const pendingFarm =
    data.pendingFarmApprovalCount ??
    data.pendingFarmApplicationCount ??
    data.approvals?.pendingFarmApplicationCount ??
    0
  const pendingSimulation =
    data.pendingSimulationApprovalCount ??
    data.approvals?.pendingRequestByType?.simulation_approval ??
    data.approvals?.pendingSimulationApprovalCount ??
    data.pendingSimulationCount ??
    0
  const pendingReport = data.pendingReportReviewCount ?? 0
  const totalYield =
    data.totalYield ?? data.yieldOverview?.totalYield ?? data.statistics?.base?.totalYield
  return [
    {
      label: '用户数',
      value: data.userCount ?? 0,
      to: authStore.canAny(['admin:users', 'user:view']) ? '/admin/users' : undefined,
    },
    {
      label: '农场数',
      value: data.farmCount ?? 0,
      to: authStore.canAny(['admin:farms', 'farm:view']) ? '/admin/farms' : undefined,
    },
    {
      label: '待审批农场申请',
      value: pendingFarm,
      alert: Number(pendingFarm || 0) > 0,
      to: '/admin/approvals?type=farm_application&status=pending',
    },
    {
      label: '待审批模拟审批',
      value: pendingSimulation,
      alert: Number(pendingSimulation || 0) > 0,
      to: '/admin/approvals?type=simulation_approval&status=pending',
    },
    {
      label: '待审核报告',
      value: pendingReport,
      alert: Number(pendingReport || 0) > 0,
      to: '/admin/approvals?type=report_review&status=pending',
    },
    {
      label: '待处理预警',
      value: data.pendingWarningCount ?? 0,
      alert: Number(data.pendingWarningCount || 0) > 0,
      to: '/admin/warnings',
    },
    {
      label: '已处理预警',
      value: data.handledWarningCount ?? 0,
      to: '/admin/warnings',
    },
    {
      label: '报告通过率',
      value: formatPercent(data.reportPassRate),
      to: '/admin/statistics',
    },
    {
      label: '总产量（kg）',
      value: formatNumber(totalYield ?? 0),
      to: '/admin/statistics',
    },
  ]
})

const approvalChips = computed(() => {
  const counts =
    overview.value?.approvalCounts || overview.value?.approvals?.pendingRequestByType || {}
  const pickCount = (...keys) => {
    for (const key of keys) {
      if (counts[key] !== undefined && counts[key] !== null) return Number(counts[key]) || 0
    }
    return 0
  }
  return [
    {
      type: 'farm_application',
      label: '农场申请',
      tagType: 'success',
      count: pickCount('farm_application', 'farmApplication', 'pendingFarmApprovalCount') ||
        overview.value?.pendingFarmApplicationCount ||
        overview.value?.pendingFarmApprovalCount ||
        0,
    },
    {
      type: 'simulation_approval',
      label: '模拟审批',
      tagType: 'warning',
      count: pickCount('simulation_approval', 'simulationApproval', 'pendingSimulationApprovalCount') ||
        overview.value?.pendingSimulationApprovalCount ||
        overview.value?.approvals?.pendingRequestByType?.simulation_approval ||
        overview.value?.approvals?.pendingSimulationApprovalCount ||
        0,
    },
    {
      type: 'report_review',
      label: '报告审核',
      tagType: 'info',
      count: pickCount('report_review', 'reportReview', 'pendingReportReviewCount') ||
        overview.value?.pendingReportReviewCount ||
        0,
    },
  ]
})

const quickEntries = computed(() => {
  const entries = [
    {
      path: '/admin/approvals',
      title: '审批中心',
      desc: '农场申请、模拟审批与报告审核',
      icon: Finished,
      permissions: ['admin:approvals', 'approval:view'],
    },
    {
      path: '/admin/farms',
      title: '农场管理',
      desc: '全部农场、唯一配置与启停',
      icon: MapLocation,
      permissions: ['admin:farms', 'farm:view'],
    },
    {
      path: '/admin/simulation-config',
      title: '种植模拟与环境配置',
      desc: '阈值、侦测器与外部环境',
      icon: Setting,
      permissions: ['admin:sim-config', 'farm-config:submit', 'farm-config:view'],
    },
    {
      path: '/admin/warnings',
      title: '智能预警管理',
      desc: '查询、催办与处理记录',
      icon: Bell,
      permissions: ['admin:warnings', 'warning:view'],
    },
    {
      path: '/admin/reports',
      title: '模拟报告审核',
      desc: '通过、驳回、作废与草稿销毁',
      icon: Document,
      permissions: ['admin:reports', 'report:review', 'report:view'],
    },
    {
      path: '/admin/statistics',
      title: '农业数据统计分析',
      desc: '全平台统计与用户筛选',
      icon: TrendCharts,
      permissions: ['admin:statistics', 'statistics:view'],
    },
    {
      path: '/admin/users',
      title: '用户管理',
      desc: '账号、角色与密码重置',
      icon: UserFilled,
      permissions: ['admin:users', 'user:view'],
    },
  ]
  return entries.filter((entry) => authStore.canAny(entry.permissions))
})

async function loadOverview() {
  loading.value = true
  loadError.value = ''
  try {
    overview.value = await dashboardApi.getAdminOverview()
  } catch (error) {
    loadError.value = error.message || '加载系统首页失败'
    if (!overview.value) ElMessage.error(loadError.value)
  } finally {
    loading.value = false
  }
}

async function remind(row) {
  try {
    await ElMessageBox.confirm(
      `确定向负责人发送报告“${row.reportNo || '报告#' + row.id}”的未提交提醒吗？`,
      '发送未提交提醒',
      { type: 'warning', confirmButtonText: '发送提醒', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await simulationReportsApi.remindSimulationReport(row.id)
    ElMessage.success('提醒已发送')
    await loadOverview()
  } catch (error) {
    ElMessage.error(error.message || '发送提醒失败')
  }
}

function scheduleReload() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    loadOverview()
  }, 500)
}

onMounted(async () => {
  await loadOverview()
  socket = getSocket()
  if (socket) {
    socket.on('approval:update', scheduleReload)
    socket.on('report:submitted', scheduleReload)
    socket.on('report:reviewed', scheduleReload)
    socket.on('warning:new', scheduleReload)
    socket.on('warning:update', scheduleReload)
    socket.on('warning:handled', scheduleReload)
    socket.on('simulation:completed', scheduleReload)
    socket.on('connect', scheduleReload)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('approval:update', scheduleReload)
    socket.off('report:submitted', scheduleReload)
    socket.off('report:reviewed', scheduleReload)
    socket.off('warning:new', scheduleReload)
    socket.off('warning:update', scheduleReload)
    socket.off('warning:handled', scheduleReload)
    socket.off('simulation:completed', scheduleReload)
    socket.off('connect', scheduleReload)
  }
})
</script>

<style scoped>
.dashboard-page {
  display: grid;
  gap: 16px;
}

.welcome-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 22px;
  padding: 26px 28px;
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
  font-size: 23px;
}

.banner-text {
  max-width: 660px;
  margin: 0;
  color: rgba(236, 247, 238, 0.78);
  font-size: 13px;
  line-height: 1.8;
}

.banner-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.banner-actions :deep(.el-button),
.banner-side :deep(.el-button) {
  border-color: rgba(235, 248, 239, 0.4);
  background: rgba(255, 255, 255, 0.12);
  color: #f2fbf4;
}

.banner-actions :deep(.el-button:hover),
.banner-side :deep(.el-button:hover) {
  background: rgba(255, 255, 255, 0.22);
}

.banner-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}

.banner-badge {
  flex: 0 0 auto;
  padding: 7px 14px;
  border: 1px solid rgba(235, 248, 239, 0.3);
  border-radius: 999px;
  font-size: 12px;
}

.home-body {
  display: grid;
  gap: 16px;
  min-height: 200px;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.stat-card:disabled {
  cursor: default;
}

.stat-card:not(:disabled):hover {
  border-color: #a9cfb8;
  box-shadow: 0 6px 16px rgba(38, 79, 56, 0.07);
}

.stat-card span {
  color: #7f9587;
  font-size: 12px;
}

.stat-card strong {
  color: #284c39;
  font-size: 23px;
  line-height: 1.2;
}

.stat-card small {
  color: #98a89e;
  font-size: 11px;
}

.stat-card.alert {
  border-color: #f0d6cf;
  background: #fffaf8;
}

.stat-card.alert strong {
  color: #c5533e;
}

.content-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-items: start;
}

.panel-card {
  border: 1px solid #e6eee8;
  border-radius: 14px;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.panel-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.panel-head small {
  display: block;
  margin-top: 4px;
  color: #91a197;
  font-size: 12px;
}

.approval-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.approval-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  padding: 12px 13px;
  border: 1px solid #e6eee8;
  border-radius: 11px;
  background: #f9fcfa;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s ease;
}

.approval-chip:hover,
.approval-chip.active {
  border-color: #a9cfb8;
}

.approval-chip strong {
  color: #284c39;
  font-size: 22px;
  line-height: 1.1;
}

.approval-chip small {
  color: #93a299;
  font-size: 12px;
}

.overview-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.overview-metrics > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-radius: 11px;
  background: #f6faf7;
}

.overview-metrics span {
  color: #8a9c91;
  font-size: 12px;
}

.overview-metrics strong {
  color: #2b5a3e;
  font-size: 20px;
}

.overview-metrics strong.danger {
  color: #c5533e;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack strong {
  color: #274836;
  font-size: 13px;
}

.cell-stack small {
  color: #91a197;
  font-size: 12px;
}

.simple-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.simple-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid #edf2ee;
}

.simple-item:last-child {
  border-bottom: none;
}

.simple-main {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.simple-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: #365440;
  font-size: 13px;
}

.simple-main small {
  color: #8a9d91;
  font-size: 12px;
  line-height: 1.5;
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}

.quick-entry {
  display: flex !important;
  align-items: center;
  justify-content: flex-start;
  gap: 12px;
  height: auto !important;
  padding: 14px 16px !important;
  border: 1px solid #e6eee8 !important;
  border-radius: 12px;
  background: #ffffff !important;
  text-align: left;
  white-space: normal;
}

.quick-entry:hover {
  border-color: #a9cfb8 !important;
}

.quick-entry :deep(.el-icon) {
  color: #2f7d4f;
  font-size: 20px;
}

.quick-entry span {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.quick-entry strong {
  color: #264636;
  font-size: 13px;
}

.quick-entry small {
  color: #8a9c91;
  font-size: 12px;
  line-height: 1.5;
}

@media (max-width: 1000px) {
  .content-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 700px) {
  .welcome-banner {
    flex-direction: column;
  }

  .banner-side {
    align-items: flex-start;
  }

  .approval-grid {
    grid-template-columns: 1fr;
  }
}
</style>

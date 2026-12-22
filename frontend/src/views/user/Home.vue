<template>
  <div class="dashboard-page">
    <section class="welcome-banner">
      <div>
        <p class="eyebrow">
          <el-icon><DateIcon /></el-icon>{{ today }}
        </p>
        <h2>{{ greeting }}，{{ authStore.displayName }}</h2>

        <div class="banner-actions">
          <el-button
            v-if="authStore.canAny(['user:farms', 'farm:view'])"
            size="small"
            @click="router.push('/user/farms')"
          >
            农场环境与模拟
          </el-button>
          <el-button
            v-if="authStore.canAny(['user:reports', 'report:view'])"
            size="small"
            @click="router.push('/user/reports')"
          >
            模拟报告
          </el-button>
          <el-button
            v-if="authStore.canAny(['user:warnings', 'warning:view'])"
            size="small"
            plain
            @click="router.push('/user/warnings')"
          >
            处理预警
          </el-button>
        </div>
      </div>
      <el-button class="reload" :icon="ReloadIcon" :loading="loading" @click="loadOverview"
        >刷新</el-button
      >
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
        <OverviewMetrics :groups="metrics" />

        <div class="content-grid">
          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>模拟运行趋势</strong>
                  <small>{{ currentRunHint }}</small>
                </div>
                <el-button link type="primary" @click="router.push('/user/farms')"
                  >前往农场</el-button
                >
              </div>
            </template>
            <div v-if="runningRun" class="run-info">
              <div class="run-line">
                <el-tag :type="simulationRunStatusTag(runningRun.status)" size="small">
                  {{ simulationRunStatusLabel(runningRun.status) }}
                </el-tag>
                <span>
                  运行 #{{ runningRun.id }} · {{ simulationModeLabel(runningRun.mode) }} ·
                  {{ runningRun.progressDays ?? 0
                  }}<template v-if="runningRun.durationDays">
                    / {{ runningRun.durationDays }}</template
                  >
                  天
                </span>
              </div>
              <div class="run-line muted">
                <span>基准日 {{ runningRun.baseDate || '-' }}</span>
                <span>当前模拟日 {{ runningRun.currentDate || '-' }}</span>
                <span>种子 {{ runningRun.randomSeed ?? '-' }}</span>
              </div>
            </div>
            <el-progress
              v-if="runningRun && runningRun.durationDays"
              :percentage="runPercent"
              :stroke-width="8"
              class="run-progress"
            />
            <div v-if="trendOption" class="trend-wrap">
              <EChart :option="trendOption" height="220px" />
            </div>
            <el-empty v-else description="暂无趋势数据" :image-size="64" />
          </el-card>

          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>近期预警</strong>
                  <small>待处理 {{ overview.pendingWarningCount ?? 0 }} 条</small>
                </div>
                <el-button link type="primary" @click="router.push('/user/warnings')"
                  >预警管理</el-button
                >
              </div>
            </template>
            <div v-if="recentWarnings.length > 0" class="simple-list">
              <div
                v-for="warning in recentWarnings.slice(0, 6)"
                :key="warning.id"
                class="simple-item"
              >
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
                    {{ warning.farmName || '-' }} /
                    {{ warning.regionDisplayName || warning.regionName || '-' }} ·
                    {{ warning.warningDate || '-' }}
                  </small>
                </div>
                <el-button
                  link
                  type="primary"
                  @click="router.push({ path: '/user/warnings', query: { id: warning.id } })"
                >
                  详情
                </el-button>
              </div>
            </div>
            <el-empty v-else description="暂无预警记录" :image-size="70" />
          </el-card>
        </div>

        <div class="content-grid">
          <el-card shadow="never" class="panel-card wide">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>最新模拟环境观测</strong>
                  <small>模拟引擎按日生成 · 只读</small>
                </div>
                <el-button
                  link
                  type="primary"
                  @click="router.push('/user/environment-observations')"
                >
                  查看全部
                </el-button>
              </div>
            </template>
            <el-table
              v-if="latestObservations.length > 0"
              :data="latestObservations.slice(0, 8)"
              size="small"
              stripe
              empty-text="暂无模拟环境观测"
            >
              <el-table-column label="模拟日期" width="105">
                <template #default="{ row }">{{ row.simDate || row.date || '-' }}</template>
              </el-table-column>
              <el-table-column label="农场 / 区域" min-width="170">
                <template #default="{ row }">
                  <div class="cell-stack">
                    <span>{{ row.farmName || '-' }}</span>
                    <small>{{ row.regionDisplayName || row.regionName || '-' }}</small>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="指标" width="90">
                <template #default="{ row }">{{
                  envMetricLabel(row.metricKey || row.metric)
                }}</template>
              </el-table-column>
              <el-table-column label="数值" width="120">
                <template #default="{ row }">
                  {{ formatNumber(row.value) }}
                  {{ row.unit || envMetricUnit(row.metricKey || row.metric) }}
                </template>
              </el-table-column>
              <el-table-column label="来源" width="80">
                <template #default>
                  <el-tag type="info" size="small" effect="plain">模拟</el-tag>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-else description="暂无模拟环境观测" :image-size="74" />
          </el-card>

          <el-card shadow="never" class="panel-card">
            <template #header>
              <div class="panel-head">
                <div>
                  <strong>报告待办</strong>
                  <small
                    >待提交 {{ unsubmittedCount }} 份，审核中 {{ pendingReviewCount }} 份</small
                  >
                </div>
                <el-button link type="primary" @click="router.push('/user/reports')"
                  >全部报告</el-button
                >
              </div>
            </template>
            <div v-if="pendingReports.length > 0" class="simple-list">
              <div
                v-for="report in pendingReports.slice(0, 6)"
                :key="report.id"
                class="simple-item"
              >
                <div class="simple-main">
                  <div class="simple-title">
                    <el-tag :type="reportStatusTag(report.status)" size="small">
                      {{ reportStatusLabel(report.status) }}
                    </el-tag>
                    <span>{{ report.reportNo || `报告#${report.id}` }}</span>
                  </div>
                  <small>
                    {{ report.farmName || '-' }} · 预计
                    {{ formatNumber(report.totalExpectedYield) }} kg / 调整
                    {{ formatNumber(report.totalAdjustedYield) }} kg
                  </small>
                </div>
                <el-button
                  link
                  type="primary"
                  @click="router.push({ path: '/user/reports', query: { reportId: report.id } })"
                >
                  处理
                </el-button>
              </div>
            </div>
            <el-empty v-else description="暂无待提交或审核中的报告" :image-size="70" />
          </el-card>
        </div>
      </template>
      <el-empty
        v-else-if="!loading && !loadError"
        description="暂无首页概览数据"
        :image-size="86"
      />
    </div>
  </div>
</template>

<script setup>
import '@/dashboard.css'
import OverviewMetrics from '@/components/OverviewMetrics.vue'
import {
  Calendar as DateIcon,
  Refresh as ReloadIcon,
  MapLocation as FarmIcon,
  Timer as TimeIcon,
  Warning as RiskIcon,
  Document as ReportIcon,
} from '@element-plus/icons-vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as dashboardApi from '@/api/dashboard'
import EChart from '@/components/EChart.vue'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf } from '@/utils/list'
import {
  envMetricLabel,
  envMetricUnit,
  hazardLabel,
  reportStatusLabel,
  reportStatusTag,
  simulationModeLabel,
  simulationRunStatusLabel,
  simulationRunStatusTag,
  warningStatusLabel,
  warningStatusTag,
} from '@/utils/v2'
import { getSocket } from '@/utils/socket'

const today = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
}).format(new Date())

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

const simulationDate = computed(
  () =>
    overview.value?.simulationCurrentDate ||
    overview.value?.currentSimulationDate ||
    overview.value?.simulation?.currentSimulationDate ||
    null,
)
const runningRun = computed(() => {
  const data = overview.value || {}
  const candidates = [
    data.runningRun,
    data.runningRuns?.[0],
    data.simulation?.runningRuns?.[0],
    data.simulation?.latestRun,
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    const run = typeof candidate === 'object' ? candidate : { id: candidate, status: 'running' }
    if (run.status && run.status !== 'running') continue
    return run
  }
  return null
})
const currentRunHint = computed(() =>
  runningRun.value
    ? `运行 #${runningRun.value.id} 进行中`
    : simulationDate.value
      ? `当前模拟日期 ${simulationDate.value}`
      : '尚未开始模拟',
)
const runPercent = computed(() => {
  const run = runningRun.value
  if (!run || !run.durationDays) return 0
  return Math.min(100, Math.round((Number(run.progressDays || 0) / Number(run.durationDays)) * 100))
})

const recentWarnings = computed(() => listOf(overview.value?.recentWarnings))
const unsubmittedCount = computed(() =>
  Number(
    overview.value?.unsubmittedReportCount ??
      overview.value?.pendingSubmitReportCount ??
      overview.value?.reports?.draftCount ??
      0,
  ),
)
const pendingReviewCount = computed(() =>
  Number(
    overview.value?.pendingReportCount ??
      overview.value?.pendingReviewReportCount ??
      overview.value?.reports?.pendingReviewCount ??
      0,
  ),
)
const pendingReports = computed(() =>
  listOf(overview.value?.pendingReports ?? overview.value?.reports?.pendingSubmitList),
)
const latestObservations = computed(() => {
  const source = overview.value?.latestObservations ?? overview.value?.latestEnvironment
  if (Array.isArray(source)) return source
  if (source && typeof source === 'object') {
    if (Array.isArray(source.list)) return source.list
    return Object.entries(source).map(([metricKey, value]) => {
      if (value && typeof value === 'object') return { metricKey, ...value }
      return { metricKey, value }
    })
  }
  return []
})

const metrics = computed(() => {
  const data = overview.value || {}
  const run = runningRun.value
  const [farms, regions, batches, date, state, warnings, handled, reports, reviews] = [
    { label: '农场数', value: data.farmCount ?? 0, to: '/user/farms' },
    { label: '区域数', value: data.regionCount ?? 0, to: '/user/farms' },
    {
      label: '活动批次',
      value:
        data.activeBatchCount ??
        Number(data.plannedBatchCount || 0) + Number(data.growingBatchCount || 0),
      to: '/user/batches',
    },
    {
      label: '当前模拟日期',
      value: simulationDate.value || '未开始',
      hint: runningRun.value ? '模拟运行中' : '',
    },
    {
      label: '运行状态',
      value: run ? simulationRunStatusLabel(run.status) : '未运行',
      hint: run
        ? `${simulationModeLabel(run.mode)} · 已推进 ${run.progressDays ?? 0} 天`
        : '可在农场详情开始模拟',
    },
    {
      label: '待处理预警',
      value: data.pendingWarningCount ?? 0,
      alert: Number(data.pendingWarningCount || 0) > 0,
      to: '/user/warnings',
    },
    { label: '已处理预警', value: data.handledWarningCount ?? 0, to: '/user/warnings' },
    {
      label: '待提交报告',
      value: unsubmittedCount.value,
      alert: unsubmittedCount.value > 0,
      to: '/user/reports',
    },
    {
      label: '审核中报告',
      value: pendingReviewCount.value,
      to: '/user/reports',
    },
  ]
  return [
    { icon: FarmIcon, main: farms, related: [regions, batches] },
    { icon: TimeIcon, main: date, related: [state] },
    { icon: RiskIcon, main: warnings, related: [handled] },
    { icon: ReportIcon, main: reports, related: [reviews] },
  ]
})

function normalizeTrend(source) {
  if (!source) return null
  let labels = []
  let seriesList = []
  if (Array.isArray(source.labels)) {
    labels = source.labels
    const raw = source.series
    if (Array.isArray(raw)) {
      if (raw.length > 0 && typeof raw[0] === 'number') seriesList = [{ name: '数值', data: raw }]
      else {
        // 环境观测趋势会同时返回均值/最小/最大/样本数，只展示环境数值曲线。
        const usable = raw.some((item) => item && item.key === 'avg')
          ? raw.filter((item) => ['avg', 'min', 'max'].includes(item.key))
          : raw
        seriesList = usable.map((item) => ({
          name: item.name || item.label || '数值',
          data: Array.isArray(item.data)
            ? item.data
            : Array.isArray(item.values)
              ? item.values
              : [],
        }))
      }
    } else if (raw && typeof raw === 'object') {
      seriesList = Object.entries(raw).map(([name, values]) => ({
        name,
        data: Array.isArray(values) ? values : [],
      }))
    }
  } else {
    const points = listOf(source)
    if (points.length > 0) {
      labels = points.map(
        (point) => point.label || point.simDate || point.date || point.month || '',
      )
      seriesList = [
        {
          name: '数值',
          data: points.map((point) => point.value ?? point.avgValue ?? point.count ?? null),
        },
      ]
    }
  }
  if (labels.length === 0 || seriesList.length === 0) return null
  const colors = ['#00866d', '#507bdc', '#ee9d39']
  return {
    tooltip: { trigger: 'axis' },
    legend: {
      show: seriesList.length > 1,
      top: 0,
      right: 6,
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      textStyle: { color: '#586c7b', fontSize: 11 },
    },
    grid: { left: 40, right: 22, top: 42, bottom: 36 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: labels,
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: seriesList.map((item, index) => ({
      type: 'line',
      smooth: true,
      showSymbol: labels.length <= 20,
      name: item.name,
      data: item.data,
      lineStyle: { color: colors[index % colors.length], width: 2 },
      itemStyle: { color: colors[index % colors.length] },
      areaStyle: index === 0 ? { color: colors[0], opacity: 0.08 } : undefined,
    })),
  }
}

const trendOption = computed(() =>
  normalizeTrend(overview.value?.trend ?? overview.value?.observationTrend),
)

async function loadOverview() {
  loading.value = true
  loadError.value = ''
  try {
    overview.value = await dashboardApi.getUserOverview()
  } catch (error) {
    loadError.value = error.message || '加载首页概览失败'
    if (!overview.value) ElMessage.error(loadError.value)
  } finally {
    loading.value = false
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
    socket.on('simulation:progress', scheduleReload)
    socket.on('simulation:completed', scheduleReload)
    socket.on('warning:new', scheduleReload)
    socket.on('warning:update', scheduleReload)
    socket.on('warning:handled', scheduleReload)
    socket.on('report:reviewed', scheduleReload)
    socket.on('approval:update', scheduleReload)
    socket.on('connect', scheduleReload)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('simulation:progress', scheduleReload)
    socket.off('simulation:completed', scheduleReload)
    socket.off('warning:new', scheduleReload)
    socket.off('warning:update', scheduleReload)
    socket.off('warning:handled', scheduleReload)
    socket.off('report:reviewed', scheduleReload)
    socket.off('approval:update', scheduleReload)
    socket.off('connect', scheduleReload)
  }
})
</script>

<style scoped>
.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack span {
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

.run-info {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f6faf7;
}

.run-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  color: #3d5a49;
  font-size: 13px;
}

.run-line.muted {
  color: #8a9c91;
  font-size: 12px;
}

.run-progress {
  margin: 12px 0 4px;
}

.trend-wrap {
  margin-top: 10px;
}
</style>

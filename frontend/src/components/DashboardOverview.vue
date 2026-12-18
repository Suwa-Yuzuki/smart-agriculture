<template>
  <div v-loading="loading" class="overview-wrap">
    <template v-if="overview">
      <div class="overview-cards">
        <div
          v-for="card in cards"
          :key="card.label"
          class="overview-card"
          :class="{ 'is-alert': card.alert }"
        >
          <span>{{ card.label }}</span>
          <strong>{{ card.value }}</strong>
        </div>
      </div>

      <div v-if="isUserMode" class="latest-env-block">
        <div class="block-head">
          <strong>最新环境数据</strong>
          <small>模拟数据 · 由启用设备按采样周期生成</small>
        </div>
        <div class="latest-env-grid">
          <div v-for="metric in metricOptions" :key="metric.value" class="latest-env-card">
            <span>{{ metric.label }}</span>
            <template v-if="latestMap[metric.value] && latestMap[metric.value].value !== null">
              <strong>{{ formatMetricValue(latestMap[metric.value].value, metric.value) }}</strong>
              <small>
                {{ latestMap[metric.value].deviceNo || '-' }} ·
                {{ latestMap[metric.value].farmName || '-' }} /
                {{ latestMap[metric.value].areaName || '农场级' }}
              </small>
              <small>{{ formatDateTimeShort(latestMap[metric.value].collectTime) }}</small>
            </template>
            <small v-else>暂无采样数据</small>
          </div>
        </div>
      </div>

      <div class="overview-content">
        <div class="overview-panel chart-panel">
          <div class="block-head">
            <strong>最近 24 小时环境趋势</strong>
            <el-radio-group v-model="selectedMetric" size="small">
              <el-radio-button
                v-for="option in metricOptions"
                :key="option.value"
                :value="option.value"
              >
                {{ option.label }}
              </el-radio-button>
            </el-radio-group>
          </div>
          <EChart
            v-if="selectedTrend && selectedTrend.list.length > 0"
            :option="trendOption"
            height="280px"
          />
          <el-empty v-else description="最近 24 小时暂无环境趋势数据" :image-size="80" />
        </div>

        <div class="overview-panel warnings-panel">
          <div class="block-head">
            <strong>最新预警</strong>
            <el-button link type="primary" @click="goWarnings">查看全部</el-button>
          </div>
          <div v-if="recentWarnings.length > 0" class="warning-list">
            <div v-for="warning in recentWarnings" :key="warning.id" class="warning-item">
              <div class="warning-main">
                <div class="warning-title">
                  <el-tag :type="warningStatusTagType(warning.status)" size="small">
                    {{ warningStatusLabel(warning.status) }}
                  </el-tag>
                  <span>
                    {{ metricLabel(warning.metric) }} ·
                    {{ warningDirectionLabel(warning.direction) }}
                  </span>
                </div>
                <small>
                  {{ warning.farmName || '-' }} / {{ warning.areaName || '农场级' }} ·
                  {{ warning.deviceNo || '-' }}
                </small>
              </div>
              <div class="warning-side">
                <span>{{ formatDateTimeShort(warning.triggeredAt) }}</span>
                <small>触发 {{ warning.triggerCount }} 次</small>
              </div>
            </div>
          </div>
          <el-empty v-else description="暂无预警记录" :image-size="80" />
        </div>
      </div>
    </template>
    <el-empty v-else-if="!loading" description="暂无概览数据" :image-size="80" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as dashboardApi from '@/api/dashboard'
import EChart from '@/components/EChart.vue'
import { formatDateTimeShort } from '@/utils/format'
import {
  METRIC_OPTIONS,
  formatMetricValue,
  metricColor,
  metricLabel,
  warningDirectionLabel,
  warningStatusLabel,
  warningStatusTagType,
} from '@/utils/monitoring'
import { getSocket } from '@/utils/socket'

const props = defineProps({
  mode: {
    type: String,
    default: 'user',
  },
})

const router = useRouter()
const metricOptions = METRIC_OPTIONS
const loading = ref(true)
const overview = ref(null)
const selectedMetric = ref('temperature')

let socket = null
let reloadTimer = null

const isUserMode = computed(() => props.mode !== 'admin')
const recentWarnings = computed(
  () => overview.value?.latestWarnings || overview.value?.recentWarnings || [],
)
const latestMap = computed(() =>
  Object.fromEntries((overview.value?.latestEnvironment || []).map((item) => [item.metric, item])),
)
const cards = computed(() => {
  if (!overview.value) return []
  if (isUserMode.value) {
    return [
      { label: '农场 / 区域', value: `${overview.value.farmCount} / ${overview.value.areaCount}` },
      { label: '作物种类', value: overview.value.cropCount },
      { label: '进行中种植批次', value: overview.value.growingBatchCount },
      { label: '启用模拟设备', value: overview.value.activeDeviceCount },
      {
        label: '待处理预警',
        value: overview.value.pendingWarningCount,
        alert: overview.value.pendingWarningCount > 0,
      },
    ]
  }
  return [
    { label: '用户数', value: overview.value.userCount },
    { label: '农场 / 区域', value: `${overview.value.farmCount} / ${overview.value.areaCount}` },
    { label: '作物种类', value: overview.value.cropCount },
    { label: '种植批次', value: overview.value.batchCount },
    { label: '启用模拟设备', value: overview.value.activeDeviceCount },
    { label: '环境数据总量', value: overview.value.environmentDataTotal },
    { label: '今日环境数据', value: overview.value.environmentDataToday },
    {
      label: '待处理预警',
      value: overview.value.pendingWarningCount,
      alert: overview.value.pendingWarningCount > 0,
    },
    { label: '已处理预警', value: overview.value.handledWarningCount },
  ]
})
const selectedTrend = computed(() =>
  (overview.value?.environmentTrend || []).find((item) => item.metric === selectedMetric.value),
)
const trendOption = computed(() => {
  const trend = selectedTrend.value
  if (!trend) return {}
  const list = trend.list || []
  const color = metricColor(trend.metric)
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 54, right: 20, top: 26, bottom: 44 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: list.map((item) =>
        trend.granularity === 'hour'
          ? `${item.bucket.slice(5, 10)} ${item.bucket.slice(11, 16)}`
          : item.bucket.slice(0, 10),
      ),
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      name: trend.unit,
      nameTextStyle: { color: '#7c8f82' },
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: [
      {
        type: 'line',
        smooth: true,
        showSymbol: list.length <= 24,
        data: list.map((item) => item.avgValue),
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.09 },
      },
    ],
  }
})

async function loadOverview({ silent = false } = {}) {
  if (!silent) loading.value = true
  try {
    overview.value = isUserMode.value
      ? await dashboardApi.getUserOverview()
      : await dashboardApi.getAdminOverview()
  } catch (error) {
    if (!silent) ElMessage.error(error.message || '加载首页概览失败')
  } finally {
    loading.value = false
  }
}

function scheduleRealtimeReload() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    loadOverview({ silent: true })
  }, 350)
}

function goWarnings() {
  router.push(isUserMode.value ? '/user/warnings' : '/admin/warnings')
}

onMounted(async () => {
  await loadOverview()
  socket = getSocket()
  if (socket) {
    socket.on('env:new', scheduleRealtimeReload)
    socket.on('warning:new', scheduleRealtimeReload)
    socket.on('warning:update', scheduleRealtimeReload)
    socket.on('warning:handled', scheduleRealtimeReload)
    socket.on('connect', scheduleRealtimeReload)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('env:new', scheduleRealtimeReload)
    socket.off('warning:new', scheduleRealtimeReload)
    socket.off('warning:update', scheduleRealtimeReload)
    socket.off('warning:handled', scheduleRealtimeReload)
    socket.off('connect', scheduleRealtimeReload)
  }
})
</script>

<style scoped>
.overview-wrap {
  min-height: 180px;
}

.overview-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}

.overview-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 14px 16px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #ffffff;
}

.overview-card span {
  color: #7f9587;
  font-size: 12px;
}

.overview-card strong {
  color: #284c39;
  font-size: 24px;
  line-height: 1.2;
}

.overview-card.is-alert strong {
  color: #c5533e;
}

.overview-card.is-alert {
  border-color: #f0d6cf;
  background: #fffaf8;
}

.latest-env-block {
  margin-top: 18px;
  padding: 16px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #ffffff;
}

.block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
  color: #345641;
  font-size: 14px;
}

.block-head small {
  color: #91a197;
  font-size: 12px;
  font-weight: 400;
}

.latest-env-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.latest-env-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 12px 14px;
  border: 1px solid #e9f0eb;
  border-radius: 10px;
  background: #f8fbf8;
}

.latest-env-card > span {
  color: #6c8275;
  font-size: 12px;
}

.latest-env-card strong {
  color: #215d3c;
  font-size: 23px;
}

.latest-env-card small {
  color: #8c9e93;
  font-size: 12px;
  line-height: 1.4;
  word-break: break-word;
}

.overview-content {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(320px, 1fr);
  gap: 18px;
  margin-top: 18px;
}

.overview-panel {
  min-width: 0;
  padding: 16px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #ffffff;
}

.warning-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.warning-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid #edf2ee;
}

.warning-item:last-child {
  border-bottom: none;
}

.warning-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.warning-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  color: #365440;
  font-size: 13px;
}

.warning-main small {
  color: #8a9d91;
  font-size: 12px;
}

.warning-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: 0 0 auto;
  color: #72877a;
  font-size: 12px;
}

.warning-side small {
  color: #98a89e;
}

@media (max-width: 1100px) {
  .overview-content {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .latest-env-grid {
    grid-template-columns: 1fr;
  }
}
</style>

<template>
  <div class="environment-page">
    <el-card shadow="never" class="filter-card">
      <div class="filter-bar">
        <el-select
          v-model="filters.farmId"
          clearable
          filterable
          placeholder="农场"
          class="filter-select"
          @change="handleFarmChange"
        >
          <el-option
            v-for="farm in farmOptions"
            :key="farm.id"
            :label="farm.name"
            :value="farm.id"
          />
        </el-select>
        <el-select
          v-model="filters.areaId"
          :disabled="!filters.farmId"
          :loading="areasLoading"
          clearable
          filterable
          placeholder="区域"
          class="filter-select"
          @change="handleAreaChange"
        >
          <el-option
            v-for="area in areaOptions"
            :key="area.id"
            :label="area.name"
            :value="area.id"
          />
        </el-select>
        <el-select
          v-model="filters.deviceId"
          clearable
          filterable
          placeholder="设备"
          class="device-select"
        >
          <el-option
            v-for="device in filteredDeviceOptions"
            :key="device.id"
            :label="deviceOptionLabel(device)"
            :value="device.id"
          />
        </el-select>
        <el-select v-model="filters.metric" clearable placeholder="指标" class="metric-select">
          <el-option
            v-for="option in metricOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-date-picker
          v-model="filters.timeRange"
          type="datetimerange"
          value-format="YYYY-MM-DD HH:mm:ss"
          format="YYYY-MM-DD HH:mm"
          range-separator="至"
          start-placeholder="开始时间"
          end-placeholder="结束时间"
          unlink-panels
          class="time-range"
        />
        <el-select v-model="filters.granularity" placeholder="趋势粒度" class="granularity-select">
          <el-option
            v-for="option in granularityOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <div class="filter-actions">
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
          <el-tooltip
            v-if="canCleanup"
            :disabled="hasCleanupCondition"
            content="请至少选择农场、区域、设备或指标后再清理，避免按时间范围大范围删除"
            placement="top"
          >
            <span>
              <el-button
                type="danger"
                plain
                :disabled="!hasCleanupCondition"
                @click="handleCleanup"
              >
                清理环境数据
              </el-button>
            </span>
          </el-tooltip>
        </div>
      </div>
    </el-card>

    <template v-if="isUserMode">
      <el-card shadow="never" class="overview-card">
        <template #header>
          <div class="section-header">
            <span class="section-title">环境实时概览</span>
            <el-tag type="info" size="small" effect="plain">模拟数据</el-tag>
            <small>最新值通过 Socket.IO 实时更新</small>
          </div>
        </template>
        <div class="latest-grid">
          <div v-for="metric in metricOptions" :key="metric.value" class="latest-card">
            <div class="latest-card-head">
              <span>{{ metric.label }}</span>
              <el-tag type="info" size="small" effect="plain">模拟</el-tag>
            </div>
            <template v-if="latestMap[metric.value] && latestMap[metric.value].value !== null">
              <strong class="latest-value">
                {{ formatMetricValue(latestMap[metric.value].value, metric.value) }}
              </strong>
              <p class="latest-source">
                {{ latestMap[metric.value].deviceNo || '-' }} ·
                {{ latestMap[metric.value].deviceName || '-' }}
              </p>
              <p class="latest-location">
                {{ latestMap[metric.value].farmName || '-' }} /
                {{ latestMap[metric.value].areaName || '农场级' }}
              </p>
              <p class="latest-time">
                采集时间：{{ formatDateTimeShort(latestMap[metric.value].collectTime) }}
              </p>
            </template>
            <p v-else class="latest-empty">暂无采样数据</p>
          </div>
        </div>
      </el-card>

      <el-card shadow="never" class="threshold-card">
        <template #header>
          <div class="section-header">
            <span class="section-title">当前有效阈值</span>
            <small>仅供查看，实际预警只使用阈值配置</small>
          </div>
        </template>
        <p v-if="!filters.farmId" class="hint-text">
          选择农场并点击查询后，可查看当前生效的区域级或农场级阈值。
        </p>
        <div v-else class="threshold-grid">
          <div v-for="metric in metricOptions" :key="metric.value" class="threshold-item">
            <div class="threshold-head">
              <span>{{ metric.label }}</span>
              <small v-if="effectiveMap[metric.value]">
                {{ effectiveMap[metric.value].scope === 'area' ? '区域级' : '农场级' }}
              </small>
              <small v-else>未配置</small>
            </div>
            <strong v-if="effectiveMap[metric.value]">
              {{
                formatRange(
                  effectiveMap[metric.value].lowerLimit,
                  effectiveMap[metric.value].upperLimit,
                  metric.unit,
                )
              }}
            </strong>
            <strong v-else class="unconfigured">暂无有效阈值</strong>
            <small v-if="effectiveMap[metric.value]?.areaName">
              {{ effectiveMap[metric.value].farmName || '' }} /
              {{ effectiveMap[metric.value].areaName }}
            </small>
          </div>
        </div>
      </el-card>
    </template>

    <el-card shadow="never" class="history-card">
      <template #header>
        <div class="section-header">
          <span class="section-title">环境历史数据</span>
          <small>共 {{ total }} 条</small>
        </div>
      </template>
      <el-table v-loading="loading" :data="environmentData" stripe empty-text="暂无环境采样数据">
        <el-table-column label="采集时间" width="160">
          <template #default="{ row }">
            {{ formatDateTimeShort(row.collectTime) }}
          </template>
        </el-table-column>
        <el-table-column label="来源设备" min-width="190">
          <template #default="{ row }">
            <div class="data-device">
              <span>{{ row.deviceNo || '-' }}</span>
              <small>{{ row.deviceName || '-' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="位置" min-width="160">
          <template #default="{ row }">
            <div class="data-device">
              <span>{{ row.farmName || '-' }}</span>
              <small>{{ row.areaName || '农场级' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="指标" width="90">
          <template #default="{ row }">{{ metricLabel(row.metric) }}</template>
        </el-table-column>
        <el-table-column label="采集值" width="130">
          <template #default="{ row }">
            <div class="data-device">
              <span>{{ formatMetricValue(row.value, row.metric) }}</span>
              <small>模拟数据</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="85" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">详情</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[10, 20, 50]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="loadEnvironmentData"
        />
      </div>
    </el-card>

    <el-card shadow="never" class="trend-card">
      <template #header>
        <div class="section-header">
          <span class="section-title">环境趋势分析</span>
          <small v-if="trendData">
            {{ metricLabel(trendData.metric) }} ·
            {{ trendData.granularity === 'hour' ? '按小时' : '按天' }}聚合，数据来自后端
          </small>
        </div>
      </template>
      <p v-if="!filters.metric" class="hint-text">选择指标后查询，可查看环境趋势图表。</p>
      <div v-else v-loading="trendLoading" class="trend-body">
        <EChart v-if="trendList.length > 0" :option="trendOption" height="320px" />
        <el-empty v-else description="暂无趋势数据" :image-size="90" />
      </div>
    </el-card>

    <el-drawer v-model="detailVisible" title="环境采样详情" size="520px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detailData">
          <div class="detail-head">
            <div>
              <span class="detail-eyebrow">采样记录 #{{ detailData.id }}</span>
              <h3>
                {{ metricLabel(detailData.metric) }} ·
                {{ formatMetricValue(detailData.value, detailData.metric) }}
              </h3>
              <p>{{ detailData.farmName || '-' }} / {{ detailData.areaName || '农场级' }}</p>
            </div>
            <el-tag type="info" effect="plain">模拟数据</el-tag>
          </div>
          <el-descriptions :column="1" border size="small">
            <el-descriptions-item label="来源设备">
              {{ detailData.deviceNo || '-' }} · {{ detailData.deviceName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="采集时间">
              {{ formatDateTimeShort(detailData.collectTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="指标">
              {{ metricLabel(detailData.metric) }}（{{ metricUnit(detailData.metric) }}）
            </el-descriptions-item>
            <el-descriptions-item label="采集值">
              {{ formatMetricValue(detailData.value, detailData.metric) }}
            </el-descriptions-item>
          </el-descriptions>
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as environmentDataApi from '@/api/environmentData'
import * as thresholdsApi from '@/api/thresholds'
import EChart from '@/components/EChart.vue'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort, formatRange } from '@/utils/format'
import {
  GRANULARITY_OPTIONS,
  METRIC_OPTIONS,
  deviceOptionLabel,
  formatMetricValue,
  metricColor,
  metricLabel,
  metricUnit,
} from '@/utils/monitoring'
import { loadAreaOptions, loadDeviceOptions } from '@/utils/monitoringOptions'
import { loadFarmOptions } from '@/utils/plantingOptions'
import { getSocket } from '@/utils/socket'
import { getLastDateTimeRange } from '@/utils/time'

const props = defineProps({
  mode: {
    type: String,
    default: 'user',
  },
})

const authStore = useAuthStore()
const metricOptions = METRIC_OPTIONS
const granularityOptions = GRANULARITY_OPTIONS
const isUserMode = computed(() => props.mode !== 'admin')
const canCleanup = computed(() => props.mode === 'admin' && authStore.can('environment:delete'))

const filters = reactive({
  farmId: null,
  areaId: null,
  deviceId: null,
  metric: 'temperature',
  timeRange: getLastDateTimeRange(24),
  granularity: 'hour',
})

const farmOptions = ref([])
const areaOptions = ref([])
const areasLoading = ref(false)
const deviceOptions = ref([])

const loading = ref(false)
const environmentData = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })

const latestList = ref([])
const effectiveList = ref([])
const trendLoading = ref(false)
const trendData = ref(null)

const detailVisible = ref(false)
const detailLoading = ref(false)
const detailData = ref(null)

let areaRequestSeq = 0
let socket = null
let latestReloadTimer = null

const filteredDeviceOptions = computed(() =>
  deviceOptions.value.filter((device) => {
    if (filters.farmId && device.farmId !== filters.farmId) return false
    if (filters.areaId && device.areaId !== filters.areaId) return false
    return true
  }),
)
const latestMap = computed(() =>
  Object.fromEntries(latestList.value.map((item) => [item.metric, item])),
)
const effectiveMap = computed(() =>
  Object.fromEntries(effectiveList.value.map((item) => [item.metric, item])),
)
const hasCleanupCondition = computed(() =>
  Boolean(filters.farmId || filters.areaId || filters.deviceId || filters.metric),
)
const trendList = computed(() => trendData.value?.list || [])

const trendOption = computed(() => {
  if (!trendData.value) return {}
  const data = trendData.value.list || []
  const unit = trendData.value.unit || ''
  const color = metricColor(trendData.value.metric)
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 52, right: 22, top: 34, bottom: 48 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: data.map((item) => formatBucket(item.bucket, trendData.value.granularity)),
      axisLabel: { color: '#7c8f82', fontSize: 11, rotate: data.length > 12 ? 35 : 0 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      name: unit,
      nameTextStyle: { color: '#7c8f82' },
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: [
      {
        name: '平均值',
        type: 'line',
        smooth: true,
        showSymbol: data.length <= 24,
        symbolSize: 6,
        data: data.map((item) => item.avgValue),
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.1 },
      },
    ],
  }
})

function buildTargetParams() {
  const params = {}
  if (filters.farmId) params.farmId = filters.farmId
  if (filters.areaId) params.areaId = filters.areaId
  if (filters.deviceId) params.deviceId = filters.deviceId
  return params
}

function addTimeParams(params) {
  if (Array.isArray(filters.timeRange) && filters.timeRange.length === 2) {
    params.startTime = filters.timeRange[0]
    params.endTime = filters.timeRange[1]
  }
  return params
}

function buildQueryParams(extra = {}) {
  const params = { ...buildTargetParams(), ...extra }
  addTimeParams(params)
  if (filters.metric) params.metric = filters.metric
  return params
}

function formatBucket(bucket, granularity) {
  if (!bucket) return ''
  if (granularity === 'hour') return `${bucket.slice(5, 10)} ${bucket.slice(11, 16)}`
  return bucket.slice(0, 10)
}

async function loadOptions() {
  try {
    const [farms, devices] = await Promise.all([loadFarmOptions(), loadDeviceOptions()])
    farmOptions.value = farms
    deviceOptions.value = devices
  } catch (error) {
    ElMessage.error(error.message || '加载筛选项失败')
  }
}

async function loadAreas(farmId) {
  const seq = ++areaRequestSeq
  areaOptions.value = []
  if (!farmId) {
    areasLoading.value = false
    return
  }
  areasLoading.value = true
  try {
    const areas = await loadAreaOptions(farmId)
    if (seq === areaRequestSeq) areaOptions.value = areas
  } catch (error) {
    if (seq === areaRequestSeq) ElMessage.error(error.message || '加载区域选项失败')
  } finally {
    if (seq === areaRequestSeq) areasLoading.value = false
  }
}

async function loadEnvironmentData() {
  loading.value = true
  try {
    const params = buildQueryParams({
      page: pagination.page,
      pageSize: pagination.pageSize,
    })
    const data = await environmentDataApi.listEnvironmentData(params)
    environmentData.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载环境数据失败')
  } finally {
    loading.value = false
  }
}

async function loadLatest() {
  if (!isUserMode.value) return
  try {
    const data = await environmentDataApi.getLatestEnvironmentData(buildTargetParams())
    latestList.value = data.list || []
  } catch (error) {
    ElMessage.error(error.message || '加载最新环境数据失败')
  }
}

async function loadEffectiveThresholds() {
  if (!isUserMode.value) return
  if (!filters.farmId) {
    effectiveList.value = []
    return
  }
  try {
    const params = { farmId: filters.farmId }
    if (filters.areaId) params.areaId = filters.areaId
    const data = await thresholdsApi.getEffectiveThresholds(params)
    effectiveList.value = data.list || []
  } catch (error) {
    ElMessage.error(error.message || '加载当前有效阈值失败')
  }
}

async function loadTrend() {
  if (!filters.metric) {
    trendData.value = null
    trendLoading.value = false
    return
  }
  trendLoading.value = true
  try {
    const params = buildQueryParams({ granularity: filters.granularity })
    const data = await environmentDataApi.getEnvironmentTrend(params)
    trendData.value = data
  } catch (error) {
    ElMessage.error(error.message || '加载环境趋势失败')
    trendData.value = null
  } finally {
    trendLoading.value = false
  }
}

async function refreshAll({ resetPage = false } = {}) {
  if (resetPage) pagination.page = 1
  await Promise.all([
    loadEnvironmentData(),
    loadTrend(),
    isUserMode.value ? loadLatest() : Promise.resolve(),
    isUserMode.value ? loadEffectiveThresholds() : Promise.resolve(),
  ])
}

function handleSearch() {
  refreshAll({ resetPage: true })
}

function handleReset() {
  filters.farmId = null
  filters.areaId = null
  filters.deviceId = null
  filters.metric = 'temperature'
  filters.timeRange = getLastDateTimeRange(24)
  filters.granularity = 'hour'
  areaOptions.value = []
  areaRequestSeq += 1
  refreshAll({ resetPage: true })
}

function handleSizeChange() {
  pagination.page = 1
  loadEnvironmentData()
}

function handleFarmChange(farmId) {
  filters.areaId = null
  filters.deviceId = null
  loadAreas(farmId)
}

function handleAreaChange() {
  filters.deviceId = null
}

function openDetail(row) {
  detailData.value = row
  detailVisible.value = true
  detailLoading.value = true
  environmentDataApi
    .getEnvironmentData(row.id)
    .then((data) => {
      detailData.value = data.data
    })
    .catch((error) => {
      ElMessage.error(error.message || '加载采样详情失败')
    })
    .finally(() => {
      detailLoading.value = false
    })
}

async function handleCleanup() {
  if (!hasCleanupCondition.value) {
    ElMessage.warning('请先选择农场、区域、设备或指标后再清理')
    return
  }
  try {
    await ElMessageBox.confirm(
      '将按当前筛选条件清理环境采样数据，被预警首次触发引用的采样会保留并计入“跳过”。此操作不可撤销，是否继续？',
      '清理环境数据',
      {
        type: 'warning',
        confirmButtonText: '确认清理',
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }

  try {
    const payload = buildQueryParams()
    delete payload.page
    delete payload.pageSize
    delete payload.granularity
    const result = await environmentDataApi.cleanupEnvironmentData(payload)
    ElMessage.success(`清理完成：删除 ${result.deletedCount} 条，跳过 ${result.skippedCount} 条`)
    await refreshAll()
  } catch (error) {
    ElMessage.error(error.message || '清理失败，请稍后重试')
  }
}

function eventMatchesFilters(payload) {
  if (filters.farmId && payload.farmId !== filters.farmId) return false
  if (filters.areaId && payload.areaId !== filters.areaId) return false
  if (filters.deviceId && payload.deviceId !== filters.deviceId) return false
  return true
}

function scheduleLatestReload() {
  if (latestReloadTimer) return
  latestReloadTimer = setTimeout(() => {
    latestReloadTimer = null
    loadLatest()
  }, 250)
}

function handleEnvNew(payload) {
  if (!isUserMode.value || !eventMatchesFilters(payload)) return
  scheduleLatestReload()
}

function handleSocketReconnect() {
  refreshAll()
}

onMounted(async () => {
  await Promise.all([
    loadOptions(),
    loadEnvironmentData(),
    loadTrend(),
    isUserMode.value ? loadLatest() : Promise.resolve(),
    isUserMode.value ? loadEffectiveThresholds() : Promise.resolve(),
  ])
  if (isUserMode.value) {
    socket = getSocket()
    if (socket) {
      socket.on('env:new', handleEnvNew)
      socket.on('connect', handleSocketReconnect)
    }
  }
})

onBeforeUnmount(() => {
  if (latestReloadTimer) {
    clearTimeout(latestReloadTimer)
    latestReloadTimer = null
  }
  if (socket) {
    socket.off('env:new', handleEnvNew)
    socket.off('connect', handleSocketReconnect)
  }
})
</script>

<style scoped>
.environment-page {
  display: grid;
  gap: 16px;
}

.filter-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.filter-select {
  width: 130px;
}

.device-select {
  width: 180px;
}

.metric-select {
  width: 110px;
}

.time-range {
  width: 330px;
}

.granularity-select {
  width: 110px;
}

.filter-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-left: auto;
}

.overview-card,
.threshold-card,
.history-card,
.trend-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.section-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.section-title {
  color: #284b39;
  font-size: 15px;
  font-weight: 600;
}

.section-header small {
  color: #93a49a;
  font-size: 12px;
  font-weight: 400;
}

.latest-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.latest-card {
  min-width: 0;
  padding: 15px 16px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #f9fbf9;
}

.latest-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: #5d7666;
  font-size: 13px;
}

.latest-value {
  display: block;
  margin-top: 12px;
  color: #215d3c;
  font-size: 26px;
}

.latest-source,
.latest-location,
.latest-time,
.latest-empty {
  margin: 8px 0 0;
  color: #80948a;
  font-size: 12px;
  line-height: 1.5;
  word-break: break-word;
}

.latest-empty {
  margin-top: 24px;
  color: #9aa9a0;
}

.hint-text {
  margin: 0;
  color: #91a197;
  font-size: 13px;
  line-height: 1.7;
}

.threshold-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.threshold-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f8fbf8;
}

.threshold-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: #4c6657;
  font-size: 13px;
}

.threshold-head small,
.threshold-item > small {
  color: #92a297;
  font-size: 12px;
}

.threshold-item strong {
  color: #2b5a3e;
  font-size: 17px;
}

.threshold-item strong.unconfigured {
  color: #9aa9a0;
  font-size: 13px;
  font-weight: 400;
}

.data-device {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.data-device span {
  color: #274836;
  font-size: 14px;
}

.data-device small {
  color: #91a197;
  font-size: 12px;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.trend-body {
  min-height: 200px;
}

.detail-body {
  min-height: 190px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid #edf2ee;
}

.detail-eyebrow {
  color: #93a49a;
  font-size: 12px;
}

.detail-head h3 {
  margin: 6px 0 4px;
  color: #214330;
  font-size: 20px;
}

.detail-head p {
  margin: 0;
  color: #6d8275;
  font-size: 13px;
}

@media (max-width: 1100px) {
  .time-range {
    width: 100%;
  }

  .filter-select,
  .device-select,
  .metric-select,
  .granularity-select {
    width: 100%;
  }

  .filter-actions {
    margin-left: 0;
  }
}

@media (max-width: 900px) {
  .latest-grid,
  .threshold-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 860px) {
  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }
}
</style>

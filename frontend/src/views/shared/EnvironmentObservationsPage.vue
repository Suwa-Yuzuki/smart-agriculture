<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-select
            v-model="filters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select wide"
            @change="handleFarmChange"
          >
            <el-option v-for="farm in farmOptions" :key="farm.id" :label="farm.name" :value="farm.id" />
          </el-select>
          <el-select
            v-model="filters.regionId"
            clearable
            filterable
            :disabled="!filters.farmId"
            placeholder="区域"
            class="filter-select wide"
          >
            <el-option
              v-for="region in regionOptions"
              :key="region.id"
              :label="region.displayName || region.name"
              :value="region.id"
            />
          </el-select>
          <el-select
            v-model="filters.metricKey"
            clearable
            placeholder="环境指标"
            class="filter-select"
          >
            <el-option
              v-for="metric in ENV_METRIC_OPTIONS"
              :key="metric.value"
              :label="metric.label"
              :value="metric.value"
            />
          </el-select>
          <el-date-picker
            v-model="filters.dateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="模拟开始日期"
            end-placeholder="模拟结束日期"
            unlink-panels
            class="date-range"
          />
            <el-button type="primary" @click="handleSearch">查询</el-button>
            <el-button @click="handleReset">重置</el-button>
        </div>
        <el-tag type="warning" effect="plain">只读 · 模拟数据</el-tag>
      </div>
      <p class="page-tip">
        环境观测由时间推进引擎按日写入，来源为模拟（simulated），不支持手工新增、修改或清理。受控环境不生成降雨量观测；外部环境不虚构湿度与光照。
      </p>
    </el-card>

    <el-card shadow="never" class="page-card">
      <template #header>
        <div class="card-head">
          <div>
            <strong>环境趋势（模拟）</strong>
            <small>
              按所选农场/区域/指标展示；时间口径以模拟日期为准。
            </small>
          </div>
          <el-tag type="info" effect="plain" size="small">当前指标：{{ envMetricLabel(activeMetric) }}</el-tag>
          <el-button size="small" :loading="trendLoading" @click="loadTrend">刷新趋势</el-button>
        </div>
      </template>
      <EChart v-if="trendOption" :option="trendOption" height="260px" />
      <el-empty v-else description="暂无趋势数据" :image-size="76" />
    </el-card>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>{{ isAdmin ? '全平台环境监测数据' : '我的环境监测数据' }}</strong>
          <small>共 {{ total }} 条观测记录</small>
        </div>
      </div>
      <el-table
        v-loading="loading"
        :data="observations"
        stripe
        empty-text="暂无环境观测数据"
      >
        <el-table-column label="模拟日期" width="110">
          <template #default="{ row }">{{ row.simDate || row.date || '-' }}</template>
        </el-table-column>
        <el-table-column label="农场 / 区域" min-width="190">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ row.farmName || '-' }}</span>
              <small>{{ row.regionDisplayName || row.regionName || '-' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="批次" min-width="130">
          <template #default="{ row }">{{ row.batchNo || row.batchName || row.cropName || '-' }}</template>
        </el-table-column>
        <el-table-column label="指标" width="105">
          <template #default="{ row }">
            {{ envMetricLabel(row.metricKey || row.metric) }}
          </template>
        </el-table-column>
        <el-table-column label="数值" width="130">
          <template #default="{ row }">
            {{ formatNumber(row.value) }} {{ row.unit || envMetricUnit(row.metricKey || row.metric) }}
          </template>
        </el-table-column>
        <el-table-column label="阈值" min-width="140">
          <template #default="{ row }">{{ thresholdText(row) }}</template>
        </el-table-column>
        <el-table-column label="来源场景" min-width="120">
          <template #default="{ row }">{{ climateNameOf(row) }}</template>
        </el-table-column>
        <el-table-column label="触发预警" width="90">
          <template #default="{ row }">
            <el-tag v-if="row.warningTriggered || row.alertTriggered" type="warning" size="small">
              是
            </el-tag>
            <span v-else class="muted">否</span>
          </template>
        </el-table-column>
        <el-table-column label="来源" width="85">
          <template #default>
            <el-tag type="info" size="small" effect="plain">模拟</el-tag>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="loadObservations"
        />
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as environmentObservationsApi from '@/api/environmentObservations'
import EChart from '@/components/EChart.vue'
import { formatNumber, listOf, pageOf } from '@/utils/list'
import { loadClimateOptions, loadFarmOptions, loadRegionOptions } from '@/utils/options'
import {
  ENV_METRIC_OPTIONS,
  envMetricLabel,
  envMetricUnit,
  formatRangeValue,
} from '@/utils/v2'

const route = useRoute()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')

const loading = ref(false)
const observations = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  farmId: null,
  regionId: null,
  metricKey: '',
  dateRange: null,
})
const farmOptions = ref([])
const regionOptions = ref([])
const climateNameMap = ref({})
const trendLoading = ref(false)
const trendData = ref(null)
const activeMetric = computed(() => filters.metricKey || 'temperature')

const trendOption = computed(() => {
  const data = trendData.value
  if (!data) return null
  let labels = []
  let seriesList = []
  if (Array.isArray(data.labels) && data.labels.length > 0) {
    labels = data.labels
    const rawSeries = data.series
    if (Array.isArray(rawSeries)) {
      if (rawSeries.length > 0 && typeof rawSeries[0] === 'number') {
        seriesList = [{ name: envMetricLabel(filters.metricKey) || '数值', data: rawSeries }]
      } else {
        const usableSeries = rawSeries.some((item) => item && item.key === 'avg')
          ? rawSeries.filter((item) => ['avg', 'min', 'max'].includes(item.key))
          : rawSeries
        seriesList = usableSeries.map((item) => ({
          name: item.name || item.label || envMetricLabel(item.metricKey || item.key) || '数值',
          data: Array.isArray(item.data) ? item.data : Array.isArray(item.values) ? item.values : [],
        }))
      }
    } else if (rawSeries && typeof rawSeries === 'object') {
      seriesList = Object.entries(rawSeries).map(([name, values]) => ({
        name: envMetricLabel(name),
        data: Array.isArray(values) ? values : [],
      }))
    }
  } else {
    const points = listOf(data)
    if (points.length > 0) {
      labels = points.map((point) => point.simDate || point.date || point.label || '')
      seriesList = [{ name: envMetricLabel(activeMetric.value) || '数值', data: points.map((point) => point.value ?? point.avgValue ?? null) }]
    }
  }
  if (labels.length === 0 || seriesList.length === 0) return null
  const colors = ['#2f7d4f', '#3f8fb8', '#d79a2b', '#c5533e', '#7a5a24']
  return {
    tooltip: { trigger: 'axis' },
    legend: seriesList.length > 1 ? { top: 0, textStyle: { color: '#5c7164' } } : undefined,
    grid: { left: 54, right: 20, top: 34, bottom: 40 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: labels,
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      name: envMetricUnit(activeMetric.value),
      nameTextStyle: { color: '#7c8f82' },
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: seriesList.map((item, index) => ({
      type: 'line',
      smooth: true,
      showSymbol: labels.length <= 24,
      name: item.name,
      data: item.data,
      lineStyle: { color: colors[index % colors.length], width: 2 },
      itemStyle: { color: colors[index % colors.length] },
    })),
  }
})

function thresholdText(row) {
  const snapshot = row.thresholdSnapshot || row.threshold
  if (snapshot && typeof snapshot === 'object') {
    const min = snapshot.lowerValue ?? snapshot.lower_value ?? snapshot.minValue
    const max = snapshot.upperValue ?? snapshot.upper_value ?? snapshot.maxValue
    if (min !== undefined || max !== undefined) {
      return formatRangeValue(min, max, row.unit || envMetricUnit(row.metricKey || row.metric))
    }
    return snapshot.rawValue || snapshot.raw_value || '-'
  }
  if (snapshot !== undefined && snapshot !== null && snapshot !== '') return String(snapshot)
  const min = row.lowerValue ?? row.lowerLimit ?? row.minValue
  const max = row.upperValue ?? row.upperLimit ?? row.maxValue
  if (min !== undefined || max !== undefined) {
    return formatRangeValue(min, max, row.unit || envMetricUnit(row.metricKey || row.metric))
  }
  return '-'
}

function climateNameOf(row) {
  return (
    row.climateName ||
    row.climateLocationName ||
    climateNameMap.value[row.climateLocationId] ||
    (row.climateLocationId ? `场景#${row.climateLocationId}` : '-')
  )
}

function baseParams() {
  const params = {}
  if (filters.farmId) params.farmId = filters.farmId
  if (filters.regionId) params.regionId = filters.regionId
  if (filters.metricKey) params.metricKey = filters.metricKey
  if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
    params.startDate = filters.dateRange[0]
    params.endDate = filters.dateRange[1]
  }
  return params
}

async function loadObservations() {
  loading.value = true
  try {
    const data = await environmentObservationsApi.listEnvironmentObservations({
      ...baseParams(),
      page: pagination.page,
      pageSize: pagination.pageSize,
    })
    const page = pageOf(data, pagination.page, pagination.pageSize)
    observations.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载环境观测数据失败')
  } finally {
    loading.value = false
  }
}

async function loadTrend() {
  trendLoading.value = true
  try {
    // 后端 trend 要求必须带指标；未选择指标时默认按温度查询，避免 400。
    const params = { ...baseParams(), metricKey: filters.metricKey || 'temperature' }
    const data = await environmentObservationsApi.getEnvironmentObservationTrend(params)
    trendData.value = data
  } catch {
    trendData.value = null
  } finally {
    trendLoading.value = false
  }
}

async function loadRegions() {
  regionOptions.value = []
  if (!filters.farmId) return
  regionOptions.value = await loadRegionOptions(filters.farmId).catch(() => [])
}

function handleFarmChange() {
  filters.regionId = null
  loadRegions()
}

function handleSearch() {
  pagination.page = 1
  loadObservations()
  loadTrend()
}

function handleReset() {
  Object.assign(filters, { farmId: null, regionId: null, metricKey: '', dateRange: null })
  regionOptions.value = []
  pagination.page = 1
  loadObservations()
  loadTrend()
}

function handleSizeChange() {
  pagination.page = 1
  loadObservations()
}

onMounted(async () => {
  const [farms, climates] = await Promise.all([
    loadFarmOptions().catch(() => []),
    loadClimateOptions().catch(() => []),
  ])
  farmOptions.value = farms
  climateNameMap.value = Object.fromEntries(climates.map((climate) => [climate.id, climate.name]))
  await Promise.all([loadObservations(), loadTrend()])
})
</script>

<style scoped>
.page-stack {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.filter-select {
  width: 125px;
}

.filter-select.wide {
  width: 170px;
}

.date-range {
  width: 250px;
}

.page-tip {
  margin: 12px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}

.card-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.card-head small {
  display: block;
  margin-top: 4px;
  color: #91a197;
  font-size: 12px;
}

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

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.muted {
  color: #9aa9a0;
  font-size: 12px;
}

@media (max-width: 900px) {
  .filter-select,
  .filter-select.wide,
  .date-range {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }
}
</style>

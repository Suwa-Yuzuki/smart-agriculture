<template>
  <div class="page-stack">
    <FilterPanel title="观测范围" :filters="filters">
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
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="farm.name"
              :value="farm.id"
            />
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
      <details class="page-tip">
        <summary>环境观测的数据来源</summary>
        环境数据由时间模拟按日写入（只读）。只有已配置对应模拟侦测器时才生成数据：露天区域使用外部气候侦测器，数据计入“环境趋势（模拟）”；设施栽培、人工气候干预、无土栽培等非露天区域需要区域模拟侦测器，数据计入“设施环境”。未配置侦测器时不生成数据。
      </details>
    </FilterPanel>

    <div class="overview-grid">
      <el-card shadow="never" class="page-card">
        <template #header>
          <div class="card-head">
            <div>
              <strong>环境趋势（模拟）</strong>
              <small>
                外部气候（城市）侦测器数据；按所选农场/区域/指标展示，时间口径以模拟日期为准。
              </small>
            </div>
            <div class="card-actions">
              <el-tag type="info" effect="plain" size="small">
                当前指标：{{ envMetricLabel(activeMetric) }}
              </el-tag>
              <el-button size="small" :loading="trendLoading" @click="loadTrend"
                >刷新趋势</el-button
              >
            </div>
          </div>
        </template>
        <EChart v-if="trendOption" :option="trendOption" height="260px" />
        <el-empty
          v-else
          description="暂无趋势数据：请确认已配置外部气候侦测器并开始时间模拟"
          :image-size="76"
        />
      </el-card>

      <el-card shadow="never" class="page-card facility-card">
        <template #header>
          <div class="card-head">
            <div>
              <strong>设施环境</strong>
              <small>非露天区域的区域模拟侦测器最新读数（每个区域取最新模拟日期）。</small>
            </div>
            <el-button size="small" :loading="facilityLoading" @click="loadFacility">
              刷新设施环境
            </el-button>
          </div>
        </template>
        <div v-loading="facilityLoading" class="facility-body">
          <template v-if="facilityRegions.length > 0">
            <div v-for="region in facilityRegions" :key="region.key" class="facility-item">
              <div class="facility-head">
                <div class="cell-stack">
                  <strong>{{ region.farmName || '-' }} / {{ region.regionName || '-' }}</strong>
                  <small>
                    最新模拟日期 {{ region.latestDate || '-' }}
                    <template v-if="region.cropName"> · {{ region.cropName }}</template>
                    <template v-if="region.plantingMethod">
                      · {{ plantingMethodLabel(region.plantingMethod) }}
                    </template>
                  </small>
                </div>
                <el-tag v-if="region.alertTriggered" type="warning" size="small">触发预警</el-tag>
              </div>
              <div class="metric-grid">
                <div v-for="metric in region.metrics" :key="metric.metricKey" class="metric-cell">
                  <span>{{ envMetricLabel(metric.metricKey) }}</span>
                  <strong>
                    {{ formatNumber(metric.value) }}
                    <small>{{ metric.unit || envMetricUnit(metric.metricKey) }}</small>
                  </strong>
                </div>
              </div>
            </div>
          </template>
          <el-empty
            v-else-if="!facilityLoading"
            description="暂无设施环境数据：非露天区域需配置区域模拟侦测器并开始时间模拟后生成"
            :image-size="72"
          />
        </div>
      </el-card>
    </div>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>{{ isAdmin ? '全平台环境监测数据' : '我的环境监测数据' }}</strong>
          <small>
            共 {{ total }} 条观测记录，当前页按“模拟日期 + 农场/区域 + 批次”合并为
            {{ observationGroups.length }} 条摘要
          </small>
        </div>
      </div>
      <el-table
        v-loading="loading"
        :data="observationGroups"
        row-key="key"
        stripe
        empty-text="暂无环境监测数据：未配置侦测器时不生成数据"
      >
        <el-table-column label="模拟日期" width="110">
          <template #default="{ row }">{{ row.simDate || '-' }}</template>
        </el-table-column>
        <el-table-column label="农场 / 区域" min-width="200">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ row.farmName || '-' }}</span>
              <small>{{ regionCellText(row) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="批次" min-width="150">
          <template #default="{ row }">
            <div v-if="row.batchNo || row.batchName" class="cell-stack">
              <span>{{ row.batchNo || row.batchName }}</span>
              <small v-if="row.batchNo && row.batchName">{{ row.batchName }}</small>
            </div>
            <span v-else class="muted">未关联批次</span>
          </template>
        </el-table-column>
        <el-table-column label="来源场景" min-width="120">
          <template #default="{ row }">{{ row.sourceScene }}</template>
        </el-table-column>
        <el-table-column label="触发预警" width="90">
          <template #default="{ row }">
            <el-tag v-if="row.alertTriggered" type="warning" size="small">是</el-tag>
            <span v-else class="muted">否</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">查看详情</el-button>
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

    <el-dialog
      v-model="detailVisible"
      :title="detailGroup ? `环境监测详情 · ${detailGroup.simDate || '-'}` : '环境监测详情'"
      width="760px"
      destroy-on-close
    >
      <template v-if="detailGroup">
        <div class="detail-summary">
          <div>
            <span>模拟日期</span>
            <strong>{{ detailGroup.simDate || '-' }}</strong>
          </div>
          <div>
            <span>农场 / 区域</span>
            <strong>{{ detailGroup.farmName || '-' }} / {{ detailGroup.regionName || '-' }}</strong>
          </div>
          <div>
            <span>批次</span>
            <strong>{{ detailGroup.batchLabel }}</strong>
          </div>
          <div>
            <span>种植方式</span>
            <strong>
              {{
                detailGroup.plantingMethod ? plantingMethodLabel(detailGroup.plantingMethod) : '-'
              }}
            </strong>
          </div>
          <div>
            <span>来源场景</span>
            <strong>{{ detailGroup.sourceScene }}</strong>
          </div>
          <div>
            <span>触发预警</span>
            <el-tag v-if="detailGroup.alertTriggered" type="warning" size="small">是</el-tag>
            <span v-else class="muted">否</span>
          </div>
        </div>
        <el-table
          scrollbar-always-on
          :data="detailGroup.rows"
          size="small"
          border
          empty-text="暂无指标明细"
        >
          <el-table-column label="指标" min-width="95">
            <template #default="{ row }">
              {{ envMetricLabel(row.metricKey || row.metric) }}
            </template>
          </el-table-column>
          <el-table-column label="数值" width="130">
            <template #default="{ row }">
              {{ formatNumber(row.value) }}
              {{ row.unit || envMetricUnit(row.metricKey || row.metric) }}
            </template>
          </el-table-column>
          <el-table-column label="阈值" min-width="150">
            <template #default="{ row }">{{ thresholdText(row) }}</template>
          </el-table-column>
          <el-table-column label="是否触发预警" width="110">
            <template #default="{ row }">
              <el-tag v-if="row.warningTriggered || row.alertTriggered" type="warning" size="small">
                是
              </el-tag>
              <span v-else class="muted">否</span>
            </template>
          </el-table-column>
        </el-table>
        <p class="detail-tip">以上为对应模拟日期、农场/区域与批次的全部指标记录，数据只读。</p>
      </template>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import FilterPanel from '@/components/FilterPanel.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as environmentObservationsApi from '@/api/environmentObservations'
import EChart from '@/components/EChart.vue'
import { formatNumber, listOf, loadAllPages, pageOf } from '@/utils/list'
import { loadClimateOptions, loadFarmOptions, loadRegionOptions } from '@/utils/options'
import {
  ENV_METRIC_OPTIONS,
  envMetricLabel,
  envMetricUnit,
  formatRangeValue,
  plantingMethodLabel,
} from '@/utils/v2'

const route = useRoute()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')

const loading = ref(false)
const observations = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 100 })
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

const facilityLoading = ref(false)
const facilityRows = ref([])
const facilityRegions = computed(() => buildFacilityRegions(facilityRows.value))
const observationGroups = computed(() => groupObservations(observations.value))

const detailVisible = ref(false)
const detailGroup = ref(null)

const METRIC_ORDER = Object.fromEntries(
  ENV_METRIC_OPTIONS.map((option, index) => [option.value, index]),
)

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

function sourceSceneOf(row) {
  const climateName = climateNameOf(row)
  if (climateName && climateName !== '-') return climateName
  if (row.detectorName) return row.detectorName
  if (row.plantingMethod === 'open_field') return '外部气候侦测器'
  if (row.plantingMethod) return '区域模拟侦测器'
  return '-'
}

function metricKeyOf(row) {
  return row.metricKey || row.metric || ''
}

function regionNameOf(row) {
  return row.regionDisplayName || row.regionName || ''
}

function regionCellText(group) {
  const parts = []
  if (group.regionName) parts.push(group.regionName)
  if (group.cropName) parts.push(group.cropName)
  if (group.plantingMethod) parts.push(plantingMethodLabel(group.plantingMethod))
  return parts.join(' · ') || '-'
}

function batchLabelOf(batchNo, batchName) {
  if (batchNo && batchName) return `${batchNo} · ${batchName}`
  return batchNo || batchName || '未关联批次'
}

// 当前页的逐指标观测行按“模拟日期 + 农场/区域 + 批次”合并为摘要行；批次可能为空。
function groupObservations(rows) {
  const groups = new Map()
  rows.forEach((row) => {
    const simDate = row.simDate || row.date || ''
    const batchKey = row.batchId ?? 'none'
    const key = [simDate, row.farmId ?? '', row.regionId ?? regionNameOf(row), batchKey].join('|')
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        simDate,
        farmId: row.farmId ?? null,
        farmName: row.farmName || '',
        regionId: row.regionId ?? null,
        regionName: regionNameOf(row),
        cropName: row.cropName || '',
        cropVariety: row.cropVariety || '',
        batchId: row.batchId ?? null,
        batchNo: row.batchNo || row.batch?.batchNo || '',
        batchName: row.batchName || row.batch?.batchName || '',
        plantingMethod: row.plantingMethod || '',
        sourceScenes: new Set(),
        rows: [],
      })
    }
    const group = groups.get(key)
    group.rows.push(row)
    if (!group.batchNo && (row.batchNo || row.batch?.batchNo)) {
      group.batchNo = row.batchNo || row.batch?.batchNo
    }
    if (!group.batchName && (row.batchName || row.batch?.batchName)) {
      group.batchName = row.batchName || row.batch?.batchName
    }
    if (!group.plantingMethod && row.plantingMethod) group.plantingMethod = row.plantingMethod
    if (!group.cropName && row.cropName) group.cropName = row.cropName
    const scene = sourceSceneOf(row)
    if (scene && scene !== '-') group.sourceScenes.add(scene)
  })
  return Array.from(groups.values())
    .map((group) => ({
      key: group.key,
      simDate: group.simDate,
      farmId: group.farmId,
      farmName: group.farmName,
      regionId: group.regionId,
      regionName: group.regionName,
      cropName: group.cropName,
      cropVariety: group.cropVariety,
      batchId: group.batchId,
      batchNo: group.batchNo,
      batchName: group.batchName,
      batchLabel: batchLabelOf(group.batchNo, group.batchName),
      plantingMethod: group.plantingMethod,
      sourceScene: Array.from(group.sourceScenes).join(' / ') || '-',
      alertTriggered: group.rows.some((row) => Boolean(row.warningTriggered || row.alertTriggered)),
      rows: [...group.rows].sort(
        (a, b) => (METRIC_ORDER[metricKeyOf(a)] ?? 999) - (METRIC_ORDER[metricKeyOf(b)] ?? 999),
      ),
    }))
    .sort((a, b) => String(b.simDate || '').localeCompare(String(a.simDate || '')))
}

// 设施环境按农场/区域分组，每个区域只保留最新 simDate 的全部指标。
function buildFacilityRegions(rows) {
  const map = new Map()
  rows.forEach((row) => {
    const key = `${row.farmId ?? ''}:${row.regionId ?? regionNameOf(row)}`
    const simDate = String(row.simDate || row.date || '')
    let entry = map.get(key)
    if (!entry) {
      entry = {
        key,
        farmName: row.farmName || '',
        regionName: regionNameOf(row),
        cropName: row.cropName || '',
        plantingMethod: row.plantingMethod || '',
        latestDate: simDate,
        latestRows: [],
      }
      map.set(key, entry)
    } else if (simDate > entry.latestDate) {
      entry.latestDate = simDate
      entry.latestRows = []
      entry.plantingMethod = row.plantingMethod || entry.plantingMethod
      entry.cropName = row.cropName || entry.cropName
    }
    if (simDate < entry.latestDate) return
    if (simDate === entry.latestDate) {
      entry.latestRows.push(row)
      entry.plantingMethod = row.plantingMethod || entry.plantingMethod
    }
  })
  return Array.from(map.values()).map((entry) => {
    const byMetric = new Map()
    entry.latestRows.forEach((row) => {
      const metricKey = metricKeyOf(row)
      if (!metricKey) return
      const existing = byMetric.get(metricKey)
      if (!existing || Number(row.id ?? 0) >= Number(existing.id ?? 0)) {
        byMetric.set(metricKey, row)
      }
    })
    const metrics = ENV_METRIC_OPTIONS.map((option) => {
      const row = byMetric.get(option.value)
      if (!row) return null
      return {
        metricKey: option.value,
        value: row.value,
        unit: row.unit || option.unit || '',
        warningTriggered: Boolean(row.warningTriggered || row.alertTriggered),
      }
    }).filter(Boolean)
    return {
      key: entry.key,
      farmName: entry.farmName,
      regionName: entry.regionName,
      cropName: entry.cropName,
      plantingMethod: entry.plantingMethod,
      latestDate: entry.latestDate,
      metrics,
      alertTriggered: entry.latestRows.some((row) =>
        Boolean(row.warningTriggered || row.alertTriggered),
      ),
    }
  })
}

function scopeParams(includeMetric = true) {
  const params = {}
  if (filters.farmId) params.farmId = filters.farmId
  if (filters.regionId) params.regionId = filters.regionId
  if (includeMetric && filters.metricKey) params.metricKey = filters.metricKey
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
      ...scopeParams(),
      page: pagination.page,
      pageSize: pagination.pageSize,
    })
    const page = pageOf(data, pagination.page, pagination.pageSize)
    observations.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载环境监测数据失败')
  } finally {
    loading.value = false
  }
}

async function loadTrend() {
  trendLoading.value = true
  try {
    // 后端 trend 要求必须带指标；未选择指标时默认按温度查询，避免 400。
    // 环境趋势只取外部气候侦测器（露天外部环境）数据。
    const params = {
      ...scopeParams(),
      metricKey: filters.metricKey || 'temperature',
      environmentScope: 'external',
    }
    const data = await environmentObservationsApi.getEnvironmentObservationTrend(params)
    trendData.value = data
  } catch {
    trendData.value = null
  } finally {
    trendLoading.value = false
  }
}

async function loadFacility() {
  facilityLoading.value = true
  try {
    // 设施环境只取非露天区域的区域模拟侦测器数据，忽略指标筛选以展示全部指标。
    const params = {
      ...scopeParams(false),
      environmentScope: 'facility',
      pageSize: 100,
    }
    facilityRows.value = await loadAllPages(
      environmentObservationsApi.listEnvironmentObservations,
      params,
    )
  } catch (error) {
    facilityRows.value = []
    ElMessage.error(error.message || '加载设施环境数据失败')
  } finally {
    facilityLoading.value = false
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
  loadFacility()
}

function handleReset() {
  Object.assign(filters, { farmId: null, regionId: null, metricKey: '', dateRange: null })
  regionOptions.value = []
  pagination.page = 1
  loadObservations()
  loadTrend()
  loadFacility()
}

function handleSizeChange() {
  pagination.page = 1
  loadObservations()
}

function openDetail(group) {
  detailGroup.value = group
  detailVisible.value = true
}

onMounted(async () => {
  const [farms, climates] = await Promise.all([
    loadFarmOptions().catch(() => []),
    loadClimateOptions().catch(() => []),
  ])
  farmOptions.value = farms
  climateNameMap.value = Object.fromEntries(climates.map((climate) => [climate.id, climate.name]))
  await Promise.all([loadObservations(), loadTrend(), loadFacility()])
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

.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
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
  line-height: 1.6;
}

.card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.facility-body {
  display: grid;
  gap: 10px;
  min-height: 160px;
  max-height: 380px;
  overflow-y: auto;
}

.facility-item {
  padding: 12px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f8fbf8;
}

.facility-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.metric-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 9px;
  border: 1px solid #edf3ee;
  border-radius: 8px;
  background: #ffffff;
}

.metric-cell span {
  color: #8a9c91;
  font-size: 11px;
}

.metric-cell strong {
  color: #2b5a3e;
  font-size: 13px;
}

.metric-cell small {
  color: #98a89e;
  font-size: 11px;
  font-weight: 400;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack strong,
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

.detail-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}

.detail-summary > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border: 1px solid #e7efe9;
  border-radius: 9px;
  background: #f7faf7;
}

.detail-summary span {
  color: #8a9c91;
  font-size: 12px;
}

.detail-summary strong {
  color: #2b5a3e;
  font-size: 13px;
}

.detail-tip {
  margin: 12px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.muted {
  color: #9aa9a0;
  font-size: 12px;
}

@media (max-width: 1100px) {
  .overview-grid {
    grid-template-columns: 1fr;
  }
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

  .metric-grid,
  .detail-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

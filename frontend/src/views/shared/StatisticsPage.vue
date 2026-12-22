<template>
  <div class="page-stack">
    <FilterPanel title="统计范围" :filters="filters">
      <div class="toolbar-left">
        <el-date-picker
          v-model="filters.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="统计开始日期"
          end-placeholder="统计结束日期"
          unlink-panels
          class="date-range"
        />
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
          v-model="filters.cropId"
          clearable
          filterable
          placeholder="作物"
          class="filter-select"
        >
          <el-option
            v-for="crop in cropOptions"
            :key="crop.id"
            :label="crop.name"
            :value="crop.id"
          />
        </el-select>
        <el-select
          v-model="filters.batchId"
          clearable
          filterable
          placeholder="批次"
          class="filter-select wide"
        >
          <el-option
            v-for="batch in batchOptions"
            :key="batch.id"
            :label="`${batch.batchNo || '批次#' + batch.id} · ${batch.batchName || batch.name || ''}`"
            :value="batch.id"
          />
        </el-select>
        <el-select
          v-model="filters.climateLocationId"
          clearable
          filterable
          placeholder="气候场景"
          class="filter-select wide"
        >
          <el-option
            v-for="climate in climateOptions"
            :key="climate.id"
            :label="climate.name"
            :value="climate.id"
          />
        </el-select>
        <el-select
          v-if="isAdmin"
          v-model="filters.ownerUserId"
          clearable
          filterable
          placeholder="用户 / 负责人"
          class="filter-select wide"
        >
          <el-option
            v-for="user in userOptions"
            :key="user.id"
            :label="`${user.name}（${user.username}）`"
            :value="user.id"
          />
        </el-select>
        <el-button type="primary" :loading="loading" @click="loadAll">统计</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
      <details class="page-tip">
        <summary>统计口径</summary>
        统计只读取已通过报告回写数据、采收记录及过程数据。风险、预警与模拟产量仅在报告审核通过后可见；产量按采收日期，模拟结果按审核通过日期及运行时间范围，预警按预警日期，农事按作业日期，批次按种植日期。普通用户仅统计本人农场，管理员可统计全平台。
      </details>
    </FilterPanel>

    <el-alert
      v-if="loadError"
      type="error"
      :closable="false"
      show-icon
      title="统计数据加载失败"
      :description="loadError"
    />

    <template v-if="hasData">
      <el-card shadow="never" class="page-card">
        <template #header>
          <div class="card-head">
            <div>
              <strong>基础指标</strong>
              <small>面积单位亩，产量单位 kg；平均亩产 = 总产量 ÷ 采收面积。</small>
            </div>
          </div>
        </template>
        <div class="metric-grid">
          <div v-for="card in baseCards" :key="card.label" class="metric-card">
            <span>{{ card.label }}</span>
            <strong>{{ card.value }}</strong>
            <small v-if="card.hint">{{ card.hint }}</small>
          </div>
        </div>
      </el-card>

      <div class="split-grid">
        <el-card shadow="never" class="page-card">
          <template #header>
            <div class="card-head">
              <div>
                <strong>风险指标</strong>
                <small>仅纳入已通过报告对应运行的预警与批次。</small>
              </div>
            </div>
          </template>
          <div class="metric-grid compact">
            <div v-for="card in riskCards" :key="card.label" class="metric-card">
              <span>{{ card.label }}</span>
              <strong :class="{ danger: card.danger }">{{ card.value }}</strong>
            </div>
          </div>
        </el-card>

        <el-card shadow="never" class="page-card">
          <template #header>
            <div class="card-head">
              <div>
                <strong>过程指标</strong>
                <small>报告通过率 = 已通过 ÷（已通过 + 已驳回 + 已作废）。</small>
              </div>
            </div>
          </template>
          <div class="metric-grid compact">
            <div v-for="card in processCards" :key="card.label" class="metric-card">
              <span>{{ card.label }}</span>
              <strong>{{ card.value }}</strong>
            </div>
          </div>
        </el-card>
      </div>

      <el-card shadow="never" class="page-card">
        <template #header>
          <div class="card-head">
            <div>
              <strong>趋势</strong>
              <small>按当前筛选条件展示；无数据时显示空状态。</small>
            </div>
            <el-radio-group v-model="trendGroupBy" size="small" @change="loadTrend">
              <el-radio-button value="day">按日</el-radio-button>
              <el-radio-button value="week">按周</el-radio-button>
              <el-radio-button value="month">按月</el-radio-button>
              <el-radio-button value="season">按季</el-radio-button>
            </el-radio-group>
          </div>
        </template>
        <div v-loading="trendLoading">
          <EChart v-if="trendOption" :option="trendOption" height="300px" />
          <el-empty v-else description="暂无趋势数据" :image-size="80" />
        </div>
      </el-card>

      <el-card shadow="never" class="page-card">
        <template #header>
          <div class="card-head">
            <div>
              <strong>分组明细</strong>
              <small>共 {{ breakdownTotal }} 条分组记录，可切换分组维度。</small>
            </div>
            <el-select
              v-model="breakdownDimension"
              size="small"
              style="width: 150px"
              @change="loadBreakdown"
            >
              <el-option label="按农场" value="farm" />
              <el-option label="按作物" value="crop" />
              <el-option label="按区域" value="region" />
              <el-option label="按气候场景" value="climate" />
              <el-option label="按用户" value="user" />
            </el-select>
          </div>
        </template>
        <el-table
          scrollbar-always-on
          v-loading="breakdownLoading"
          :data="breakdownList"
          stripe
          empty-text="暂无分组明细"
        >
          <el-table-column
            v-for="column in breakdownColumns"
            :key="column.key"
            :label="column.label"
            :min-width="column.width"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{
              formatBreakdownCell(row[column.key], column.key)
            }}</template>
          </el-table-column>
        </el-table>
      </el-card>
    </template>

    <el-card v-else-if="!loading" shadow="never" class="page-card">
      <el-empty
        description="暂无统计数据：统计仅包含已通过报告、采收记录及过程数据，审核通过后将自动可见"
        :image-size="96"
      />
    </el-card>
  </div>
</template>

<script setup>
import FilterPanel from '@/components/FilterPanel.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as statisticsApi from '@/api/statistics'
import EChart from '@/components/EChart.vue'
import { formatNumber, listOf } from '@/utils/list'
import {
  loadBatchOptions,
  loadClimateOptions,
  loadCropOptions,
  loadFarmOptions,
  loadRegionOptions,
  loadUserOptions,
} from '@/utils/options'

const route = useRoute()
const isAdmin = computed(() => (route.meta.portal || 'user') === 'admin')

const loading = ref(false)
const loadError = ref('')
const hasData = ref(false)
const overview = ref(null)
const trendData = ref(null)
const trendLoading = ref(false)
const trendGroupBy = ref('month')
const breakdownList = ref([])
const breakdownTotal = ref(0)
const breakdownLoading = ref(false)
const breakdownDimension = ref('farm')

const filters = reactive({
  dateRange: null,
  farmId: null,
  regionId: null,
  cropId: null,
  batchId: null,
  climateLocationId: null,
  ownerUserId: null,
})
const farmOptions = ref([])
const regionOptions = ref([])
const cropOptions = ref([])
const batchOptions = ref([])
const climateOptions = ref([])
const userOptions = ref([])

const base = computed(() => overview.value?.base || {})
const risk = computed(() => overview.value?.risk || {})
const process = computed(() => overview.value?.process || {})

function formatPercent(value) {
  if (value === null || value === undefined || value === '') return '-'
  const num = Number(value)
  if (!Number.isFinite(num)) return '-'
  // 统计接口的比率字段为 0-1 的小数（如 0.5 表示 50%）。
  const percent = num * 100
  return `${Number.isInteger(percent) ? percent : Number(percent.toFixed(2))}%`
}

function valueOrZero(value) {
  return value === null || value === undefined ? 0 : value
}

const baseCards = computed(() => [
  { label: '农场总面积（亩）', value: formatNumber(base.value.totalFarmArea) },
  { label: '区域面积合计（亩）', value: formatNumber(base.value.totalRegionArea) },
  { label: '总产量（kg）', value: formatNumber(base.value.totalYield) },
  { label: '采收面积（亩）', value: formatNumber(base.value.harvestArea) },
  { label: '平均亩产（kg/亩）', value: formatNumber(base.value.averageYieldPerMu) },
  { label: '预计产量（kg）', value: formatNumber(base.value.expectedYield) },
  { label: '调整/模拟产量（kg）', value: formatNumber(base.value.adjustedYield) },
  { label: '实际产量（kg）', value: formatNumber(base.value.actualYield) },
  {
    label: '损耗率',
    value: formatPercent(base.value.lossRate),
    hint: '（预计总产量 − 实际/调整总产量）÷ 预计总产量',
  },
])

const riskCards = computed(() => [
  { label: '预警总数', value: valueOrZero(risk.value.warningCount) },
  { label: '已处理', value: valueOrZero(risk.value.handledCount) },
  { label: '未处理', value: valueOrZero(risk.value.unhandledCount), danger: risk.value.unhandledCount > 0 },
  { label: '待处理', value: valueOrZero(risk.value.pendingCount), danger: risk.value.pendingCount > 0 },
  { label: '催办次数', value: valueOrZero(risk.value.reminderCount) },
  { label: '受灾/减产批次', value: valueOrZero(risk.value.affectedBatchCount) },
  { label: '减产幅度（kg）', value: formatNumber(valueOrZero(risk.value.reductionYield)) },
])

const processCards = computed(() => [
  { label: '批次数量', value: valueOrZero(process.value.batchCount) },
  { label: '农事记录总数', value: valueOrZero(process.value.farmingTotal) },
  { label: '已完成农事', value: valueOrZero(process.value.farmingDone) },
  { label: '计划中农事', value: valueOrZero(process.value.farmingPlanned) },
  { label: '农事完成率', value: formatPercent(process.value.farmingCompletionRate) },
  { label: '报告数量', value: valueOrZero(process.value.reportCount) },
  { label: '已提交报告', value: valueOrZero(process.value.reportSubmittedCount) },
  { label: '已通过报告', value: valueOrZero(process.value.approvedReportCount) },
  { label: '报告通过率', value: formatPercent(process.value.reportPassRate) },
])

function buildParams() {
  const params = {}
  if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
    params.startDate = filters.dateRange[0]
    params.endDate = filters.dateRange[1]
  }
  if (filters.farmId) params.farmId = filters.farmId
  if (filters.regionId) params.regionId = filters.regionId
  if (filters.cropId) params.cropId = filters.cropId
  if (filters.batchId) params.batchId = filters.batchId
  if (filters.climateLocationId) params.climateLocationId = filters.climateLocationId
  if (filters.ownerUserId) {
    params.ownerUserId = filters.ownerUserId
    params.userId = filters.ownerUserId
  }
  return params
}

const trendOption = computed(() => {
  const data = trendData.value
  if (!data) return null
  const labels = Array.isArray(data.labels) ? data.labels : []
  if (labels.length === 0) return null
  const raw = data.series
  let seriesList = []
  if (Array.isArray(raw)) {
    if (raw.length > 0 && typeof raw[0] === 'number') {
      seriesList = [{ name: '数值', data: raw }]
    } else if (raw.length > 0 && Array.isArray(raw[0])) {
      seriesList = raw.map((values, index) => ({ name: `系列${index + 1}`, data: values }))
    } else {
      seriesList = raw.map((item) => ({
        name: item.name || item.label || '数值',
        data: Array.isArray(item.data) ? item.data : Array.isArray(item.values) ? item.values : [],
      }))
    }
  } else if (raw && typeof raw === 'object') {
    seriesList = Object.entries(raw).map(([name, values]) => ({
      name,
      data: Array.isArray(values) ? values : [],
    }))
  }
  if (seriesList.length === 0) return null
  const colors = ['#2f7d4f', '#3f8fb8', '#d79a2b', '#c5533e', '#7a5a24']
  return {
    tooltip: { trigger: 'axis' },
    legend: seriesList.length > 1 ? { top: 0, textStyle: { color: '#5c7164' } } : undefined,
    grid: { left: 56, right: 20, top: 36, bottom: 42 },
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
      showSymbol: labels.length <= 24,
      name: item.name,
      data: item.data,
      lineStyle: { color: colors[index % colors.length], width: 2 },
      itemStyle: { color: colors[index % colors.length] },
      areaStyle: seriesList.length === 1 ? { color: colors[0], opacity: 0.08 } : undefined,
    })),
  }
})

const COLUMN_LABELS = {
  name: '名称',
  label: '名称',
  dimension: '维度',
  dimensionLabel: '维度',
  key: '维度',
  farmName: '农场',
  cropName: '作物',
  regionName: '区域',
  batchNo: '批次',
  userName: '用户',
  ownerName: '用户/负责人',
  username: '用户名',
  realName: '姓名',
  farmArea: '农场面积(亩)',
  regionArea: '区域面积(亩)',
  harvestCount: '采收记录数',
  simulationBatchCount: '模拟批次数',
  adjustedBatchCount: '已调整批次数',
  reviewedReportCount: '已审核报告数',
  climateLocationName: '气候场景',
  month: '月份',
  date: '日期',
  period: '周期',
  totalYield: '总产量(kg)',
  yield: '产量(kg)',
  harvestYield: '采收产量(kg)',
  averageYieldPerMu: '平均亩产(kg/亩)',
  expectedYield: '预计产量(kg)',
  adjustedYield: '调整产量(kg)',
  actualYield: '实际产量(kg)',
  harvestArea: '采收面积(亩)',
  totalArea: '总面积(亩)',
  totalFarmArea: '农场总面积(亩)',
  totalRegionArea: '区域面积(亩)',
  lossRate: '损耗率',
  warningCount: '预警数',
  handledCount: '已处理',
  unhandledCount: '未处理',
  pendingCount: '待处理',
  reminderCount: '催办次数',
  affectedBatchCount: '受灾批次',
  reductionYield: '减产幅度(kg)',
  batchCount: '批次数',
  regionCount: '区域数',
  farmCount: '农场数',
  reportCount: '报告数',
  reportSubmittedCount: '已提交报告',
  reportPassRate: '报告通过率',
  approvedReportCount: '已通过报告',
  farmingTotal: '农事总数',
  farmingDone: '已完成农事',
  farmingPlanned: '计划农事',
  farmingCompletionRate: '农事完成率',
  userCount: '用户数',
}

const breakdownColumns = computed(() => {
  const rows = breakdownList.value
  if (rows.length === 0) return []
  const keys = []
  for (const row of rows.slice(0, 20)) {
    if (!row || typeof row !== 'object') continue
    for (const key of Object.keys(row)) {
      if (keys.includes(key)) continue
      if (['id', 'farmId', 'cropId', 'regionId', 'batchId', 'ownerUserId', 'userId'].includes(key)) continue
      const value = row[key]
      if (value !== null && typeof value === 'object') continue
      keys.push(key)
    }
  }
  const prioritized = keys
    .filter((key) => ['name', 'label', 'dimension', 'dimensionLabel', 'key', 'farmName', 'cropName', 'regionName', 'batchNo', 'userName', 'ownerName', 'month', 'date', 'period'].includes(key))
    .concat(keys.filter((key) => !['name', 'label', 'dimension', 'dimensionLabel', 'key', 'farmName', 'cropName', 'regionName', 'batchNo', 'userName', 'ownerName', 'month', 'date', 'period'].includes(key)))
    .slice(0, 10)
  return prioritized.map((key) => ({
    key,
    label: COLUMN_LABELS[key] || key,
    width: 130,
  }))
})

function formatBreakdownCell(value, key) {
  if (value === null || value === undefined || value === '') return '-'
  if (typeof value === 'boolean') return value ? '是' : '否'
  if (key.endsWith('Rate') || key.endsWith('Pct')) return formatPercent(value)
  if (typeof value === 'number') return formatNumber(value)
  const num = Number(value)
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(num) && /^\d+(\.\d+)?$/.test(value)) {
    return formatNumber(num)
  }
  return String(value)
}

async function loadOverview() {
  loading.value = true
  loadError.value = ''
  try {
    const data = await statisticsApi.getStatisticsOverview(buildParams())
    overview.value = data || {}
    const hasBase = overview.value.base && Object.keys(overview.value.base).length > 0
    const hasRisk = overview.value.risk && Object.keys(overview.value.risk).length > 0
    const hasProcess = overview.value.process && Object.keys(overview.value.process).length > 0
    hasData.value =
      overview.value.hasData !== undefined
        ? Boolean(overview.value.hasData) || (hasBase && hasRisk && hasProcess)
        : Boolean(hasBase || hasRisk || hasProcess)
    if (overview.value.hasData === false) hasData.value = false
  } catch (error) {
    loadError.value = error.message || '加载统计概览失败'
    hasData.value = false
  } finally {
    loading.value = false
  }
}

async function loadTrend() {
  trendLoading.value = true
  try {
    const data = await statisticsApi.getStatisticsTrend({
      ...buildParams(),
      groupBy: trendGroupBy.value,
    })
    trendData.value = data?.hasData === false ? null : data
  } catch {
    trendData.value = null
  } finally {
    trendLoading.value = false
  }
}

async function loadBreakdown() {
  breakdownLoading.value = true
  try {
    const data = await statisticsApi.getStatisticsBreakdown({
      ...buildParams(),
      dimension: breakdownDimension.value,
    })
    breakdownList.value = listOf(data)
    breakdownTotal.value = Number(data?.total ?? breakdownList.value.length ?? 0)
  } catch (error) {
    ElMessage.error(error.message || '加载分组明细失败')
    breakdownList.value = []
    breakdownTotal.value = 0
  } finally {
    breakdownLoading.value = false
  }
}

async function loadAll() {
  await loadOverview()
  await Promise.all([loadTrend(), loadBreakdown()])
}

async function loadOptions() {
  const [farms, crops, climates, users, batches] = await Promise.all([
    loadFarmOptions().catch(() => []),
    loadCropOptions().catch(() => []),
    loadClimateOptions().catch(() => []),
    isAdmin.value ? loadUserOptions().catch(() => []) : Promise.resolve([]),
    loadBatchOptions().catch(() => []),
  ])
  farmOptions.value = farms
  cropOptions.value = crops
  climateOptions.value = climates
  userOptions.value = users
  batchOptions.value = batches
}

async function loadRegions() {
  regionOptions.value = []
  if (!filters.farmId) return
  regionOptions.value = await loadRegionOptions(filters.farmId).catch(() => [])
}

async function handleFarmChange() {
  filters.regionId = null
  await loadRegions()
}

function handleReset() {
  Object.assign(filters, {
    dateRange: null,
    farmId: null,
    regionId: null,
    cropId: null,
    batchId: null,
    climateLocationId: null,
    ownerUserId: null,
  })
  regionOptions.value = []
  loadAll()
}

onMounted(async () => {
  const farmId = route.query.farmId ? Number(route.query.farmId) : null
  if (farmId) filters.farmId = farmId
  await loadOptions()
  if (filters.farmId) await loadRegions()
  await loadAll()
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

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.filter-select {
  width: 120px;
}

.filter-select.wide {
  width: 165px;
}

.date-range {
  width: 250px;
}

.scope-alert {
  margin-top: 14px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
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

.metric-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}

.metric-grid.compact {
  grid-template-columns: repeat(auto-fit, minmax(125px, 1fr));
}

.metric-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 13px 15px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #f9fcfa;
}

.metric-card span {
  color: #7f9587;
  font-size: 12px;
}

.metric-card strong {
  color: #284c39;
  font-size: 21px;
  line-height: 1.2;
}

.metric-card strong.danger {
  color: #c5533e;
}

.metric-card small {
  color: #98a89e;
  font-size: 11px;
  line-height: 1.5;
}

.split-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

@media (max-width: 1100px) {
  .split-grid {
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
}
</style>

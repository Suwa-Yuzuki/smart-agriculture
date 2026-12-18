<template>
  <div class="statistics-panel">
    <el-tabs v-model="activeTab" class="stats-tabs">
      <el-tab-pane label="环境趋势" name="environment">
        <div class="filter-row">
          <el-select
            v-model="environmentFilters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select"
            @change="handleEnvironmentFarmChange"
          >
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="farm.name"
              :value="farm.id"
            />
          </el-select>
          <el-select
            v-model="environmentFilters.areaId"
            :disabled="!environmentFilters.farmId"
            clearable
            filterable
            placeholder="区域"
            class="filter-select"
          >
            <el-option
              v-for="area in environmentAreaOptions"
              :key="area.id"
              :label="area.name"
              :value="area.id"
            />
          </el-select>
          <el-select v-model="environmentFilters.metric" placeholder="指标" class="metric-select">
            <el-option
              v-for="option in metricOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="environmentFilters.granularity"
            placeholder="聚合粒度"
            class="metric-select"
          >
            <el-option
              v-for="option in granularityOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-date-picker
            v-model="environmentFilters.timeRange"
            type="datetimerange"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm"
            range-separator="至"
            start-placeholder="开始时间"
            end-placeholder="结束时间"
            unlink-panels
            class="time-range"
          />
          <el-button type="primary" @click="loadEnvironment">查询</el-button>
          <el-button @click="resetEnvironment">重置</el-button>
        </div>
        <p class="stats-note">
          数据来源：environment_data；按服务器本地时间小时或天聚合，均值和样本数由后端 SQL 计算。
        </p>
        <div v-loading="environmentLoading" class="result-block">
          <template v-if="environmentResult">
            <div class="result-head">
              <strong>{{ metricLabel(environmentResult.metric) }}平均趋势</strong>
              <small v-if="environmentSummary.sampleCount > 0">
                {{ environmentResult.startTime }} 至 {{ environmentResult.endTime }} ·
                {{ environmentSummary.bucketCount }} 个时间桶 ·
                {{ environmentSummary.sampleCount }} 条样本
              </small>
            </div>
            <EChart
              v-if="environmentResult.list.length > 0"
              :option="environmentOption"
              height="330px"
            />
            <el-empty v-else description="暂无环境趋势数据" :image-size="90" />
          </template>
          <el-empty v-else description="请选择条件查询环境趋势" :image-size="90" />
        </div>
      </el-tab-pane>

      <el-tab-pane label="预警统计" name="warnings">
        <div class="filter-row">
          <el-select
            v-model="warningFilters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select"
            @change="handleWarningFarmChange"
          >
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="farm.name"
              :value="farm.id"
            />
          </el-select>
          <el-select
            v-model="warningFilters.areaId"
            :disabled="!warningFilters.farmId"
            clearable
            filterable
            placeholder="区域"
            class="filter-select"
          >
            <el-option
              v-for="area in warningAreaOptions"
              :key="area.id"
              :label="area.name"
              :value="area.id"
            />
          </el-select>
          <el-select
            v-model="warningFilters.metric"
            clearable
            placeholder="指标"
            class="metric-select"
          >
            <el-option
              v-for="option in metricOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="warningFilters.direction"
            clearable
            placeholder="异常方向"
            class="metric-select"
          >
            <el-option
              v-for="option in directionOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="warningFilters.status"
            clearable
            placeholder="状态"
            class="metric-select"
          >
            <el-option
              v-for="option in warningStatusOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="warningFilters.granularity"
            placeholder="聚合粒度"
            class="metric-select"
          >
            <el-option
              v-for="option in granularityOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-date-picker
            v-model="warningFilters.timeRange"
            type="datetimerange"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm"
            range-separator="至"
            start-placeholder="开始时间"
            end-placeholder="结束时间"
            unlink-panels
            class="time-range"
          />
          <el-button type="primary" @click="loadWarnings">查询</el-button>
          <el-button @click="resetWarnings">重置</el-button>
        </div>
        <p class="stats-note">
          预警数量按 warning_records 记录数统计，触发次数为 trigger_count 合计；二者分别展示。
        </p>
        <div v-loading="warningLoading" class="result-block">
          <template v-if="warningResult">
            <div class="stat-cards">
              <div class="stat-card">
                <span>预警条数</span>
                <strong>{{ warningResult.summary.warningCount }}</strong>
              </div>
              <div class="stat-card">
                <span>触发次数合计</span>
                <strong>{{ warningResult.summary.totalTriggerCount }}</strong>
              </div>
              <div class="stat-card">
                <span>待处理</span>
                <strong>{{ warningResult.summary.pendingCount }}</strong>
              </div>
              <div class="stat-card">
                <span>已处理</span>
                <strong>{{ warningResult.summary.handledCount }}</strong>
              </div>
            </div>
            <div class="result-head">
              <strong>预警变化趋势</strong>
              <small>按首次触发时间聚合</small>
            </div>
            <EChart v-if="warningResult.trend.length > 0" :option="warningOption" height="300px" />
            <el-empty v-else description="暂无预警趋势数据" :image-size="90" />
            <div class="breakdown-grid">
              <div class="breakdown-card">
                <strong>按指标</strong>
                <div v-if="warningResult.byMetric.length > 0" class="breakdown-list">
                  <div v-for="item in warningResult.byMetric" :key="item.metric">
                    <span>{{ metricLabel(item.metric) }}</span>
                    <small>{{ item.warningCount }} 条 / 触发 {{ item.totalTriggerCount }} 次</small>
                  </div>
                </div>
                <span v-else class="empty-inline">暂无数据</span>
              </div>
              <div class="breakdown-card">
                <strong>按异常方向</strong>
                <div v-if="warningResult.byDirection.length > 0" class="breakdown-list">
                  <div v-for="item in warningResult.byDirection" :key="item.direction">
                    <span>{{ warningDirectionLabel(item.direction) }}</span>
                    <small>{{ item.warningCount }} 条 / 触发 {{ item.totalTriggerCount }} 次</small>
                  </div>
                </div>
                <span v-else class="empty-inline">暂无数据</span>
              </div>
              <div class="breakdown-card">
                <strong>按处理状态</strong>
                <div v-if="warningResult.byStatus.length > 0" class="breakdown-list">
                  <div v-for="item in warningResult.byStatus" :key="item.status">
                    <span>{{ warningStatusLabel(item.status) }}</span>
                    <small>{{ item.warningCount }} 条 / 触发 {{ item.totalTriggerCount }} 次</small>
                  </div>
                </div>
                <span v-else class="empty-inline">暂无数据</span>
              </div>
            </div>
          </template>
          <el-empty v-else description="请选择条件查询预警统计" :image-size="90" />
        </div>
      </el-tab-pane>

      <el-tab-pane label="种植面积" name="planting">
        <div class="filter-row">
          <el-select
            v-model="plantingFilters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select"
          >
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="farm.name"
              :value="farm.id"
            />
          </el-select>
          <el-select
            v-model="plantingFilters.cropId"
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
          <el-date-picker
            v-model="plantingFilters.dateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="种植开始日期"
            end-placeholder="种植结束日期"
            unlink-panels
            class="date-range"
          />
          <el-button type="primary" @click="loadPlantingArea">查询</el-button>
          <el-button @click="resetPlantingArea">重置</el-button>
        </div>
        <p class="stats-note">
          数据来源：种植批次 planting_batches.area，按 planting_date 汇总，不使用种植计划面积。
        </p>
        <div v-loading="plantingLoading" class="result-block">
          <template v-if="plantingResult">
            <div class="stat-cards">
              <div class="stat-card">
                <span>种植批次面积汇总</span>
                <strong>{{ plantingResult.summary.totalArea }} 亩</strong>
              </div>
              <div class="stat-card">
                <span>种植批次数</span>
                <strong>{{ plantingResult.summary.batchCount }}</strong>
              </div>
            </div>
            <div class="result-head">
              <strong>种植面积对比</strong>
              <el-radio-group v-model="plantingGroup" size="small">
                <el-radio-button value="crop">按作物</el-radio-button>
                <el-radio-button value="farm">按农场</el-radio-button>
              </el-radio-group>
            </div>
            <EChart v-if="plantingRows.length > 0" :option="plantingOption" height="300px" />
            <el-empty v-else description="暂无种植面积数据" :image-size="90" />
            <el-table :data="plantingResult.list" stripe empty-text="暂无明细" class="stats-table">
              <el-table-column prop="cropName" label="作物" min-width="140" />
              <el-table-column prop="farmName" label="农场" min-width="160" />
              <el-table-column label="批次面积汇总" width="140">
                <template #default="{ row }">{{ row.totalArea }} 亩</template>
              </el-table-column>
              <el-table-column prop="batchCount" label="批次数" width="100" />
            </el-table>
          </template>
          <el-empty v-else description="请选择条件查询种植面积" :image-size="90" />
        </div>
      </el-tab-pane>

      <el-tab-pane label="产量分析" name="yield">
        <div class="filter-row">
          <el-select
            v-model="yieldFilters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select"
          >
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="farm.name"
              :value="farm.id"
            />
          </el-select>
          <el-select
            v-model="yieldFilters.cropId"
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
          <el-date-picker
            v-model="yieldFilters.dateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="采收开始日期"
            end-placeholder="采收结束日期"
            unlink-panels
            class="date-range"
          />
          <el-button type="primary" @click="loadYield">查询</el-button>
          <el-button @click="resetYield">重置</el-button>
        </div>
        <p class="stats-note">
          数据来源：采收记录 harvest_records 与种植批次；平均亩产 = 总产量 ÷
          采收面积合计，采收面积合计为 0 时显示无数据。
        </p>
        <div v-loading="yieldLoading" class="result-block">
          <template v-if="yieldResult">
            <div class="stat-cards">
              <div class="stat-card">
                <span>总产量</span>
                <strong>{{ yieldResult.summary.totalYield }} kg</strong>
              </div>
              <div class="stat-card">
                <span>采收面积合计</span>
                <strong>{{ yieldResult.summary.totalHarvestArea }} 亩</strong>
              </div>
              <div class="stat-card">
                <span>平均亩产</span>
                <strong>
                  {{
                    yieldResult.summary.averageYield === null
                      ? '无数据'
                      : `${Number(yieldResult.summary.averageYield).toFixed(2)} kg/亩`
                  }}
                </strong>
              </div>
            </div>
            <div class="result-head">
              <strong>产量对比</strong>
              <el-radio-group v-model="yieldGroup" size="small">
                <el-radio-button value="crop">按作物</el-radio-button>
                <el-radio-button value="farm">按农场</el-radio-button>
              </el-radio-group>
            </div>
            <EChart v-if="yieldRows.length > 0" :option="yieldOption" height="300px" />
            <el-empty v-else description="暂无产量数据" :image-size="90" />
            <el-table :data="yieldResult.list" stripe empty-text="暂无明细" class="stats-table">
              <el-table-column prop="cropName" label="作物" min-width="140" />
              <el-table-column prop="farmName" label="农场" min-width="160" />
              <el-table-column label="总产量" width="120">
                <template #default="{ row }">{{ row.totalYield }} kg</template>
              </el-table-column>
              <el-table-column label="采收面积合计" width="140">
                <template #default="{ row }">{{ row.totalHarvestArea }} 亩</template>
              </el-table-column>
              <el-table-column label="平均亩产" width="130">
                <template #default="{ row }">
                  {{
                    row.averageYield === null
                      ? '无数据'
                      : `${Number(row.averageYield).toFixed(2)} kg/亩`
                  }}
                </template>
              </el-table-column>
            </el-table>
          </template>
          <el-empty v-else description="请选择条件查询产量" :image-size="90" />
        </div>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import * as statisticsApi from '@/api/statistics'
import EChart from '@/components/EChart.vue'
import {
  GRANULARITY_OPTIONS,
  METRIC_OPTIONS,
  WARNING_DIRECTION_OPTIONS,
  WARNING_STATUS_OPTIONS,
  metricColor,
  metricLabel,
  warningDirectionLabel,
  warningStatusLabel,
} from '@/utils/monitoring'
import { loadAllAreaOptions } from '@/utils/monitoringOptions'
import { loadCropOptions, loadFarmOptions } from '@/utils/plantingOptions'
import { getLastDateRange, getLastDateTimeRange } from '@/utils/time'

const activeTab = ref('environment')
const metricOptions = METRIC_OPTIONS
const granularityOptions = GRANULARITY_OPTIONS
const directionOptions = WARNING_DIRECTION_OPTIONS
const warningStatusOptions = WARNING_STATUS_OPTIONS

const farmOptions = ref([])
const cropOptions = ref([])
const areaOptions = ref([])

const environmentFilters = reactive({
  farmId: null,
  areaId: null,
  metric: 'temperature',
  granularity: 'hour',
  timeRange: getLastDateTimeRange(24),
})
const environmentLoading = ref(false)
const environmentResult = ref(null)

const warningFilters = reactive({
  farmId: null,
  areaId: null,
  metric: '',
  direction: '',
  status: '',
  granularity: 'day',
  timeRange: getLastDateTimeRange(168),
})
const warningLoading = ref(false)
const warningResult = ref(null)

const plantingFilters = reactive({
  farmId: null,
  cropId: null,
  dateRange: getLastDateRange(90),
})
const plantingLoading = ref(false)
const plantingResult = ref(null)
const plantingGroup = ref('crop')

const yieldFilters = reactive({
  farmId: null,
  cropId: null,
  dateRange: getLastDateRange(90),
})
const yieldLoading = ref(false)
const yieldResult = ref(null)
const yieldGroup = ref('crop')

const environmentAreaOptions = computed(() =>
  areaOptions.value.filter((area) => area.farmId === environmentFilters.farmId),
)
const warningAreaOptions = computed(() =>
  areaOptions.value.filter((area) => area.farmId === warningFilters.farmId),
)
const environmentSummary = computed(() => {
  const list = environmentResult.value?.list || []
  return {
    bucketCount: list.length,
    sampleCount: list.reduce((sum, item) => sum + Number(item.sampleCount || 0), 0),
  }
})
const plantingRows = computed(() =>
  plantingGroup.value === 'crop'
    ? plantingResult.value?.byCrop || []
    : plantingResult.value?.byFarm || [],
)
const yieldRows = computed(() =>
  yieldGroup.value === 'crop' ? yieldResult.value?.byCrop || [] : yieldResult.value?.byFarm || [],
)

function formatBucket(bucket, granularity) {
  if (!bucket) return ''
  return granularity === 'hour'
    ? `${bucket.slice(5, 10)} ${bucket.slice(11, 16)}`
    : bucket.slice(0, 10)
}

function timeParams(range) {
  if (!Array.isArray(range) || range.length !== 2) return {}
  return { startTime: range[0], endTime: range[1] }
}

function dateParams(range) {
  if (!Array.isArray(range) || range.length !== 2) return {}
  return { startDate: range[0], endDate: range[1] }
}

const environmentOption = computed(() => {
  if (!environmentResult.value) return {}
  const list = environmentResult.value.list
  const color = metricColor(environmentResult.value.metric)
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 58, right: 22, top: 30, bottom: 50 },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: list.map((item) => formatBucket(item.bucket, environmentResult.value.granularity)),
      axisLabel: { color: '#7c8f82', fontSize: 11, rotate: list.length > 12 ? 35 : 0 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      name: environmentResult.value.unit,
      nameTextStyle: { color: '#7c8f82' },
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: [
      {
        name: '平均值',
        type: 'line',
        smooth: true,
        data: list.map((item) => item.avgValue),
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: { color, opacity: 0.1 },
      },
    ],
  }
})

const warningOption = computed(() => {
  if (!warningResult.value) return {}
  const list = warningResult.value.trend || []
  return {
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['预警条数', '触发次数'],
      top: 0,
      textStyle: { color: '#667b6e', fontSize: 12 },
    },
    grid: { left: 50, right: 22, top: 42, bottom: 48 },
    xAxis: {
      type: 'category',
      data: list.map((item) => formatBucket(item.bucket, warningResult.value.granularity)),
      axisLabel: { color: '#7c8f82', fontSize: 11, rotate: list.length > 12 ? 35 : 0 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: [
      {
        name: '预警条数',
        type: 'bar',
        barMaxWidth: 22,
        data: list.map((item) => item.warningCount),
        itemStyle: { color: '#d86a55', borderRadius: [4, 4, 0, 0] },
      },
      {
        name: '触发次数',
        type: 'bar',
        barMaxWidth: 22,
        data: list.map((item) => item.totalTriggerCount),
        itemStyle: { color: '#3f8fb8', borderRadius: [4, 4, 0, 0] },
      },
    ],
  }
})

function buildBarOption(rows, group) {
  const list = rows || []
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 52, right: 22, top: 28, bottom: 56 },
    xAxis: {
      type: 'category',
      data: list.map((item) => (group === 'crop' ? item.cropName : item.farmName)),
      axisLabel: { color: '#7c8f82', fontSize: 11, rotate: list.length > 6 ? 28 : 0 },
      axisLine: { lineStyle: { color: '#dce7df' } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { color: '#7c8f82', fontSize: 11 },
      splitLine: { lineStyle: { color: '#edf2ee' } },
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 36,
        data: list.map((item) => item.totalArea ?? item.totalYield ?? 0),
        itemStyle: { color: '#3f8b5f', borderRadius: [4, 4, 0, 0] },
      },
    ],
  }
}

const plantingOption = computed(() => buildBarOption(plantingRows.value, plantingGroup.value))
const yieldOption = computed(() => buildBarOption(yieldRows.value, yieldGroup.value))

async function loadOptions() {
  try {
    const [farms, crops] = await Promise.all([loadFarmOptions(), loadCropOptions()])
    farmOptions.value = farms
    cropOptions.value = crops
    areaOptions.value = await loadAllAreaOptions(farms.map((farm) => farm.id))
  } catch (error) {
    ElMessage.error(error.message || '加载统计筛选项失败')
  }
}

async function loadEnvironment() {
  environmentLoading.value = true
  try {
    const data = await statisticsApi.getEnvironmentStatistics({
      ...timeParams(environmentFilters.timeRange),
      ...(environmentFilters.farmId ? { farmId: environmentFilters.farmId } : {}),
      ...(environmentFilters.areaId ? { areaId: environmentFilters.areaId } : {}),
      metric: environmentFilters.metric || 'temperature',
      granularity: environmentFilters.granularity,
    })
    environmentResult.value = data
  } catch (error) {
    ElMessage.error(error.message || '加载环境趋势统计失败')
    environmentResult.value = null
  } finally {
    environmentLoading.value = false
  }
}

async function loadWarnings() {
  warningLoading.value = true
  try {
    const data = await statisticsApi.getWarningStatistics({
      ...timeParams(warningFilters.timeRange),
      ...(warningFilters.farmId ? { farmId: warningFilters.farmId } : {}),
      ...(warningFilters.areaId ? { areaId: warningFilters.areaId } : {}),
      ...(warningFilters.metric ? { metric: warningFilters.metric } : {}),
      ...(warningFilters.direction ? { direction: warningFilters.direction } : {}),
      ...(warningFilters.status ? { status: warningFilters.status } : {}),
      granularity: warningFilters.granularity,
    })
    warningResult.value = data
  } catch (error) {
    ElMessage.error(error.message || '加载预警统计失败')
    warningResult.value = null
  } finally {
    warningLoading.value = false
  }
}

async function loadPlantingArea() {
  plantingLoading.value = true
  try {
    const data = await statisticsApi.getPlantingAreaStatistics({
      ...dateParams(plantingFilters.dateRange),
      ...(plantingFilters.farmId ? { farmId: plantingFilters.farmId } : {}),
      ...(plantingFilters.cropId ? { cropId: plantingFilters.cropId } : {}),
    })
    plantingResult.value = data
  } catch (error) {
    ElMessage.error(error.message || '加载种植面积统计失败')
    plantingResult.value = null
  } finally {
    plantingLoading.value = false
  }
}

async function loadYield() {
  yieldLoading.value = true
  try {
    const data = await statisticsApi.getYieldStatistics({
      ...dateParams(yieldFilters.dateRange),
      ...(yieldFilters.farmId ? { farmId: yieldFilters.farmId } : {}),
      ...(yieldFilters.cropId ? { cropId: yieldFilters.cropId } : {}),
    })
    yieldResult.value = data
  } catch (error) {
    ElMessage.error(error.message || '加载产量统计失败')
    yieldResult.value = null
  } finally {
    yieldLoading.value = false
  }
}

function handleEnvironmentFarmChange() {
  environmentFilters.areaId = null
}

function handleWarningFarmChange() {
  warningFilters.areaId = null
}

function resetEnvironment() {
  Object.assign(environmentFilters, {
    farmId: null,
    areaId: null,
    metric: 'temperature',
    granularity: 'hour',
    timeRange: getLastDateTimeRange(24),
  })
  loadEnvironment()
}

function resetWarnings() {
  Object.assign(warningFilters, {
    farmId: null,
    areaId: null,
    metric: '',
    direction: '',
    status: '',
    granularity: 'day',
    timeRange: getLastDateTimeRange(168),
  })
  loadWarnings()
}

function resetPlantingArea() {
  Object.assign(plantingFilters, {
    farmId: null,
    cropId: null,
    dateRange: getLastDateRange(90),
  })
  loadPlantingArea()
}

function resetYield() {
  Object.assign(yieldFilters, {
    farmId: null,
    cropId: null,
    dateRange: getLastDateRange(90),
  })
  loadYield()
}

onMounted(async () => {
  await Promise.all([
    loadOptions(),
    loadEnvironment(),
    loadWarnings(),
    loadPlantingArea(),
    loadYield(),
  ])
})
</script>

<style scoped>
.statistics-panel {
  min-width: 0;
}

.stats-tabs :deep(.el-tabs__header) {
  margin-bottom: 18px;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.filter-select,
.metric-select {
  width: 125px;
}

.time-range {
  width: 330px;
}

.date-range {
  width: 270px;
}

.stats-note {
  margin: 0 0 16px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #f2f8f3;
  color: #74887b;
  font-size: 12px;
  line-height: 1.7;
}

.result-block {
  min-height: 200px;
}

.result-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin: 16px 0 8px;
  color: #284b39;
  font-size: 14px;
}

.result-head small {
  color: #91a197;
  font-size: 12px;
  font-weight: 400;
}

.stat-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 15px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.stat-card span {
  color: #8a9c91;
  font-size: 12px;
}

.stat-card strong {
  color: #2b5a3e;
  font-size: 19px;
}

.breakdown-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
}

.breakdown-card {
  padding: 12px 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #fbfcfb;
}

.breakdown-card > strong {
  color: #345641;
  font-size: 13px;
}

.breakdown-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}

.breakdown-list > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.breakdown-list span {
  color: #3e5a49;
  font-size: 13px;
}

.breakdown-list small {
  color: #8f9f95;
  font-size: 12px;
}

.empty-inline {
  display: block;
  margin-top: 12px;
  color: #9aa9a0;
  font-size: 12px;
}

.stats-table {
  margin-top: 16px;
}

@media (max-width: 1150px) {
  .filter-select,
  .metric-select {
    width: 100%;
  }

  .time-range,
  .date-range {
    width: 100%;
  }
}

@media (max-width: 900px) {
  .stat-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .breakdown-grid {
    grid-template-columns: 1fr;
  }
}
</style>

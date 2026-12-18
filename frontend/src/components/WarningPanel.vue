<template>
  <div class="monitor-panel">
    <div class="tab-toolbar warning-toolbar">
      <div class="toolbar-left">
        <el-select v-model="filters.status" clearable placeholder="状态" class="small-select">
          <el-option
            v-for="option in warningStatusOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select v-model="filters.metric" clearable placeholder="指标" class="small-select">
          <el-option
            v-for="option in metricOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select
          v-model="filters.direction"
          clearable
          placeholder="异常方向"
          class="small-select"
        >
          <el-option
            v-for="option in directionOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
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
          placeholder="来源设备"
          class="device-select"
        >
          <el-option
            v-for="device in filteredDeviceOptions"
            :key="device.id"
            :label="deviceOptionLabel(device)"
            :value="device.id"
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
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
    </div>

    <el-table v-loading="loading" :data="warnings" stripe empty-text="暂无预警记录">
      <el-table-column label="触发时间" width="155">
        <template #default="{ row }">
          <div class="time-cell">
            <span>{{ formatDateTimeShort(row.triggeredAt) }}</span>
            <small v-if="row.latestTriggeredAt !== row.triggeredAt">
              最近 {{ formatDateTimeShort(row.latestTriggeredAt) }}
            </small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="预警对象" min-width="165">
        <template #default="{ row }">
          <div class="location-cell">
            <span>{{ row.farmName || '-' }}</span>
            <small>{{ row.areaName || '农场级' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="来源设备" min-width="170">
        <template #default="{ row }">
          <div class="location-cell">
            <span>{{ row.deviceNo || '-' }}</span>
            <small>{{ row.deviceName || '-' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="指标 / 方向" width="138">
        <template #default="{ row }">
          <div class="tag-cell">
            <span>{{ metricLabel(row.metric) }}</span>
            <el-tag :type="warningDirectionTagType(row.direction)" size="small">
              {{ warningDirectionLabel(row.direction) }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="触发值" width="150">
        <template #default="{ row }">
          <div class="value-cell">
            <span>首次 {{ formatMetricValue(row.triggerValue, row.metric) }}</span>
            <small>最新 {{ formatMetricValue(row.latestValue, row.metric) }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="触发次数" width="86">
        <template #default="{ row }">{{ row.triggerCount }}</template>
      </el-table-column>
      <el-table-column label="状态" width="86">
        <template #default="{ row }">
          <el-tag :type="warningStatusTagType(row.status)" size="small">
            {{ warningStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="145" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button link type="primary" @click="openDetail(row)">详情</el-button>
            <el-button
              v-if="canHandle && row.status === 'pending'"
              link
              type="primary"
              @click="openHandle(row)"
            >
              处理
            </el-button>
          </div>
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
        @current-change="loadWarnings"
      />
    </div>

    <el-drawer v-model="detailVisible" title="预警详情" size="600px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detailWarning">
          <div class="detail-head">
            <div>
              <span class="detail-eyebrow">预警记录 #{{ detailWarning.id }}</span>
              <h3>
                {{ metricLabel(detailWarning.metric) }} ·
                {{ warningDirectionLabel(detailWarning.direction) }}
              </h3>
              <p>
                {{ detailWarning.farmName || '-' }} /
                {{ detailWarning.areaName || '农场级' }}
              </p>
            </div>
            <el-tag :type="warningStatusTagType(detailWarning.status)" effect="plain">
              {{ warningStatusLabel(detailWarning.status) }}
            </el-tag>
          </div>

          <div class="detail-stats">
            <div class="detail-stat">
              <span>首次触发值</span>
              <strong>{{
                formatMetricValue(detailWarning.triggerValue, detailWarning.metric)
              }}</strong>
            </div>
            <div class="detail-stat">
              <span>最新触发值</span>
              <strong>{{
                formatMetricValue(detailWarning.latestValue, detailWarning.metric)
              }}</strong>
            </div>
            <div class="detail-stat">
              <span>触发次数</span>
              <strong>{{ detailWarning.triggerCount }}</strong>
            </div>
            <div class="detail-stat">
              <span>阈值快照</span>
              <strong>
                {{
                  formatRange(
                    detailWarning.lowerLimitSnapshot,
                    detailWarning.upperLimitSnapshot,
                    metricUnit(detailWarning.metric),
                  )
                }}
              </strong>
            </div>
          </div>

          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="来源设备">
              {{ detailWarning.deviceNo || '-' }} · {{ detailWarning.deviceName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="设备位置">
              {{ detailWarning.deviceFarmName || '-' }} /
              {{ detailWarning.deviceAreaName || '农场级' }}
            </el-descriptions-item>
            <el-descriptions-item label="首次触发时间">
              {{ formatDateTimeShort(detailWarning.triggeredAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="最近触发时间">
              {{ formatDateTimeShort(detailWarning.latestTriggeredAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="处理人">
              {{ detailWarning.handledByName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="处理时间">
              {{ formatDateTimeShort(detailWarning.handledAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="处理说明" :span="2">
              {{ detailWarning.handleNote || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="触发采样" :span="2">
              {{
                detailWarning.sourceData
                  ? `采样 #${detailWarning.sourceData.id}，采集值 ${formatMetricValue(detailWarning.sourceData.value, detailWarning.metric)}，采集时间 ${formatDateTimeShort(detailWarning.sourceData.collectTime)}`
                  : '暂无来源采样信息'
              }}
            </el-descriptions-item>
          </el-descriptions>

          <div v-if="canHandle && detailWarning.status === 'pending'" class="detail-actions">
            <el-button type="primary" @click="openHandle(detailWarning)">处理预警</el-button>
          </div>
        </template>
      </div>
    </el-drawer>

    <el-dialog v-model="handleVisible" title="处理预警" width="520px" destroy-on-close>
      <el-form ref="handleFormRef" :model="handleForm" :rules="handleRules" label-position="top">
        <el-form-item label="处理说明" prop="handleNote">
          <el-input
            v-model="handleForm.handleNote"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="请填写处理措施和结果"
          />
        </el-form-item>
        <p class="form-tip">
          处理说明将永久保留，处理后的预警不可重复处理或删除；相同目标、指标、方向再次越限时将生成新的待处理预警。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="handleVisible = false">取消</el-button>
        <el-button type="primary" :loading="handling" @click="submitHandle">确认处理</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import * as warningsApi from '@/api/warnings'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort, formatRange } from '@/utils/format'
import {
  METRIC_OPTIONS,
  WARNING_DIRECTION_OPTIONS,
  WARNING_STATUS_OPTIONS,
  deviceOptionLabel,
  formatMetricValue,
  metricLabel,
  metricUnit,
  warningDirectionLabel,
  warningDirectionTagType,
  warningStatusLabel,
  warningStatusTagType,
} from '@/utils/monitoring'
import { loadAreaOptions, loadDeviceOptions } from '@/utils/monitoringOptions'
import { loadFarmOptions } from '@/utils/plantingOptions'
import { getSocket } from '@/utils/socket'

const authStore = useAuthStore()
const metricOptions = METRIC_OPTIONS
const directionOptions = WARNING_DIRECTION_OPTIONS
const warningStatusOptions = WARNING_STATUS_OPTIONS

const loading = ref(false)
const warnings = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  status: '',
  metric: '',
  direction: '',
  farmId: null,
  areaId: null,
  deviceId: null,
  timeRange: null,
})

const farmOptions = ref([])
const areaOptions = ref([])
const areasLoading = ref(false)
const deviceOptions = ref([])

const detailVisible = ref(false)
const detailLoading = ref(false)
const detailWarning = ref(null)

const handleVisible = ref(false)
const handling = ref(false)
const handleFormRef = ref()
const handleForm = reactive({ id: null, handleNote: '' })
const handleRules = {
  handleNote: [
    { required: true, message: '请输入处理说明', trigger: 'blur' },
    { max: 500, message: '处理说明不能超过 500 个字符', trigger: 'blur' },
  ],
}

const canHandle = computed(() => authStore.can('warning:handle'))
const filteredDeviceOptions = computed(() =>
  deviceOptions.value.filter((device) => {
    if (filters.farmId && device.farmId !== filters.farmId) return false
    if (filters.areaId && device.areaId !== filters.areaId) return false
    return true
  }),
)

let areaRequestSeq = 0
let socket = null
let reloadTimer = null

async function loadWarnings() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.status) params.status = filters.status
    if (filters.metric) params.metric = filters.metric
    if (filters.direction) params.direction = filters.direction
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.areaId) params.areaId = filters.areaId
    if (filters.deviceId) params.deviceId = filters.deviceId
    if (Array.isArray(filters.timeRange) && filters.timeRange.length === 2) {
      params.startTime = filters.timeRange[0]
      params.endTime = filters.timeRange[1]
    }
    const data = await warningsApi.listWarnings(params)
    warnings.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载预警记录失败')
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  try {
    const [farms, devices] = await Promise.all([loadFarmOptions(), loadDeviceOptions()])
    farmOptions.value = farms
    deviceOptions.value = devices
  } catch (error) {
    ElMessage.error(error.message || '加载预警筛选项失败')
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

function handleFarmChange(farmId) {
  filters.areaId = null
  filters.deviceId = null
  loadAreas(farmId)
}

function handleAreaChange() {
  filters.deviceId = null
}

function handleSearch() {
  pagination.page = 1
  loadWarnings()
}

function handleReset() {
  filters.status = ''
  filters.metric = ''
  filters.direction = ''
  filters.farmId = null
  filters.areaId = null
  filters.deviceId = null
  filters.timeRange = null
  areaOptions.value = []
  areaRequestSeq += 1
  pagination.page = 1
  loadWarnings()
}

function handleSizeChange() {
  pagination.page = 1
  loadWarnings()
}

async function loadDetail(id) {
  detailLoading.value = true
  try {
    const data = await warningsApi.getWarning(id)
    detailWarning.value = data.warning
  } catch (error) {
    ElMessage.error(error.message || '加载预警详情失败')
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

async function openDetail(row) {
  detailWarning.value = row
  detailVisible.value = true
  await loadDetail(row.id)
}

function openHandle(row) {
  handleForm.id = row.id
  handleForm.handleNote = ''
  handleVisible.value = true
  nextTick(() => handleFormRef.value?.clearValidate())
}

async function submitHandle() {
  const valid = await handleFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  handling.value = true
  try {
    await warningsApi.handleWarning(handleForm.id, {
      handleNote: handleForm.handleNote.trim(),
    })
    ElMessage.success('预警已处理')
    handleVisible.value = false
    await loadWarnings()
    if (detailVisible.value && detailWarning.value?.id === handleForm.id) {
      await loadDetail(handleForm.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '处理失败，请稍后重试')
  } finally {
    handling.value = false
  }
}

function scheduleRealtimeReload() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    loadWarnings()
    if (detailVisible.value && detailWarning.value?.id) {
      loadDetail(detailWarning.value.id)
    }
  }, 250)
}

onMounted(async () => {
  await Promise.all([loadWarnings(), loadOptions()])
  socket = getSocket()
  if (socket) {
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
    socket.off('warning:new', scheduleRealtimeReload)
    socket.off('warning:update', scheduleRealtimeReload)
    socket.off('warning:handled', scheduleRealtimeReload)
    socket.off('connect', scheduleRealtimeReload)
  }
})
</script>

<style scoped>
.monitor-panel {
  min-width: 0;
}

.warning-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.small-select {
  width: 110px;
}

.filter-select {
  width: 135px;
}

.device-select {
  width: 190px;
}

.time-range {
  width: 340px;
}

.time-cell,
.location-cell,
.value-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.time-cell span,
.location-cell span,
.value-cell span {
  color: #274836;
  font-size: 14px;
}

.time-cell small,
.location-cell small,
.value-cell small {
  color: #93a399;
  font-size: 12px;
}

.tag-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  color: #405d4b;
  font-size: 13px;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.detail-body {
  min-height: 220px;
  padding: 0 2px 16px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 16px;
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

.detail-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0;
}

.detail-stat {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.detail-stat span {
  color: #8a9c91;
  font-size: 12px;
}

.detail-stat strong {
  color: #2b5a3e;
  font-size: 16px;
}

.detail-actions {
  margin-top: 18px;
}

.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 1200px) {
  .time-range {
    width: 100%;
  }
}

@media (max-width: 860px) {
  .small-select,
  .filter-select,
  .device-select {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }

  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }
}
</style>

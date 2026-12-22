<template>
  <div class="page-stack">
    <FilterPanel title="预警筛选" :filters="filters">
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
          v-model="filters.warningType"
          clearable
          placeholder="预警类型"
          class="filter-select"
        >
          <el-option
            v-for="option in WARNING_TYPE_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select
          v-model="filters.hazardType"
          clearable
          placeholder="灾害类型"
          class="filter-select"
        >
          <el-option
            v-for="option in HAZARD_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select
          v-model="filters.severity"
          clearable
          placeholder="严重度"
          class="filter-select"
        >
          <el-option
            v-for="option in WARNING_SEVERITY_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select
          v-model="filters.status"
          clearable
          placeholder="状态"
          class="filter-select"
        >
          <el-option
            v-for="option in WARNING_STATUS_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-date-picker
          v-model="filters.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="预警开始日期"
          end-placeholder="预警结束日期"
          unlink-panels
          class="date-range"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
    </FilterPanel>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>{{ isAdmin ? '全平台智能预警' : '我的智能预警' }}</strong>
          <small>
            自然灾害提前 5 天预警，环境指标连续越限时触发阈值预警。
          </small>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 条</el-tag>
      </div>

      <el-table scrollbar-always-on v-loading="loading" :data="warnings" stripe empty-text="暂无预警记录">
        <el-table-column label="预警日期 / 事件日" width="128">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ row.warningDate || '-' }}</span>
              <small>事件 {{ row.eventDate || '-' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="预警类型" width="105">
          <template #default="{ row }">
            <el-tag :type="warningTypeTag(row.warningType)" size="small">
              {{ warningTypeLabel(row.warningType) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="事件 / 指标" min-width="150">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>
                {{
                  row.warningType === 'natural_hazard'
                    ? hazardLabel(row.hazardType)
                    : envMetricLabel(row.metric || row.metricKey)
                }}
              </span>
              <small v-if="row.warningType === 'environment_threshold'">
                {{ row.direction === 'high' ? '超上限' : row.direction === 'low' ? '低于下限' : '-' }}
                <template v-if="row.triggerValue !== null && row.triggerValue !== undefined">
                  · 触发值 {{ formatNumber(row.triggerValue) }}
                </template>
              </small>
              <small v-else-if="row.probabilityPct !== null && row.probabilityPct !== undefined">
                概率 {{ formatNumber(row.probabilityPct) }}%
              </small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="农场 / 区域 / 批次" min-width="190">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ row.farmName || '-' }} / {{ row.regionDisplayName || row.regionName || '-' }}</span>
              <small>{{ row.batchNo || row.batchName || row.cropName || '未关联批次' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="严重度" width="78">
          <template #default="{ row }">
            <el-tag :type="warningSeverityTag(row.severity)" size="small">
              {{ warningSeverityLabel(row.severity) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="影响产量" width="82">
          <template #default="{ row }">
            <el-tag v-if="row.affectsYield" type="danger" size="small" effect="plain">影响</el-tag>
            <span v-else class="muted">否</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="88">
          <template #default="{ row }">
            <el-tag :type="warningStatusTag(row.status)" size="small">
              {{ warningStatusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="处理方式" width="90">
          <template #default="{ row }">{{ row.handlingMode ? handlingModeLabel(row.handlingMode) : '-' }}</template>
        </el-table-column>
        <el-table-column label="催办" width="75">
          <template #default="{ row }">{{ row.reminderCount ?? 0 }} 次</template>
        </el-table-column>
        <el-table-column label="操作" width="175" fixed="right">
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
              <el-button
                v-if="canRemind && ['pending', 'unhandled'].includes(row.status) && canRemindRow(row)"
                link
                type="warning"
                @click="remind(row)"
              >
                催办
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
    </el-card>

    <el-drawer v-model="detailVisible" title="预警详情" size="640px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detail">
          <div class="detail-head">
            <div>
              <span class="eyebrow">预警记录 #{{ detail.id }}</span>
              <h3>{{ detailHeadline }}</h3>
              <p>
                {{ detail.farmName || '-' }} / {{ detail.regionDisplayName || detail.regionName || '-' }}
                <template v-if="detail.batchNo"> · 批次 {{ detail.batchNo }}</template>
              </p>
            </div>
            <el-tag :type="warningStatusTag(detail.status)" effect="plain">
              {{ warningStatusLabel(detail.status) }}
            </el-tag>
          </div>

          <div class="summary-grid">
            <div>
              <span>预警日期</span>
              <strong>{{ detail.warningDate || '-' }}</strong>
            </div>
            <div>
              <span>事件日期</span>
              <strong>{{ detail.eventDate || '-' }}</strong>
            </div>
            <div>
              <span>严重度</span>
              <strong>{{ warningSeverityLabel(detail.severity) }}</strong>
            </div>
            <div>
              <span>提前天数</span>
              <strong>{{ detail.leadDays ?? 0 }} 天</strong>
            </div>
            <div>
              <span>触发概率</span>
              <strong>{{ detail.probabilityPct !== null && detail.probabilityPct !== undefined ? `${formatNumber(detail.probabilityPct)}%` : '-' }}</strong>
            </div>
            <div>
              <span>是否影响产量</span>
              <strong>{{ detail.affectsYield ? '是' : '否' }}</strong>
            </div>
          </div>

          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="预警类型">
              {{ warningTypeLabel(detail.warningType) }}
            </el-descriptions-item>
            <el-descriptions-item label="事件 / 指标">
              {{
                detail.warningType === 'natural_hazard'
                  ? hazardLabel(detail.hazardType)
                  : envMetricLabel(detail.metric || detail.metricKey)
              }}
            </el-descriptions-item>
            <el-descriptions-item label="异常方向">
              {{ detail.direction === 'high' ? '超上限' : detail.direction === 'low' ? '低于下限' : '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="触发值">
              <template v-if="detail.triggerValue !== null && detail.triggerValue !== undefined">
                {{ formatNumber(detail.triggerValue) }}
                {{ detail.unit || envMetricUnit(detail.metric || detail.metricKey) }}
              </template>
              <template v-else>-</template>
            </el-descriptions-item>
            <el-descriptions-item label="运行编号">{{ detail.runId ?? '-' }}</el-descriptions-item>
            <el-descriptions-item label="处理方式">
              {{ detail.handlingMode ? handlingModeLabel(detail.handlingMode) : '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="处理人">
              {{ detail.handledByName || detail.handledBy || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="处理时间">
              {{ formatDateTimeShort(detail.handledAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="处理措施 / 未处理原因" :span="2">
              {{ detail.handlingAction || detail.handleNote || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="催办次数">{{ detail.reminderCount ?? 0 }} 次</el-descriptions-item>
            <el-descriptions-item label="最近催办时间">
              {{ formatDateTimeShort(detail.lastRemindedAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="阈值快照" :span="2">
              <pre class="snapshot-json">{{ thresholdSnapshotText }}</pre>
            </el-descriptions-item>
            <el-descriptions-item label="创建时间" :span="2">
              {{ formatDateTimeShort(detail.createdAt) }}
            </el-descriptions-item>
          </el-descriptions>

          <div v-if="canHandle && detail.status === 'pending'" class="detail-actions">
            <el-button type="primary" @click="openHandle(detail)">处理预警</el-button>
          </div>
          <div v-if="canRemind && ['pending', 'unhandled'].includes(detail.status)" class="detail-actions">
            <el-button type="warning" plain @click="remind(detail)">催办</el-button>
          </div>
        </template>
      </div>
    </el-drawer>

    <el-dialog v-model="handleVisible" title="处理预警" width="560px" destroy-on-close>
      <el-form ref="handleFormRef" :model="handleForm" :rules="handleRules" label-position="top">
        <el-form-item label="处理结论" prop="decision">
          <el-radio-group v-model="handleForm.decision">
            <el-radio-button value="handle">已处理</el-radio-button>
            <el-radio-button value="unhandle">不处理</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="handleForm.decision === 'handle' ? '处理措施' : '不处理原因'" prop="action">
          <el-input
            v-model="handleForm.action"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="handleForm.decision === 'handle' ? '请填写处理措施与结果' : '请填写不处理原因'"
          />
        </el-form-item>
        <el-form-item label="是否影响产量">
          <el-switch v-model="handleForm.affectsYield" />
          <span class="switch-hint">开启后该预警将计入减产统计</span>
        </el-form-item>
        <p class="form-tip">
          预警一经处理即进入终态（已处理/未处理），不可重复处理；不处理也需填写原因。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="handleVisible = false">取消</el-button>
        <el-button type="primary" :loading="handling" @click="submitHandle">提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import FilterPanel from '@/components/FilterPanel.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as warningsApi from '@/api/warnings'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { formatNumber, pageOf } from '@/utils/list'
import { loadBatchOptions, loadFarmOptions, loadRegionOptions } from '@/utils/options'
import {
  HAZARD_OPTIONS,
  WARNING_SEVERITY_OPTIONS,
  WARNING_STATUS_OPTIONS,
  WARNING_TYPE_OPTIONS,
  envMetricLabel,
  envMetricUnit,
  handlingModeLabel,
  hazardLabel,
  warningSeverityLabel,
  warningSeverityTag,
  warningStatusLabel,
  warningStatusTag,
  warningTypeLabel,
  warningTypeTag,
} from '@/utils/v2'
import { getSocket } from '@/utils/socket'

const route = useRoute()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')

const loading = ref(false)
const warnings = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  farmId: null,
  regionId: null,
  batchId: null,
  warningType: '',
  hazardType: '',
  severity: '',
  status: '',
  dateRange: null,
})
const farmOptions = ref([])
const regionOptions = ref([])
const batchOptions = ref([])

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)

const handleVisible = ref(false)
const handling = ref(false)
const handleFormRef = ref()
const handleForm = reactive({ id: null, decision: 'handle', action: '', affectsYield: false })
const handleRules = {
  decision: [{ required: true, message: '请选择处理结论', trigger: 'change' }],
  action: [
    { required: true, whitespace: true, message: '请填写措施或原因', trigger: 'blur' },
    { max: 500, message: '内容不能超过 500 个字符', trigger: 'blur' },
  ],
}

let socket = null
let reloadTimer = null

const canHandle = computed(
  () =>
    authStore.can('warning:handle') ||
    authStore.can('warning:update') ||
    authStore.canAny([isAdmin.value ? 'admin:warnings' : 'user:warnings']),
)
const canRemind = computed(
  () => isAdmin.value && (authStore.can('warning:remind') || authStore.canAny(['admin:warnings'])),
)

const detailHeadline = computed(() => {
  if (!detail.value) return '-'
  if (detail.value.warningType === 'natural_hazard') return `自然灾害 · ${hazardLabel(detail.value.hazardType)}`
  return `${envMetricLabel(detail.value.metric || detail.value.metricKey)}阈值预警`
})

const thresholdSnapshotText = computed(() => {
  const snapshot = detail.value?.thresholdSnapshot
  if (!snapshot) return '-'
  if (typeof snapshot === 'string') {
    try {
      return JSON.stringify(JSON.parse(snapshot), null, 2)
    } catch {
      return snapshot
    }
  }
  return JSON.stringify(snapshot, null, 2)
})

function canRemindRow(row) {
  return !row.remindedRecently && row.remindAvailable !== false
}

async function loadWarnings() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.regionId) params.regionId = filters.regionId
    if (filters.batchId) params.batchId = filters.batchId
    if (filters.warningType) params.warningType = filters.warningType
    if (filters.hazardType) params.hazardType = filters.hazardType
    if (filters.severity) params.severity = filters.severity
    if (filters.status) params.status = filters.status
    if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
      params.startDate = filters.dateRange[0]
      params.endDate = filters.dateRange[1]
    }
    const data = await warningsApi.listWarnings(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    warnings.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载预警记录失败')
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  const [farms, batches] = await Promise.all([
    loadFarmOptions().catch(() => []),
    loadBatchOptions().catch(() => []),
  ])
  farmOptions.value = farms
  batchOptions.value = batches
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
  loadWarnings()
}

function handleReset() {
  Object.assign(filters, {
    farmId: null,
    regionId: null,
    batchId: null,
    warningType: '',
    hazardType: '',
    severity: '',
    status: '',
    dateRange: null,
  })
  regionOptions.value = []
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
    detail.value = data?.warning || data || null
  } catch (error) {
    ElMessage.error(error.message || '加载预警详情失败')
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

async function openDetail(row) {
  detail.value = row
  detailVisible.value = true
  await loadDetail(row.id)
}

function openHandle(row) {
  handleForm.id = row.id
  handleForm.decision = 'handle'
  handleForm.action = ''
  handleForm.affectsYield = false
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
      decision: handleForm.decision,
      action: handleForm.action.trim(),
      affectsYield: handleForm.affectsYield,
    })
    ElMessage.success(handleForm.decision === 'handle' ? '预警已处理' : '已标记为不处理')
    handleVisible.value = false
    await loadWarnings()
    if (detailVisible.value && detail.value?.id === handleForm.id) {
      await loadDetail(handleForm.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '处理失败，请稍后重试')
  } finally {
    handling.value = false
  }
}

async function remind(row) {
  try {
    await ElMessageBox.confirm(
      `确定对预警 #${row.id} 发送催办通知吗？将通知农场负责人，并记录催办次数与时间。`,
      '预警催办',
      { type: 'warning', confirmButtonText: '发送催办', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await warningsApi.remindWarning(row.id)
    ElMessage.success('催办通知已发送')
    await loadWarnings()
    if (detailVisible.value && detail.value?.id === row.id) {
      await loadDetail(row.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '催办失败，请稍后重试')
  }
}

function applyRealtimeRefresh() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    loadWarnings()
    if (detailVisible.value && detail.value?.id) loadDetail(detail.value.id)
  }, 350)
}

onMounted(async () => {
  const farmId = route.query.farmId ? Number(route.query.farmId) : null
  if (farmId) filters.farmId = farmId
  await Promise.all([loadWarnings(), loadOptions()])
  if (filters.farmId) await loadRegions()
  if (route.query.id) {
    openDetail({ id: Number(route.query.id) })
  }
  socket = getSocket()
  if (socket) {
    socket.on('warning:new', applyRealtimeRefresh)
    socket.on('warning:update', applyRealtimeRefresh)
    socket.on('warning:handled', applyRealtimeRefresh)
    socket.on('warning:reminded', applyRealtimeRefresh)
    socket.on('connect', applyRealtimeRefresh)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('warning:new', applyRealtimeRefresh)
    socket.off('warning:update', applyRealtimeRefresh)
    socket.off('warning:handled', applyRealtimeRefresh)
    socket.off('warning:reminded', applyRealtimeRefresh)
    socket.off('connect', applyRealtimeRefresh)
  }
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

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.card-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.card-head small {
  display: block;
  margin-top: 4px;
  max-width: 740px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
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

.muted {
  color: #9aa9a0;
  font-size: 12px;
}

.detail-body {
  min-height: 220px;
  padding: 0 4px 16px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf2ee;
}

.eyebrow {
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

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0;
}

.summary-grid > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.summary-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.summary-grid strong {
  color: #2b5a3e;
  font-size: 15px;
}

.snapshot-json {
  max-height: 200px;
  margin: 0;
  overflow: auto;
  color: #405b4b;
  font-size: 12px;
  line-height: 1.6;
}

.detail-actions {
  display: inline-flex;
  gap: 10px;
  margin-top: 16px;
  margin-right: 10px;
}

.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.switch-hint {
  margin-left: 10px;
  color: #8a9c91;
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

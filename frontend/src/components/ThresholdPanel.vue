<template>
  <div class="monitor-panel">
    <div class="tab-toolbar">
      <div class="toolbar-left">
        <el-select
          v-model="filters.farmId"
          clearable
          filterable
          placeholder="农场"
          class="filter-select"
          @change="handleFilterFarmChange"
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
          :loading="filterAreasLoading"
          clearable
          filterable
          placeholder="区域"
          class="filter-select"
        >
          <el-option
            v-for="area in filterAreas"
            :key="area.id"
            :label="area.name"
            :value="area.id"
          />
        </el-select>
        <el-select v-model="filters.metric" clearable placeholder="指标" class="type-select">
          <el-option
            v-for="option in metricOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select v-model="filters.enabled" clearable placeholder="启用状态" class="status-select">
          <el-option label="启用" :value="true" />
          <el-option label="停用" :value="false" />
        </el-select>
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
      <div class="toolbar-right">
        <el-tooltip
          :disabled="canCreateThreshold && farmOptions.length > 0"
          :content="canCreateThreshold ? '请先维护农场档案' : '当前账号没有新增阈值权限'"
          placement="top"
        >
          <span>
            <el-button
              v-if="canCreateThreshold"
              type="primary"
              :disabled="farmOptions.length === 0"
              @click="openCreate"
            >
              <el-icon><Plus /></el-icon>
              新增阈值
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <p class="page-hint">
      同一农场或区域、同一指标最多存在一条启用配置。区域级启用阈值优先于农场级，停用或删除区域级配置后将自动回退使用农场级阈值。
    </p>

    <el-table v-loading="loading" :data="thresholds" stripe empty-text="暂无阈值配置">
      <el-table-column label="作用域" min-width="190">
        <template #default="{ row }">
          <div class="scope-cell">
            <span>{{ row.farmName || '-' }}</span>
            <small>{{ row.areaName || '农场级' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="指标" width="90">
        <template #default="{ row }">
          {{ metricLabel(row.metric) }}
        </template>
      </el-table-column>
      <el-table-column label="下限" width="110">
        <template #default="{ row }">{{ limitText(row.lowerLimit, row.metric) }}</template>
      </el-table-column>
      <el-table-column label="上限" width="110">
        <template #default="{ row }">{{ limitText(row.upperLimit, row.metric) }}</template>
      </el-table-column>
      <el-table-column label="启用" width="88">
        <template #default="{ row }">
          <el-tag :type="row.enabled ? 'success' : 'info'" size="small">
            {{ row.enabled ? '启用' : '停用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="备注" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">{{ row.remark || '-' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="180" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button v-if="canUpdateThreshold" link type="primary" @click="openEdit(row)">
              编辑
            </el-button>
            <el-button v-if="canStatusThreshold" link type="primary" @click="toggleStatus(row)">
              {{ row.enabled ? '停用' : '启用' }}
            </el-button>
            <el-button v-if="canDeleteThreshold" link type="danger" @click="deleteRow(row)">
              删除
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
        @current-change="loadThresholds"
      />
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新增环境阈值' : '编辑环境阈值'"
      width="720px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="目标农场" prop="farmId">
            <el-select
              v-model="form.farmId"
              filterable
              placeholder="请选择农场"
              style="width: 100%"
              @change="handleFormFarmChange"
            >
              <el-option
                v-for="farm in farmOptions"
                :key="farm.id"
                :label="farm.name"
                :value="farm.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="目标区域（可选）" prop="areaId">
            <el-select
              v-model="form.areaId"
              :disabled="!form.farmId"
              :loading="formAreasLoading"
              clearable
              filterable
              :placeholder="formAreaPlaceholder"
              style="width: 100%"
            >
              <el-option
                v-for="area in formAreas"
                :key="area.id"
                :label="area.name"
                :value="area.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="指标" prop="metric">
            <el-select v-model="form.metric" placeholder="请选择指标" style="width: 100%">
              <el-option
                v-for="option in metricOptions"
                :key="option.value"
                :label="`${option.label}（${option.unit}）`"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="启用状态" prop="enabled">
            <el-switch
              v-model="form.enabled"
              inline-prompt
              active-text="启用"
              inactive-text="停用"
            />
          </el-form-item>
          <el-form-item label="下限" prop="lowerLimit">
            <el-input-number
              v-model="form.lowerLimit"
              :min="-99999999.99"
              :max="99999999.99"
              :precision="2"
              :step="1"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="上限" prop="upperLimit">
            <el-input-number
              v-model="form.upperLimit"
              :min="-99999999.99"
              :max="99999999.99"
              :precision="2"
              :step="1"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
        </div>
        <el-form-item label="备注" prop="remark">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="3"
            maxlength="255"
            show-word-limit
            placeholder="选填"
          />
        </el-form-item>
        <p class="form-tip">
          上下限至少填写一侧；两侧都填写时下限必须严格小于上限。预警判断为严格越限，等于边界值不触发。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveThreshold">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import * as thresholdsApi from '@/api/thresholds'
import { useAuthStore } from '@/stores/auth'
import { METRIC_OPTIONS, formatMetricValue, metricLabel } from '@/utils/monitoring'
import { loadAreaOptions } from '@/utils/monitoringOptions'
import { loadFarmOptions } from '@/utils/plantingOptions'

const authStore = useAuthStore()
const metricOptions = METRIC_OPTIONS

const loading = ref(false)
const thresholds = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ farmId: null, areaId: null, metric: '', enabled: '' })

const farmOptions = ref([])
const filterAreas = ref([])
const filterAreasLoading = ref(false)

const dialogVisible = ref(false)
const dialogMode = ref('create')
const formRef = ref()
const saving = ref(false)
const formAreas = ref([])
const formAreasLoading = ref(false)
const form = reactive({
  id: null,
  farmId: null,
  areaId: null,
  metric: '',
  lowerLimit: null,
  upperLimit: null,
  enabled: true,
  remark: '',
})

let filterAreaSeq = 0
let formAreaSeq = 0

const canCreateThreshold = computed(() => authStore.can('threshold:create'))
const canUpdateThreshold = computed(() => authStore.can('threshold:update'))
const canStatusThreshold = computed(() => authStore.can('threshold:status'))
const canDeleteThreshold = computed(() => authStore.can('threshold:delete'))
const formAreaPlaceholder = computed(() => {
  if (!form.farmId) return '请先选择农场'
  if (formAreasLoading.value) return '加载中...'
  if (formAreas.value.length === 0) return '暂无区域，保存为农场级阈值'
  return '为空表示农场级阈值'
})

function validateUpperLimit(_rule, value, callback) {
  if (
    value !== null &&
    value !== undefined &&
    form.lowerLimit !== null &&
    form.lowerLimit !== undefined &&
    !(Number(form.lowerLimit) < Number(value))
  ) {
    callback(new Error('上限必须严格大于下限'))
    return
  }
  callback()
}

const rules = {
  farmId: [{ required: true, message: '请选择目标农场', trigger: 'change' }],
  metric: [{ required: true, message: '请选择指标', trigger: 'change' }],
  upperLimit: [{ validator: validateUpperLimit, trigger: ['blur', 'change'] }],
  remark: [{ max: 255, message: '备注不能超过 255 个字符', trigger: 'blur' }],
}

function limitText(value, metric) {
  return value === null || value === undefined ? '不限' : formatMetricValue(value, metric)
}

async function loadFarms() {
  try {
    farmOptions.value = await loadFarmOptions()
  } catch (error) {
    ElMessage.error(error.message || '加载农场选项失败')
  }
}

async function loadThresholds() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.areaId) params.areaId = filters.areaId
    if (filters.metric) params.metric = filters.metric
    if (typeof filters.enabled === 'boolean') params.enabled = filters.enabled
    const data = await thresholdsApi.listThresholds(params)
    thresholds.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载阈值配置失败')
  } finally {
    loading.value = false
  }
}

async function loadFilterAreas(farmId) {
  const seq = ++filterAreaSeq
  filterAreas.value = []
  if (!farmId) {
    filterAreasLoading.value = false
    return
  }
  filterAreasLoading.value = true
  try {
    const areas = await loadAreaOptions(farmId)
    if (seq === filterAreaSeq) filterAreas.value = areas
  } catch (error) {
    if (seq === filterAreaSeq) ElMessage.error(error.message || '加载区域选项失败')
  } finally {
    if (seq === filterAreaSeq) filterAreasLoading.value = false
  }
}

async function loadFormAreas(farmId) {
  const seq = ++formAreaSeq
  formAreas.value = []
  if (!farmId) {
    formAreasLoading.value = false
    return
  }
  formAreasLoading.value = true
  try {
    const areas = await loadAreaOptions(farmId)
    if (seq === formAreaSeq) formAreas.value = areas
  } catch (error) {
    if (seq === formAreaSeq) ElMessage.error(error.message || '加载区域选项失败')
  } finally {
    if (seq === formAreaSeq) formAreasLoading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadThresholds()
}

function handleReset() {
  filters.farmId = null
  filters.areaId = null
  filters.metric = ''
  filters.enabled = ''
  filterAreas.value = []
  filterAreaSeq += 1
  pagination.page = 1
  loadThresholds()
}

function handleSizeChange() {
  pagination.page = 1
  loadThresholds()
}

function handleFilterFarmChange(farmId) {
  filters.areaId = null
  loadFilterAreas(farmId)
}

function resetForm() {
  Object.assign(form, {
    id: null,
    farmId: null,
    areaId: null,
    metric: '',
    lowerLimit: null,
    upperLimit: null,
    enabled: true,
    remark: '',
  })
  formAreas.value = []
  formAreaSeq += 1
  formAreasLoading.value = false
}

function openCreate() {
  if (farmOptions.value.length === 0) {
    ElMessage.warning('请先维护农场档案')
    return
  }
  dialogMode.value = 'create'
  resetForm()
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function openEdit(row) {
  dialogMode.value = 'edit'
  Object.assign(form, {
    id: row.id,
    farmId: row.farmId,
    areaId: row.areaId,
    metric: row.metric,
    lowerLimit: row.lowerLimit,
    upperLimit: row.upperLimit,
    enabled: row.enabled,
    remark: row.remark || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
  loadFormAreas(row.farmId)
}

function handleFormFarmChange(farmId) {
  form.areaId = null
  loadFormAreas(farmId)
}

async function saveThreshold() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (
    (form.lowerLimit === null || form.lowerLimit === undefined) &&
    (form.upperLimit === null || form.upperLimit === undefined)
  ) {
    ElMessage.warning('阈值上下限至少填写一侧')
    return
  }
  if (
    form.lowerLimit !== null &&
    form.lowerLimit !== undefined &&
    form.upperLimit !== null &&
    form.upperLimit !== undefined &&
    !(Number(form.lowerLimit) < Number(form.upperLimit))
  ) {
    ElMessage.warning('阈值下限必须小于上限')
    return
  }

  saving.value = true
  try {
    const payload = {
      farmId: form.farmId,
      areaId: form.areaId || null,
      metric: form.metric,
      lowerLimit: form.lowerLimit ?? null,
      upperLimit: form.upperLimit ?? null,
      enabled: form.enabled,
      remark: form.remark.trim(),
    }
    if (dialogMode.value === 'create') {
      await thresholdsApi.createThreshold(payload)
      ElMessage.success('阈值配置创建成功')
      pagination.page = 1
    } else {
      await thresholdsApi.updateThreshold(form.id, payload)
      ElMessage.success('阈值配置已更新')
    }
    dialogVisible.value = false
    await loadThresholds()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row) {
  const nextEnabled = !row.enabled
  const actionText = nextEnabled ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `确定${actionText}“${metricLabel(row.metric)}”阈值配置吗？启用配置将影响后续采样的预警判断，历史预警快照保持不变。`,
      `${actionText}阈值配置`,
      {
        type: 'warning',
        confirmButtonText: actionText,
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }

  try {
    await thresholdsApi.updateThresholdStatus(row.id, nextEnabled)
    ElMessage.success(`阈值配置已${actionText}`)
    await loadThresholds()
  } catch (error) {
    ElMessage.error(error.message || `${actionText}失败，请稍后重试`)
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除“${metricLabel(row.metric)}”阈值配置吗？已触发的历史预警仍保留阈值快照，但将不再引用该配置。`,
      '删除阈值配置',
      {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }

  try {
    await thresholdsApi.deleteThreshold(row.id)
    ElMessage.success('阈值配置已删除')
    if (thresholds.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadThresholds()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  await Promise.all([loadFarms(), loadThresholds()])
})
</script>

<style scoped>
.monitor-panel {
  min-width: 0;
}

.tab-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.toolbar-right {
  margin-left: auto;
}

.filter-select {
  width: 140px;
}

.type-select {
  width: 115px;
}

.status-select {
  width: 115px;
}

.page-hint {
  margin: 0 0 16px;
  padding: 9px 12px;
  border-radius: 8px;
  background: #f2f8f3;
  color: #74887b;
  font-size: 12px;
  line-height: 1.7;
}

.scope-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.scope-cell span {
  color: #274836;
  font-size: 14px;
}

.scope-cell small {
  color: #93a399;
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

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 1100px) {
  .filter-select,
  .type-select,
  .status-select {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }
}

@media (max-width: 860px) {
  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

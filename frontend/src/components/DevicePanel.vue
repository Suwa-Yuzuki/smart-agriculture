<template>
  <div class="monitor-panel">
    <div class="tab-toolbar">
      <div class="toolbar-left">
        <el-input
          v-model="filters.keyword"
          clearable
          placeholder="搜索设备编号或名称"
          class="keyword-input"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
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
        <el-select v-model="filters.type" clearable placeholder="类型" class="type-select">
          <el-option
            v-for="option in deviceTypeOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select v-model="filters.status" clearable placeholder="状态" class="status-select">
          <el-option
            v-for="option in deviceStatusOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
      <div class="toolbar-right">
        <el-tooltip
          :disabled="canCreateDevice && farmOptions.length > 0"
          :content="canCreateDevice ? '请先维护农场档案' : '当前账号没有新增设备权限'"
          placement="top"
        >
          <span>
            <el-button
              v-if="canCreateDevice"
              type="primary"
              :disabled="farmOptions.length === 0"
              @click="openCreate"
            >
              <el-icon><Plus /></el-icon>
              新增设备
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <el-table v-loading="loading" :data="devices" stripe empty-text="暂无模拟设备">
      <el-table-column label="模拟设备" min-width="210">
        <template #default="{ row }">
          <div class="device-cell">
            <div class="device-title">
              <strong>{{ row.deviceNo }}</strong>
              <el-tag type="info" size="small" effect="plain">模拟设备</el-tag>
            </div>
            <small>{{ row.name }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="类型" width="100">
        <template #default="{ row }">
          {{ metricLabel(row.type) }}
        </template>
      </el-table-column>
      <el-table-column label="绑定位置" min-width="170">
        <template #default="{ row }">
          <div class="location-cell">
            <span>{{ row.farmName || '-' }}</span>
            <small>{{ row.areaName || '农场层级' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="86">
        <template #default="{ row }">
          <el-tag :type="deviceStatusTagType(row.status)" size="small">
            {{ deviceStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="最近采集" min-width="185">
        <template #default="{ row }">
          <div v-if="row.latestData" class="latest-cell">
            <span>{{ formatMetricValue(row.latestData.value, row.latestData.metric) }}</span>
            <small>{{ formatDateTimeShort(row.latestData.collectTime) }}</small>
          </div>
          <span v-else class="empty-text">暂无采样</span>
        </template>
      </el-table-column>
      <el-table-column v-if="canManageDevice" label="操作" width="180" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button v-if="canUpdateDevice" link type="primary" @click="openEdit(row)">
              编辑
            </el-button>
            <el-button v-if="canStatusDevice" link type="primary" @click="toggleStatus(row)">
              {{ row.status === 'active' ? '停用' : '启用' }}
            </el-button>
            <el-button v-if="canDeleteDevice" link type="danger" @click="deleteRow(row)">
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
        @current-change="loadDevices"
      />
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新增模拟设备' : '编辑模拟设备'"
      width="720px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="设备编号" prop="deviceNo">
            <el-input v-model="form.deviceNo" maxlength="50" placeholder="请输入唯一设备编号" />
          </el-form-item>
          <el-form-item label="设备名称" prop="name">
            <el-input v-model="form.name" maxlength="100" placeholder="请输入设备名称" />
          </el-form-item>
          <el-form-item label="设备类型" prop="type">
            <el-select v-model="form.type" placeholder="请选择采集指标" style="width: 100%">
              <el-option
                v-for="option in deviceTypeOptions"
                :key="option.value"
                :label="`${option.label}（${option.unit}）`"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="绑定农场" prop="farmId">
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
          <el-form-item label="绑定区域（可选）" prop="areaId">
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
          设备类型决定后续采集指标；设备列表和详情中的最新值来自环境采样记录，不存在真实在线心跳。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveDevice">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as devicesApi from '@/api/devices'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import {
  DEVICE_STATUS_OPTIONS,
  DEVICE_TYPE_OPTIONS,
  deviceStatusLabel,
  deviceStatusTagType,
  formatMetricValue,
  metricLabel,
} from '@/utils/monitoring'
import { loadAreaOptions } from '@/utils/monitoringOptions'
import { loadFarmOptions } from '@/utils/plantingOptions'

const authStore = useAuthStore()
const deviceTypeOptions = DEVICE_TYPE_OPTIONS
const deviceStatusOptions = DEVICE_STATUS_OPTIONS

const loading = ref(false)
const devices = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  keyword: '',
  farmId: null,
  areaId: null,
  type: '',
  status: '',
})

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
  deviceNo: '',
  name: '',
  type: '',
  farmId: null,
  areaId: null,
  remark: '',
})

let filterAreaSeq = 0
let formAreaSeq = 0

const canCreateDevice = computed(() => authStore.can('device:create'))
const canUpdateDevice = computed(() => authStore.can('device:update'))
const canStatusDevice = computed(() => authStore.can('device:status'))
const canDeleteDevice = computed(() => authStore.can('device:delete'))
const canManageDevice = computed(
  () => canUpdateDevice.value || canStatusDevice.value || canDeleteDevice.value,
)
const formAreaPlaceholder = computed(() => {
  if (!form.farmId) return '请先选择农场'
  if (formAreasLoading.value) return '加载中...'
  if (formAreas.value.length === 0) return '暂无区域，可不选择'
  return '可选，须属于所选农场'
})

const rules = {
  deviceNo: [
    { required: true, message: '请输入设备编号', trigger: 'blur' },
    { max: 50, message: '设备编号不能超过 50 个字符', trigger: 'blur' },
  ],
  name: [
    { required: true, message: '请输入设备名称', trigger: 'blur' },
    { max: 100, message: '设备名称不能超过 100 个字符', trigger: 'blur' },
  ],
  type: [{ required: true, message: '请选择设备类型', trigger: 'change' }],
  farmId: [{ required: true, message: '请选择绑定农场', trigger: 'change' }],
  remark: [{ max: 255, message: '备注不能超过 255 个字符', trigger: 'blur' }],
}

async function loadFarms() {
  try {
    farmOptions.value = await loadFarmOptions()
  } catch (error) {
    ElMessage.error(error.message || '加载农场选项失败')
  }
}

async function loadDevices() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.areaId) params.areaId = filters.areaId
    if (filters.type) params.type = filters.type
    if (filters.status) params.status = filters.status
    const data = await devicesApi.listDevices(params)
    devices.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载设备失败')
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
  loadDevices()
}

function handleReset() {
  filters.keyword = ''
  filters.farmId = null
  filters.areaId = null
  filters.type = ''
  filters.status = ''
  filterAreas.value = []
  filterAreaSeq += 1
  pagination.page = 1
  loadDevices()
}

function handleSizeChange() {
  pagination.page = 1
  loadDevices()
}

function handleFilterFarmChange(farmId) {
  filters.areaId = null
  loadFilterAreas(farmId)
}

function resetForm() {
  Object.assign(form, {
    id: null,
    deviceNo: '',
    name: '',
    type: '',
    farmId: null,
    areaId: null,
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
    deviceNo: row.deviceNo,
    name: row.name,
    type: row.type,
    farmId: row.farmId,
    areaId: row.areaId,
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

async function saveDevice() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    const payload = {
      deviceNo: form.deviceNo.trim(),
      name: form.name.trim(),
      type: form.type,
      farmId: form.farmId,
      areaId: form.areaId || null,
      remark: form.remark.trim(),
    }
    if (dialogMode.value === 'create') {
      await devicesApi.createDevice(payload)
      ElMessage.success('模拟设备创建成功')
      pagination.page = 1
    } else {
      await devicesApi.updateDevice(form.id, payload)
      ElMessage.success('模拟设备已更新')
    }
    dialogVisible.value = false
    await loadDevices()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row) {
  const nextStatus = row.status === 'active' ? 'disabled' : 'active'
  const actionText = nextStatus === 'active' ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `${actionText}设备“${row.deviceNo}”后，${
        nextStatus === 'active'
          ? '设备将参与后续环境采样。'
          : '设备将不再产生新的采样，历史数据保留。'
      }`,
      `${actionText}设备`,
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
    await devicesApi.updateDeviceStatus(row.id, nextStatus)
    ElMessage.success(`设备已${actionText}`)
    await loadDevices()
  } catch (error) {
    ElMessage.error(error.message || `${actionText}失败，请稍后重试`)
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除模拟设备“${row.deviceNo}”吗？存在环境数据或预警记录时不能删除。`,
      '删除模拟设备',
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
    await devicesApi.deleteDevice(row.id)
    ElMessage.success('模拟设备已删除')
    if (devices.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadDevices()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  await Promise.all([loadFarms(), loadDevices()])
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
  margin-bottom: 16px;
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

.keyword-input {
  width: 200px;
}

.filter-select {
  width: 135px;
}

.type-select {
  width: 110px;
}

.status-select {
  width: 100px;
}

.device-cell,
.location-cell,
.latest-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.device-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.device-cell strong,
.location-cell span,
.latest-cell span {
  color: #274836;
  font-size: 14px;
}

.device-cell small,
.location-cell small,
.latest-cell small,
.empty-text {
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
  .keyword-input,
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

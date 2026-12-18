<template>
  <div class="planting-panel">
    <div class="tab-toolbar">
      <div class="toolbar-left">
        <el-input
          v-model="filters.keyword"
          clearable
          placeholder="搜索计划名称"
          class="keyword-input"
          @keyup.enter="handleSearch"
        >
          <template #prefix>
            <el-icon><Search /></el-icon>
          </template>
        </el-input>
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
          v-model="filters.farmId"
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
        <el-select v-model="filters.status" clearable placeholder="状态" class="status-select">
          <el-option
            v-for="option in planStatusOptions"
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
          :disabled="canCreatePlan && canUseOptions"
          :content="
            canCreatePlan
              ? '请先在农场与区域、农作物档案中维护可选数据'
              : '当前账号没有新增种植计划权限'
          "
          placement="top"
        >
          <span>
            <el-button
              v-if="canCreatePlan"
              type="primary"
              :disabled="!canUseOptions"
              @click="openCreate"
            >
              <el-icon><Plus /></el-icon>
              新增计划
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <el-table v-loading="loading" :data="plans" stripe empty-text="暂无种植计划">
      <el-table-column label="计划名称" min-width="180">
        <template #default="{ row }">
          <div class="name-cell">
            <strong>{{ row.name }}</strong>
            <small>{{ row.managerName || '未填写负责人' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="作物" min-width="110">
        <template #default="{ row }">{{ row.cropName || '-' }}</template>
      </el-table-column>
      <el-table-column label="种植位置" min-width="160">
        <template #default="{ row }">
          <div class="location-cell">
            <span>{{ row.farmName || '-' }}</span>
            <small>{{ row.areaName || '农场层级' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="计划面积" width="110">
        <template #default="{ row }">{{ row.plannedArea }} 亩</template>
      </el-table-column>
      <el-table-column label="计划周期" min-width="200">
        <template #default="{ row }">{{ row.startDate }} 至 {{ row.endDate }}</template>
      </el-table-column>
      <el-table-column label="状态" width="90">
        <template #default="{ row }">
          <el-tag :type="planStatusTagType(row.status)" size="small">
            {{ planStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="160" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button v-if="canUpdatePlan" link type="primary" @click="openEdit(row)">
              编辑
            </el-button>
            <el-button v-if="canDeletePlan" link type="danger" @click="deleteRow(row)">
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
        @current-change="loadPlans"
      />
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新增种植计划' : '编辑种植计划'"
      width="760px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="计划名称" prop="name">
            <el-input v-model="form.name" maxlength="100" placeholder="请输入计划名称" />
          </el-form-item>
          <el-form-item label="负责人" prop="managerName">
            <el-input v-model="form.managerName" maxlength="50" placeholder="选填" />
          </el-form-item>
          <el-form-item label="作物" prop="cropId">
            <el-select
              v-model="form.cropId"
              filterable
              placeholder="请选择作物"
              style="width: 100%"
            >
              <el-option
                v-for="crop in cropOptions"
                :key="crop.id"
                :label="crop.name"
                :value="crop.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="状态" prop="status">
            <el-select v-model="form.status" style="width: 100%">
              <el-option
                v-for="option in planStatusOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="农场" prop="farmId">
            <el-select
              v-model="form.farmId"
              filterable
              placeholder="请选择农场"
              style="width: 100%"
              @change="handleFarmChange"
            >
              <el-option
                v-for="farm in farmOptions"
                :key="farm.id"
                :label="farm.name"
                :value="farm.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="区域 / 地块（可选）" prop="areaId">
            <el-select
              v-model="form.areaId"
              :disabled="!form.farmId"
              :loading="areasLoading"
              clearable
              filterable
              :placeholder="areaPlaceholder"
              style="width: 100%"
            >
              <el-option
                v-for="area in areaOptions"
                :key="area.id"
                :label="area.name"
                :value="area.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="计划面积（亩）" prop="plannedArea">
            <el-input-number
              v-model="form.plannedArea"
              :min="0.01"
              :max="9999999999.99"
              :precision="2"
              :step="0.5"
              :value-on-clear="null"
              controls-position="right"
              placeholder="请输入计划面积"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="计划开始日期" prop="startDate">
            <el-date-picker
              v-model="form.startDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="请选择开始日期"
              style="width: 100%"
              @change="handleDateChange"
            />
          </el-form-item>
          <el-form-item label="计划结束日期" prop="endDate">
            <el-date-picker
              v-model="form.endDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="请选择结束日期"
              style="width: 100%"
              @change="handleDateChange"
            />
          </el-form-item>
        </div>
        <el-form-item label="备注" prop="remark">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="选填"
          />
        </el-form-item>
        <p class="form-tip">
          区域为可选项，选择时必须属于所选农场；本版种植计划与批次相互独立维护。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="savePlan">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as farmAreasApi from '@/api/farmAreas'
import * as plantingPlansApi from '@/api/plantingPlans'
import { useAuthStore } from '@/stores/auth'
import { PLAN_STATUS_OPTIONS, planStatusLabel, planStatusTagType } from '@/utils/planting'
import { loadCropOptions, loadFarmOptions } from '@/utils/plantingOptions'

const authStore = useAuthStore()
const planStatusOptions = PLAN_STATUS_OPTIONS

const loading = ref(false)
const plans = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ keyword: '', cropId: null, farmId: null, status: '' })

const cropOptions = ref([])
const farmOptions = ref([])

const dialogVisible = ref(false)
const dialogMode = ref('create')
const formRef = ref()
const saving = ref(false)
const areaOptions = ref([])
const areasLoading = ref(false)
const form = reactive({
  id: null,
  name: '',
  cropId: null,
  farmId: null,
  areaId: null,
  plannedArea: null,
  startDate: null,
  endDate: null,
  managerName: '',
  status: 'planned',
  remark: '',
})

let areaRequestSeq = 0

const canCreatePlan = computed(() => authStore.can('planting-plan:create'))
const canUpdatePlan = computed(() => authStore.can('planting-plan:update'))
const canDeletePlan = computed(() => authStore.can('planting-plan:delete'))
const canUseOptions = computed(() => cropOptions.value.length > 0 && farmOptions.value.length > 0)
const areaPlaceholder = computed(() => {
  if (!form.farmId) return '请先选择农场'
  if (areasLoading.value) return '加载中...'
  if (areaOptions.value.length === 0) return '暂无区域，可不选择'
  return '可选，须属于所选农场'
})

function validateEndDate(_rule, value, callback) {
  if (value && form.startDate && value < form.startDate) {
    callback(new Error('计划结束日期不能早于计划开始日期'))
    return
  }
  callback()
}

const rules = {
  name: [
    { required: true, message: '请输入计划名称', trigger: 'blur' },
    { max: 100, message: '计划名称不能超过 100 个字符', trigger: 'blur' },
  ],
  cropId: [{ required: true, message: '请选择作物', trigger: 'change' }],
  farmId: [{ required: true, message: '请选择农场', trigger: 'change' }],
  plannedArea: [{ required: true, message: '请输入计划面积', trigger: ['blur', 'change'] }],
  startDate: [{ required: true, message: '请选择计划开始日期', trigger: 'change' }],
  endDate: [
    { required: true, message: '请选择计划结束日期', trigger: 'change' },
    { validator: validateEndDate, trigger: 'change' },
  ],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
  managerName: [{ max: 50, message: '负责人不能超过 50 个字符', trigger: 'blur' }],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

async function loadOptions() {
  try {
    const [crops, farms] = await Promise.all([loadCropOptions(), loadFarmOptions()])
    cropOptions.value = crops
    farmOptions.value = farms
  } catch (error) {
    ElMessage.error(error.message || '加载作物或农场下拉数据失败')
  }
}

async function loadPlans() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.cropId) params.cropId = filters.cropId
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.status) params.status = filters.status
    const data = await plantingPlansApi.listPlantingPlans(params)
    plans.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载种植计划失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadPlans()
}

function handleReset() {
  filters.keyword = ''
  filters.cropId = null
  filters.farmId = null
  filters.status = ''
  pagination.page = 1
  loadPlans()
}

function handleSizeChange() {
  pagination.page = 1
  loadPlans()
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
    const data = await farmAreasApi.listFarmAreas({ farmId })
    if (seq !== areaRequestSeq) return
    areaOptions.value = data.list || []
  } catch (error) {
    if (seq !== areaRequestSeq) return
    ElMessage.error(error.message || '加载农场区域失败')
  } finally {
    if (seq === areaRequestSeq) areasLoading.value = false
  }
}

function resetForm() {
  Object.assign(form, {
    id: null,
    name: '',
    cropId: null,
    farmId: null,
    areaId: null,
    plannedArea: null,
    startDate: null,
    endDate: null,
    managerName: '',
    status: 'planned',
    remark: '',
  })
  areaOptions.value = []
  areaRequestSeq += 1
  areasLoading.value = false
}

function openCreate() {
  if (!canUseOptions.value) {
    ElMessage.warning('请先维护农场和作物档案')
    return
  }
  dialogMode.value = 'create'
  resetForm()
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

async function openEdit(row) {
  dialogMode.value = 'edit'
  Object.assign(form, {
    id: row.id,
    name: row.name,
    cropId: row.cropId,
    farmId: row.farmId,
    areaId: row.areaId,
    plannedArea: row.plannedArea,
    startDate: row.startDate,
    endDate: row.endDate,
    managerName: row.managerName || '',
    status: row.status,
    remark: row.remark || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
  await loadAreas(row.farmId)
}

function handleFarmChange(farmId) {
  form.areaId = null
  loadAreas(farmId)
}

function handleDateChange() {
  if (form.startDate && form.endDate) {
    formRef.value?.validateField('endDate').catch(() => {})
  }
}

async function savePlan() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    const payload = {
      name: form.name.trim(),
      cropId: form.cropId,
      farmId: form.farmId,
      areaId: form.areaId || null,
      plannedArea: form.plannedArea ?? null,
      startDate: form.startDate,
      endDate: form.endDate,
      managerName: form.managerName.trim(),
      status: form.status,
      remark: form.remark.trim(),
    }
    if (dialogMode.value === 'create') {
      await plantingPlansApi.createPlantingPlan(payload)
      ElMessage.success('种植计划创建成功')
      pagination.page = 1
    } else {
      await plantingPlansApi.updatePlantingPlan(form.id, payload)
      ElMessage.success('种植计划已更新')
    }
    dialogVisible.value = false
    await loadPlans()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除种植计划“${row.name}”吗？本版种植计划不与种植批次强制关联，删除计划不会影响已有批次。`,
      '删除种植计划',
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
    await plantingPlansApi.deletePlantingPlan(row.id)
    ElMessage.success('种植计划已删除')
    if (plans.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadPlans()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  await Promise.all([loadPlans(), loadOptions()])
})
</script>

<style scoped>
.planting-panel {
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
  width: 220px;
}

.filter-select {
  width: 140px;
}

.status-select {
  width: 110px;
}

.name-cell,
.location-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.name-cell strong,
.location-cell span {
  color: #274836;
  font-size: 14px;
}

.name-cell small,
.location-cell small {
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

@media (max-width: 860px) {
  .keyword-input,
  .filter-select,
  .status-select {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }

  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

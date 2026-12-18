<template>
  <div class="planting-panel">
    <div class="tab-toolbar">
      <div class="toolbar-left">
        <el-input
          v-model="filters.keyword"
          clearable
          placeholder="搜索批次编号或名称"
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
            v-for="option in batchStatusOptions"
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
          start-placeholder="种植开始日期"
          end-placeholder="种植结束日期"
          unlink-panels
          class="date-range"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
      <div v-if="!traceOnly" class="toolbar-right">
        <el-tooltip
          :disabled="canCreateBatch && canUseOptions"
          :content="
            canCreateBatch
              ? '请先在农场与区域、农作物档案中维护可选数据'
              : '当前账号没有新增种植批次权限'
          "
          placement="top"
        >
          <span>
            <el-button
              v-if="canCreateBatch"
              type="primary"
              :disabled="!canUseOptions"
              @click="openCreate"
            >
              <el-icon><Plus /></el-icon>
              新增批次
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <el-table v-loading="loading" :data="batches" stripe empty-text="暂无种植批次">
      <el-table-column label="批次" min-width="200">
        <template #default="{ row }">
          <div class="batch-cell">
            <strong>{{ row.batchNo }}</strong>
            <small>{{ row.name }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="作物" min-width="105">
        <template #default="{ row }">{{ row.cropName || '-' }}</template>
      </el-table-column>
      <el-table-column label="种植位置" min-width="150">
        <template #default="{ row }">
          <div class="location-cell">
            <span>{{ row.farmName || '-' }}</span>
            <small>{{ row.areaName || '农场层级' }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="种植信息" width="130">
        <template #default="{ row }">
          <div class="info-cell">
            <span>{{ row.plantingDate }}</span>
            <small>{{ row.area }} 亩</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="预计采收" width="110">
        <template #default="{ row }">{{ row.expectedHarvestDate || '-' }}</template>
      </el-table-column>
      <el-table-column label="状态" width="88">
        <template #default="{ row }">
          <el-tag :type="batchStatusTagType(row.status)" size="small">
            {{ batchStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="关联记录" width="110">
        <template #default="{ row }">
          <div class="record-cell">
            <span>农事 {{ row.farmingRecordCount }}</span>
            <span>采收 {{ row.harvestRecordCount }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" :width="traceOnly ? 100 : 180" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button v-if="canViewBatch" link type="primary" @click="openTrace(row)">
              追溯
            </el-button>
            <el-button
              v-if="canUpdateBatch && !traceOnly"
              link
              type="primary"
              @click="openEdit(row)"
            >
              编辑
            </el-button>
            <el-button
              v-if="canDeleteBatch && !traceOnly"
              link
              type="danger"
              @click="deleteRow(row)"
            >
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
        @current-change="loadBatches"
      />
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新增种植批次' : '编辑种植批次'"
      width="780px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="批次编号" prop="batchNo">
            <el-input v-model="form.batchNo" maxlength="50" :placeholder="batchNoPlaceholder" />
          </el-form-item>
          <el-form-item label="批次名称" prop="name">
            <el-input v-model="form.name" maxlength="100" placeholder="请输入批次名称" />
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
          <el-form-item label="状态" prop="status">
            <el-select v-model="form.status" style="width: 100%">
              <el-option
                v-for="option in batchStatusOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="种植日期" prop="plantingDate">
            <el-date-picker
              v-model="form.plantingDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="请选择种植日期"
              style="width: 100%"
              @change="handlePlantingDateChange"
            />
          </el-form-item>
          <el-form-item label="种植面积（亩）" prop="area">
            <el-input-number
              v-model="form.area"
              :min="0.01"
              :max="9999999999.99"
              :precision="2"
              :step="0.5"
              :value-on-clear="null"
              controls-position="right"
              placeholder="请输入种植面积"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="预计采收日期" prop="expectedHarvestDate">
            <el-date-picker
              v-model="form.expectedHarvestDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="选填"
              style="width: 100%"
              @change="handlePlantingDateChange"
            />
          </el-form-item>
          <el-form-item label="负责人" prop="managerName">
            <el-input v-model="form.managerName" maxlength="50" placeholder="选填" />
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
          批次编号可留空由系统生成；区域为可选项，选择时必须属于所选农场。批次存在农事记录或采收记录时不可删除。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveBatch">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="traceVisible" title="批次全过程追溯" size="620px" destroy-on-close>
      <div v-loading="traceLoading" class="trace-body">
        <template v-if="traceData">
          <div class="trace-head">
            <div>
              <span class="trace-eyebrow">种植批次</span>
              <h3>{{ traceData.batch.batchNo }}</h3>
              <p>{{ traceData.batch.name }}</p>
            </div>
            <el-tag :type="batchStatusTagType(traceData.batch.status)" effect="plain">
              {{ batchStatusLabel(traceData.batch.status) }}
            </el-tag>
          </div>

          <div class="summary-grid">
            <div class="summary-card">
              <span>农事记录</span>
              <strong>{{ traceData.summary.farmingRecordCount }}</strong>
            </div>
            <div class="summary-card">
              <span>采收记录</span>
              <strong>{{ traceData.summary.harvestRecordCount }}</strong>
            </div>
            <div class="summary-card">
              <span>采收面积合计</span>
              <strong>{{ traceData.summary.harvestAreaTotal }} 亩</strong>
            </div>
            <div class="summary-card">
              <span>产量合计</span>
              <strong>{{ traceData.summary.harvestYieldTotal }} kg</strong>
            </div>
            <div class="summary-card">
              <span>平均亩产</span>
              <strong>
                {{
                  traceData.summary.averageYield === null
                    ? '-'
                    : `${traceData.summary.averageYield} kg/亩`
                }}
              </strong>
            </div>
          </div>

          <div class="trace-section-title">基础信息</div>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="作物">
              {{ traceData.batch.cropName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="种植位置">
              {{ traceData.batch.farmName || '-' }} /
              {{ traceData.batch.areaName || '农场层级' }}
            </el-descriptions-item>
            <el-descriptions-item label="种植日期">
              {{ traceData.batch.plantingDate }}
            </el-descriptions-item>
            <el-descriptions-item label="种植面积">
              {{ traceData.batch.area }} 亩
            </el-descriptions-item>
            <el-descriptions-item label="预计采收日期">
              {{ traceData.batch.expectedHarvestDate || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="负责人">
              {{ traceData.batch.managerName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="备注" :span="2">
              {{ traceData.batch.remark || '-' }}
            </el-descriptions-item>
          </el-descriptions>

          <div class="trace-section-title">
            统一时间轴
            <small>农事与采收记录合并展示，按时间倒序</small>
          </div>
          <el-timeline v-if="traceData.timeline.length > 0" class="trace-timeline">
            <el-timeline-item
              v-for="item in traceData.timeline"
              :key="`${item.source}-${item.id}`"
              :timestamp="traceTime(item)"
              placement="top"
            >
              <div class="timeline-card">
                <div class="timeline-head">
                  <el-tag :type="item.source === 'harvest' ? 'success' : 'info'" size="small">
                    {{ item.source === 'harvest' ? '采收' : '农事' }}
                  </el-tag>
                  <strong v-if="item.source === 'farming'">
                    {{ farmingTypeLabel(item.type) }}
                  </strong>
                  <strong v-else>采收记录</strong>
                </div>
                <template v-if="item.source === 'farming'">
                  <p class="timeline-content">{{ item.content }}</p>
                  <p v-if="item.material || item.dosage" class="timeline-extra">
                    <span v-if="item.material">物料：{{ item.material }}</span>
                    <span v-if="item.dosage">用量：{{ item.dosage }}</span>
                  </p>
                </template>
                <template v-else>
                  <p class="timeline-content">
                    采收面积 {{ item.harvestArea }} 亩，产量 {{ item.yield }} kg
                  </p>
                </template>
                <p class="timeline-meta">操作人：{{ item.operatorName || '-' }}</p>
                <p v-if="item.remark" class="timeline-extra">备注：{{ item.remark }}</p>
              </div>
            </el-timeline-item>
          </el-timeline>
          <el-empty v-else description="该批次暂无农事或采收记录" :image-size="90" />
          <p class="trace-note">
            时间轴由后端合并农事记录与采收记录生成；记录数量直接取自数据库，采收面积合计为各次采收记录面积之和。
          </p>
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as farmAreasApi from '@/api/farmAreas'
import * as plantingBatchesApi from '@/api/plantingBatches'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import {
  BATCH_STATUS_OPTIONS,
  batchStatusLabel,
  batchStatusTagType,
  farmingTypeLabel,
} from '@/utils/planting'
import { loadCropOptions, loadFarmOptions } from '@/utils/plantingOptions'

const authStore = useAuthStore()
const batchStatusOptions = BATCH_STATUS_OPTIONS

defineProps({
  traceOnly: {
    type: Boolean,
    default: false,
  },
})

const loading = ref(false)
const batches = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  keyword: '',
  cropId: null,
  farmId: null,
  status: '',
  dateRange: null,
})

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
  batchNo: '',
  name: '',
  cropId: null,
  farmId: null,
  areaId: null,
  plantingDate: null,
  area: null,
  expectedHarvestDate: null,
  status: 'planned',
  managerName: '',
  remark: '',
})

const traceVisible = ref(false)
const traceLoading = ref(false)
const traceData = ref(null)

let areaRequestSeq = 0

const canCreateBatch = computed(() => authStore.can('planting-batch:create'))
const canUpdateBatch = computed(() => authStore.can('planting-batch:update'))
const canDeleteBatch = computed(() => authStore.can('planting-batch:delete'))
const canViewBatch = computed(() => authStore.can('planting-batch:view'))
const canUseOptions = computed(() => cropOptions.value.length > 0 && farmOptions.value.length > 0)
const batchNoPlaceholder = computed(() =>
  dialogMode.value === 'create' ? '留空由系统自动生成' : '留空表示保持当前编号',
)
const areaPlaceholder = computed(() => {
  if (!form.farmId) return '请先选择农场'
  if (areasLoading.value) return '加载中...'
  if (areaOptions.value.length === 0) return '暂无区域，可不选择'
  return '可选，须属于所选农场'
})

function validateExpectedDate(_rule, value, callback) {
  if (value && form.plantingDate && value < form.plantingDate) {
    callback(new Error('预计采收日期不能早于种植日期'))
    return
  }
  callback()
}

const rules = {
  batchNo: [{ max: 50, message: '批次编号不能超过 50 个字符', trigger: 'blur' }],
  name: [
    { required: true, message: '请输入批次名称', trigger: 'blur' },
    { max: 100, message: '批次名称不能超过 100 个字符', trigger: 'blur' },
  ],
  cropId: [{ required: true, message: '请选择作物', trigger: 'change' }],
  farmId: [{ required: true, message: '请选择农场', trigger: 'change' }],
  plantingDate: [{ required: true, message: '请选择种植日期', trigger: 'change' }],
  area: [{ required: true, message: '请输入种植面积', trigger: ['blur', 'change'] }],
  expectedHarvestDate: [{ validator: validateExpectedDate, trigger: 'change' }],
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

async function loadBatches() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.cropId) params.cropId = filters.cropId
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.status) params.status = filters.status
    if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
      params.startDate = filters.dateRange[0]
      params.endDate = filters.dateRange[1]
    }
    const data = await plantingBatchesApi.listPlantingBatches(params)
    batches.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载种植批次失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadBatches()
}

function handleReset() {
  filters.keyword = ''
  filters.cropId = null
  filters.farmId = null
  filters.status = ''
  filters.dateRange = null
  pagination.page = 1
  loadBatches()
}

function handleSizeChange() {
  pagination.page = 1
  loadBatches()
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
    batchNo: '',
    name: '',
    cropId: null,
    farmId: null,
    areaId: null,
    plantingDate: null,
    area: null,
    expectedHarvestDate: null,
    status: 'planned',
    managerName: '',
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
    batchNo: row.batchNo,
    name: row.name,
    cropId: row.cropId,
    farmId: row.farmId,
    areaId: row.areaId,
    plantingDate: row.plantingDate,
    area: row.area,
    expectedHarvestDate: row.expectedHarvestDate,
    status: row.status,
    managerName: row.managerName || '',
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

function handlePlantingDateChange() {
  if (form.plantingDate && form.expectedHarvestDate) {
    formRef.value?.validateField('expectedHarvestDate').catch(() => {})
  }
}

async function saveBatch() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    const payload = {
      batchNo: form.batchNo.trim(),
      name: form.name.trim(),
      cropId: form.cropId,
      farmId: form.farmId,
      areaId: form.areaId || null,
      plantingDate: form.plantingDate,
      area: form.area ?? null,
      expectedHarvestDate: form.expectedHarvestDate || null,
      status: form.status,
      managerName: form.managerName.trim(),
      remark: form.remark.trim(),
    }
    if (dialogMode.value === 'create') {
      await plantingBatchesApi.createPlantingBatch(payload)
      ElMessage.success('种植批次创建成功')
      pagination.page = 1
    } else {
      await plantingBatchesApi.updatePlantingBatch(form.id, payload)
      ElMessage.success('种植批次已更新')
    }
    dialogVisible.value = false
    await loadBatches()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除种植批次“${row.batchNo}”吗？存在农事记录或采收记录的批次不能删除。`,
      '删除种植批次',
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
    await plantingBatchesApi.deletePlantingBatch(row.id)
    ElMessage.success('种植批次已删除')
    if (batches.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadBatches()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

async function openTrace(row) {
  traceVisible.value = true
  traceData.value = null
  traceLoading.value = true
  try {
    traceData.value = await plantingBatchesApi.getPlantingBatchTrace(row.id)
  } catch (error) {
    ElMessage.error(error.message || '加载批次追溯失败')
    traceVisible.value = false
  } finally {
    traceLoading.value = false
  }
}

function traceTime(item) {
  if (item.source === 'harvest') return item.time
  return formatDateTimeShort(item.time)
}

onMounted(async () => {
  await Promise.all([loadBatches(), loadOptions()])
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
  width: 180px;
}

.filter-select {
  width: 110px;
}

.status-select {
  width: 100px;
}

.date-range {
  width: 240px;
}

.batch-cell,
.location-cell,
.info-cell,
.record-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.batch-cell strong,
.location-cell span,
.info-cell span {
  color: #274836;
  font-size: 14px;
}

.batch-cell small,
.location-cell small,
.info-cell small,
.record-cell {
  color: #8fa096;
  font-size: 12px;
}

.record-cell span:first-child {
  color: #557263;
}

.record-cell span:last-child {
  color: #a4743f;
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

.trace-body {
  min-height: 240px;
  padding: 0 4px 18px;
}

.trace-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 4px 0 18px;
  border-bottom: 1px solid #edf2ee;
}

.trace-eyebrow {
  color: #93a49a;
  font-size: 12px;
}

.trace-head h3 {
  margin: 6px 0 4px;
  color: #214330;
  font-size: 22px;
  letter-spacing: 0.5px;
}

.trace-head p {
  margin: 0;
  color: #6d8275;
  font-size: 14px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 18px 0;
}

.summary-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.summary-card span {
  color: #8a9c91;
  font-size: 12px;
}

.summary-card strong {
  color: #2b5a3e;
  font-size: 18px;
}

.trace-section-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 22px 0 12px;
  color: #284b39;
  font-size: 14px;
  font-weight: 600;
}

.trace-section-title small {
  color: #98a89e;
  font-size: 12px;
  font-weight: 400;
}

.trace-timeline {
  padding-left: 2px;
}

.timeline-card {
  padding: 2px 0 12px;
}

.timeline-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.timeline-head strong {
  color: #2d503c;
  font-size: 14px;
}

.timeline-content {
  margin: 10px 0 6px;
  color: #415b4b;
  font-size: 14px;
  line-height: 1.6;
}

.timeline-meta,
.timeline-extra {
  margin: 4px 0 0;
  color: #8a9c91;
  font-size: 12px;
  line-height: 1.6;
}

.timeline-extra span + span {
  margin-left: 14px;
}

.trace-note {
  margin: 18px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f1f7f2;
  color: #7c9184;
  font-size: 12px;
  line-height: 1.7;
}

@media (max-width: 1100px) {
  .date-range {
    width: 100%;
  }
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

  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

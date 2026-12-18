<template>
  <div class="record-panel">
    <div class="tab-toolbar">
      <div class="toolbar-left">
        <el-select
          v-model="filters.batchId"
          clearable
          filterable
          placeholder="种植批次"
          class="batch-select"
        >
          <el-option
            v-for="batch in batchOptions"
            :key="batch.id"
            :label="plantingBatchOptionLabel(batch)"
            :value="batch.id"
          />
        </el-select>
        <el-select v-model="filters.type" clearable placeholder="农事类型" class="type-select">
          <el-option
            v-for="option in farmingTypeOptions"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-date-picker
          v-model="filters.timeRange"
          type="datetimerange"
          value-format="YYYY-MM-DD HH:mm:ss"
          format="YYYY-MM-DD HH:mm"
          range-separator="至"
          start-placeholder="作业开始时间"
          end-placeholder="作业结束时间"
          unlink-panels
          class="time-range"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
      <div class="toolbar-right">
        <el-tooltip
          :disabled="canCreateRecord && batchOptions.length > 0"
          :content="canCreateRecord ? '请先创建种植批次' : '当前账号没有新增农事记录权限'"
          placement="top"
        >
          <span>
            <el-button
              v-if="canCreateRecord"
              type="primary"
              :disabled="batchOptions.length === 0"
              @click="openCreate"
            >
              <el-icon><Plus /></el-icon>
              新增农事记录
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <el-table v-loading="loading" :data="records" stripe empty-text="暂无农事记录">
      <el-table-column label="作业时间" width="155">
        <template #default="{ row }">
          {{ formatDateTimeShort(row.operationTime) }}
        </template>
      </el-table-column>
      <el-table-column label="种植批次" min-width="205">
        <template #default="{ row }">
          <div class="batch-cell">
            <strong>{{ row.batchNo || '-' }}</strong>
            <small>
              {{ row.batchName || '-' }}
              <span v-if="row.cropName"> · {{ row.cropName }}</span>
            </small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="类型" width="90">
        <template #default="{ row }">
          <el-tag :type="farmingTypeTagType(row.type)" size="small">
            {{ farmingTypeLabel(row.type) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="作业人" width="105">
        <template #default="{ row }">{{ row.operatorName || '-' }}</template>
      </el-table-column>
      <el-table-column label="作业内容" min-width="230">
        <template #default="{ row }">
          <div class="content-cell">
            <span>{{ row.content }}</span>
            <small v-if="row.material || row.dosage">
              {{ row.material || '未填物料' }}
              <template v-if="row.dosage"> · {{ row.dosage }}</template>
            </small>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="备注" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">{{ row.remark || '-' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button v-if="canUpdateRecord" link type="primary" @click="openEdit(row)">
              编辑
            </el-button>
            <el-button v-if="canDeleteRecord" link type="danger" @click="deleteRow(row)">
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
        @current-change="loadRecords"
      />
    </div>

    <el-dialog
      v-model="dialogVisible"
      :title="dialogMode === 'create' ? '新增农事记录' : '编辑农事记录'"
      width="760px"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="关联批次" prop="batchId">
            <el-select
              v-model="form.batchId"
              filterable
              placeholder="请选择种植批次"
              style="width: 100%"
            >
              <el-option
                v-for="batch in batchOptions"
                :key="batch.id"
                :label="plantingBatchOptionLabel(batch)"
                :value="batch.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="农事类型" prop="type">
            <el-select v-model="form.type" placeholder="请选择类型" style="width: 100%">
              <el-option
                v-for="option in farmingTypeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="作业时间" prop="operationTime">
            <el-date-picker
              v-model="form.operationTime"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              format="YYYY-MM-DD HH:mm:ss"
              placeholder="请选择作业时间"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="作业人" prop="operatorName">
            <el-input v-model="form.operatorName" maxlength="50" placeholder="请输入作业人" />
          </el-form-item>
        </div>
        <el-form-item label="作业内容" prop="content">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="请输入作业内容"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="使用物料" prop="material">
            <el-input v-model="form.material" maxlength="100" placeholder="选填，如复合肥" />
          </el-form-item>
          <el-form-item label="用量" prop="dosage">
            <el-input
              v-model="form.dosage"
              maxlength="100"
              placeholder="选填，可包含单位，如 20kg/亩"
            />
          </el-form-item>
        </div>
        <el-form-item label="备注" prop="remark">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="选填"
          />
        </el-form-item>
        <p class="form-tip">农事记录会同步进入批次追溯时间轴；删除记录不会改变批次状态。</p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveRecord">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import * as farmingRecordsApi from '@/api/farmingRecords'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeInput, formatDateTimeShort } from '@/utils/format'
import {
  FARMING_TYPE_OPTIONS,
  farmingTypeLabel,
  farmingTypeTagType,
  plantingBatchOptionLabel,
} from '@/utils/planting'
import { loadBatchOptions } from '@/utils/plantingOptions'

const authStore = useAuthStore()
const farmingTypeOptions = FARMING_TYPE_OPTIONS

const loading = ref(false)
const records = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ batchId: null, type: '', timeRange: null })

const batchOptions = ref([])

const dialogVisible = ref(false)
const dialogMode = ref('create')
const formRef = ref()
const saving = ref(false)
const form = reactive({
  id: null,
  batchId: null,
  type: '',
  operationTime: null,
  operatorName: '',
  content: '',
  material: '',
  dosage: '',
  remark: '',
})

const canCreateRecord = computed(() => authStore.can('farming-record:create'))
const canUpdateRecord = computed(() => authStore.can('farming-record:update'))
const canDeleteRecord = computed(() => authStore.can('farming-record:delete'))

const rules = {
  batchId: [{ required: true, message: '请选择种植批次', trigger: 'change' }],
  type: [{ required: true, message: '请选择农事类型', trigger: 'change' }],
  operationTime: [{ required: true, message: '请选择作业时间', trigger: 'change' }],
  operatorName: [
    { required: true, message: '请输入作业人', trigger: 'blur' },
    { max: 50, message: '作业人不能超过 50 个字符', trigger: 'blur' },
  ],
  content: [
    { required: true, message: '请输入作业内容', trigger: 'blur' },
    { max: 500, message: '作业内容不能超过 500 个字符', trigger: 'blur' },
  ],
  material: [{ max: 100, message: '使用物料不能超过 100 个字符', trigger: 'blur' }],
  dosage: [{ max: 100, message: '用量不能超过 100 个字符', trigger: 'blur' }],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

async function loadRecords() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.batchId) params.batchId = filters.batchId
    if (filters.type) params.type = filters.type
    if (Array.isArray(filters.timeRange) && filters.timeRange.length === 2) {
      params.startTime = filters.timeRange[0]
      params.endTime = filters.timeRange[1]
    }
    const data = await farmingRecordsApi.listFarmingRecords(params)
    records.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载农事记录失败')
  } finally {
    loading.value = false
  }
}

async function loadBatches() {
  try {
    batchOptions.value = await loadBatchOptions()
  } catch (error) {
    ElMessage.error(error.message || '加载种植批次选项失败')
  }
}

function handleSearch() {
  pagination.page = 1
  loadRecords()
}

function handleReset() {
  filters.batchId = null
  filters.type = ''
  filters.timeRange = null
  pagination.page = 1
  loadRecords()
}

function handleSizeChange() {
  pagination.page = 1
  loadRecords()
}

function resetForm() {
  Object.assign(form, {
    id: null,
    batchId: null,
    type: '',
    operationTime: null,
    operatorName: authStore.displayName || '',
    content: '',
    material: '',
    dosage: '',
    remark: '',
  })
}

function openCreate() {
  if (batchOptions.value.length === 0) {
    ElMessage.warning('请先创建种植批次')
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
    batchId: row.batchId,
    type: row.type,
    operationTime: formatDateTimeInput(row.operationTime),
    operatorName: row.operatorName || '',
    content: row.content || '',
    material: row.material || '',
    dosage: row.dosage || '',
    remark: row.remark || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

async function saveRecord() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    const payload = {
      batchId: form.batchId,
      type: form.type,
      operationTime: form.operationTime,
      operatorName: form.operatorName.trim(),
      content: form.content.trim(),
      material: form.material.trim(),
      dosage: form.dosage.trim(),
      remark: form.remark.trim(),
    }
    if (dialogMode.value === 'create') {
      await farmingRecordsApi.createFarmingRecord(payload)
      ElMessage.success('农事记录创建成功')
      pagination.page = 1
    } else {
      await farmingRecordsApi.updateFarmingRecord(form.id, payload)
      ElMessage.success('农事记录已更新')
    }
    dialogVisible.value = false
    await loadRecords()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除这条${farmingTypeLabel(row.type)}农事记录吗？删除后批次追溯时间轴会同步减少。`,
      '删除农事记录',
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
    await farmingRecordsApi.deleteFarmingRecord(row.id)
    ElMessage.success('农事记录已删除')
    if (records.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadRecords()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  await Promise.all([loadRecords(), loadBatches()])
})
</script>

<style scoped>
.record-panel {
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

.batch-select {
  width: 200px;
}

.type-select {
  width: 120px;
}

.time-range {
  width: 360px;
}

.batch-cell,
.content-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.batch-cell strong,
.content-cell span {
  color: #274836;
  font-size: 14px;
}

.batch-cell small,
.content-cell small {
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

@media (max-width: 1150px) {
  .time-range {
    width: 100%;
  }
}

@media (max-width: 860px) {
  .batch-select,
  .type-select {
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

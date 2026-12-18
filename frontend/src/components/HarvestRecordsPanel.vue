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
        <el-date-picker
          v-model="filters.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="采收开始日期"
          end-placeholder="采收结束日期"
          unlink-panels
          class="date-range"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
      <div class="toolbar-right">
        <el-tooltip
          :disabled="canCreateRecord && batchOptions.length > 0"
          :content="canCreateRecord ? '请先创建种植批次' : '当前账号没有新增采收记录权限'"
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
              新增采收记录
            </el-button>
          </span>
        </el-tooltip>
      </div>
    </div>

    <el-table v-loading="loading" :data="records" stripe empty-text="暂无采收记录">
      <el-table-column label="采收日期" width="110">
        <template #default="{ row }">{{ row.harvestDate }}</template>
      </el-table-column>
      <el-table-column label="种植批次" min-width="210">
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
      <el-table-column label="采收面积" width="115">
        <template #default="{ row }">{{ row.harvestArea }} 亩</template>
      </el-table-column>
      <el-table-column label="产量" width="120">
        <template #default="{ row }">{{ row.yield }} kg</template>
      </el-table-column>
      <el-table-column label="采收人" width="105">
        <template #default="{ row }">{{ row.operatorName || '-' }}</template>
      </el-table-column>
      <el-table-column label="备注" min-width="150" show-overflow-tooltip>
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
      :title="dialogMode === 'create' ? '新增采收记录' : '编辑采收记录'"
      width="700px"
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
              @change="handleBatchChange"
            >
              <el-option
                v-for="batch in batchOptions"
                :key="batch.id"
                :label="plantingBatchOptionLabel(batch)"
                :value="batch.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="采收日期" prop="harvestDate">
            <el-date-picker
              v-model="form.harvestDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="请选择采收日期"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="采收面积（亩）" prop="harvestArea">
            <el-input-number
              v-model="form.harvestArea"
              :min="0"
              :max="9999999999.99"
              :precision="2"
              :step="0.5"
              :value-on-clear="null"
              controls-position="right"
              placeholder="请输入采收面积"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="产量（kg）" prop="yield">
            <el-input-number
              v-model="form.yield"
              :min="0"
              :max="9999999999.99"
              :precision="2"
              :step="10"
              :value-on-clear="null"
              controls-position="right"
              placeholder="请输入产量"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="采收人" prop="operatorName">
            <el-input v-model="form.operatorName" maxlength="50" placeholder="请输入采收人" />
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
        <p class="form-tip">
          采收记录独立保存，不写入农事记录；采收日期不得早于所选批次的种植日期。删除采收记录会影响批次产量和平均亩产汇总。
        </p>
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
import * as harvestRecordsApi from '@/api/harvestRecords'
import { useAuthStore } from '@/stores/auth'
import { plantingBatchOptionLabel } from '@/utils/planting'
import { loadBatchOptions } from '@/utils/plantingOptions'

const authStore = useAuthStore()

const loading = ref(false)
const records = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ batchId: null, dateRange: null })

const batchOptions = ref([])

const dialogVisible = ref(false)
const dialogMode = ref('create')
const formRef = ref()
const saving = ref(false)
const form = reactive({
  id: null,
  batchId: null,
  harvestDate: null,
  harvestArea: 0,
  yield: 0,
  operatorName: '',
  remark: '',
})

const canCreateRecord = computed(() => authStore.can('harvest-record:create'))
const canUpdateRecord = computed(() => authStore.can('harvest-record:update'))
const canDeleteRecord = computed(() => authStore.can('harvest-record:delete'))
const selectedBatch = computed(() => batchOptions.value.find((batch) => batch.id === form.batchId))

function createNonNegativeValidator(label) {
  return (_rule, value, callback) => {
    if (value === null || value === undefined || value === '') {
      callback(new Error(`请输入${label}`))
      return
    }
    if (Number(value) < 0) {
      callback(new Error(`${label}不能小于 0`))
      return
    }
    callback()
  }
}

function validateHarvestDate(_rule, value, callback) {
  if (value && selectedBatch.value?.plantingDate && value < selectedBatch.value.plantingDate) {
    callback(new Error('采收日期不能早于所选批次的种植日期'))
    return
  }
  callback()
}

const rules = {
  batchId: [{ required: true, message: '请选择种植批次', trigger: 'change' }],
  harvestDate: [
    { required: true, message: '请选择采收日期', trigger: 'change' },
    { validator: validateHarvestDate, trigger: 'change' },
  ],
  harvestArea: [{ validator: createNonNegativeValidator('采收面积'), trigger: ['blur', 'change'] }],
  yield: [{ validator: createNonNegativeValidator('产量'), trigger: ['blur', 'change'] }],
  operatorName: [
    { required: true, message: '请输入采收人', trigger: 'blur' },
    { max: 50, message: '采收人不能超过 50 个字符', trigger: 'blur' },
  ],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

async function loadRecords() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.batchId) params.batchId = filters.batchId
    if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
      params.startDate = filters.dateRange[0]
      params.endDate = filters.dateRange[1]
    }
    const data = await harvestRecordsApi.listHarvestRecords(params)
    records.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载采收记录失败')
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
  filters.dateRange = null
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
    harvestDate: null,
    harvestArea: 0,
    yield: 0,
    operatorName: authStore.displayName || '',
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
    harvestDate: row.harvestDate,
    harvestArea: row.harvestArea,
    yield: row.yield,
    operatorName: row.operatorName || '',
    remark: row.remark || '',
  })
  dialogVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function handleBatchChange() {
  if (form.harvestDate) {
    formRef.value?.validateField('harvestDate').catch(() => {})
  }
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
      harvestDate: form.harvestDate,
      harvestArea: form.harvestArea ?? 0,
      yield: form.yield ?? 0,
      operatorName: form.operatorName.trim(),
      remark: form.remark.trim(),
    }
    if (dialogMode.value === 'create') {
      await harvestRecordsApi.createHarvestRecord(payload)
      ElMessage.success('采收记录创建成功')
      pagination.page = 1
    } else {
      await harvestRecordsApi.updateHarvestRecord(form.id, payload)
      ElMessage.success('采收记录已更新')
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
      `确定删除这条采收记录吗？删除后批次追溯中的采收面积、产量和平均亩产会同步更新。`,
      '删除采收记录',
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
    await harvestRecordsApi.deleteHarvestRecord(row.id)
    ElMessage.success('采收记录已删除')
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

.date-range {
  width: 280px;
}

.batch-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.batch-cell strong {
  color: #274836;
  font-size: 14px;
}

.batch-cell small {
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
  .batch-select,
  .date-range {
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

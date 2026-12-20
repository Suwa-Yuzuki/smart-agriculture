<template>
  <el-dialog
    :model-value="modelValue"
    :title="record ? '编辑农事记录' : '新增农事记录'"
    width="760px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <div class="form-grid">
        <el-form-item label="关联批次" prop="batchId">
          <el-select
            v-model="form.batchId"
            filterable
            placeholder="请选择种植批次"
            :loading="batchesLoading"
            style="width: 100%"
            @change="handleBatchOrTypeChange"
          >
            <el-option
              v-for="batch in batchOptions"
              :key="batch.id"
              :label="`${batch.batchNo || '批次#' + batch.id} · ${batch.batchName || batch.name || ''}`"
              :value="batch.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="农事类型" prop="operationType">
          <el-select
            v-model="form.operationType"
            placeholder="请选择农事类型"
            style="width: 100%"
            @change="handleBatchOrTypeChange"
          >
            <el-option
              v-for="option in FARMING_OPERATION_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="按B模板填入（可选）" class="span-2">
          <div class="template-row">
            <el-select
              v-model="selectedTemplateId"
              clearable
              filterable
              :loading="suggestionsLoading"
              :disabled="!form.batchId || !form.operationType || suggestions.length === 0"
              placeholder="选择模板后带入日期、内容、物料与用量，可继续修正"
              style="flex: 1"
              @change="applyTemplate"
            >
              <el-option
                v-for="suggestion in suggestions"
                :key="suggestionKey(suggestion)"
                :label="templateLabel(suggestion)"
                :value="suggestion.templateId ?? suggestion.id"
              />
            </el-select>
            <el-tag v-if="sourceType === 'template'" type="success" effect="plain" size="small">
              来源：B模板
            </el-tag>
          </div>
          <p class="field-hint">
            {{ templateHint }}
          </p>
        </el-form-item>
        <el-form-item label="作业日期" prop="operationDate">
          <el-date-picker
            v-model="form.operationDate"
            type="date"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            placeholder="请选择作业日期"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="状态" prop="status">
          <el-select v-model="form.status" style="width: 100%">
            <el-option
              v-for="option in FARMING_STATUS_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="作业人（可多选）" prop="operatorUserIds" class="span-2">
          <el-select
            v-model="form.operatorUserIds"
            multiple
            filterable
            :loading="usersLoading"
            placeholder="至少选择一位作业人"
            style="width: 100%"
          >
            <el-option
              v-for="user in userOptions"
              :key="user.id"
              :label="`${user.name}（${user.username}）`"
              :value="user.id"
            />
          </el-select>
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
      <div class="form-grid three">
        <el-form-item label="使用物料" prop="material">
          <el-input v-model="form.material" maxlength="100" placeholder="如复合肥、尿素" />
        </el-form-item>
        <el-form-item label="用量（每亩）" prop="amountPerMu">
          <el-input-number
            v-model="form.amountPerMu"
            :min="0"
            :max="99999999.99"
            :precision="2"
            :step="1"
            :value-on-clear="null"
            controls-position="right"
            placeholder="留空表示不填写"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="用量单位" prop="amountUnit">
          <el-input v-model="form.amountUnit" maxlength="20" placeholder="kg/亩" />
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
        播种/定植模板的播种量留空，需据实填写；除草模板默认人工/机械除草 0 kg/亩，不自动生成化学除草剂用量。
      </p>
    </el-form>
    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as farmingRecordsApi from '@/api/farmingRecords'
import * as plantingBatchesApi from '@/api/plantingBatches'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf } from '@/utils/list'
import { loadUserOptions } from '@/utils/options'
import {
  FARMING_OPERATION_OPTIONS,
  FARMING_STATUS_OPTIONS,
} from '@/utils/v2'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  record: { type: Object, default: null },
  farmId: { type: [Number, String], default: null },
  regionId: { type: [Number, String], default: null },
  batchId: { type: [Number, String], default: null },
  portal: { type: String, default: 'user' },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const authStore = useAuthStore()
const formRef = ref()
const saving = ref(false)
const batchesLoading = ref(false)
const usersLoading = ref(false)
const suggestionsLoading = ref(false)
const batchOptions = ref([])
const userOptions = ref([])
const suggestions = ref([])
const selectedTemplateId = ref(null)
const sourceType = ref('manual')
const sourceTemplateId = ref(null)

const form = reactive({
  id: null,
  batchId: null,
  operationType: '',
  operationDate: null,
  operatorUserIds: [],
  content: '',
  material: '',
  amountPerMu: null,
  amountUnit: 'kg/亩',
  remark: '',
  status: 'done',
})

const rules = {
  batchId: [{ required: true, message: '请选择关联批次', trigger: 'change' }],
  operationType: [{ required: true, message: '请选择农事类型', trigger: 'change' }],
  operationDate: [{ required: true, message: '请选择作业日期', trigger: 'change' }],
  operatorUserIds: [
    {
      type: 'array',
      required: true,
      min: 1,
      message: '至少选择一位作业人',
      trigger: 'change',
    },
  ],
  content: [
    { required: true, message: '请输入作业内容', trigger: 'blur' },
    { max: 500, message: '作业内容不能超过 500 个字符', trigger: 'blur' },
  ],
  material: [{ max: 100, message: '物料不能超过 100 个字符', trigger: 'blur' }],
  amountUnit: [{ max: 20, message: '单位不能超过 20 个字符', trigger: 'blur' }],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

const templateHint = computed(() => {
  if (!form.batchId || !form.operationType) return '选择批次和农事类型后自动匹配B模板。'
  if (suggestionsLoading.value) return '正在匹配B模板…'
  if (suggestions.value.length === 0) return '未匹配到B模板，可手动填写农事内容。'
  return '模板来自文档B（按作物与种植日期日序）；应用后仍可修改所有字段。'
})

function close() {
  emit('update:modelValue', false)
}

function suggestionKey(item) {
  return item.templateId ?? item.id ?? `${item.operationType}-${item.dayOffset}-${item.sequenceNo}`
}

function templateLabel(item) {
  const day = item.dayOffset !== undefined ? `第${item.dayOffset}天` : item.defaultDate || '日期按模板'
  const parts = [day, item.content || item.operationType, item.material]
  if (item.amountPerMu !== null && item.amountPerMu !== undefined) {
    parts.push(`${formatNumber(item.amountPerMu)} ${item.amountUnit || 'kg/亩'}`)
  }
  return parts.filter(Boolean).join(' · ')
}

function applyTemplate(templateId) {
  const suggestion = suggestions.value.find(
    (item) => String(item.templateId ?? item.id) === String(templateId),
  )
  if (!suggestion) {
    sourceType.value = 'manual'
    sourceTemplateId.value = null
    return
  }
  sourceType.value = 'template'
  sourceTemplateId.value = suggestion.templateId ?? suggestion.id
  if (suggestion.defaultDate) form.operationDate = suggestion.defaultDate
  if (suggestion.content !== undefined) form.content = suggestion.content || ''
  if (suggestion.material !== undefined) form.material = suggestion.material || ''
  form.amountPerMu =
    suggestion.amountPerMu === null || suggestion.amountPerMu === undefined
      ? null
      : Number(suggestion.amountPerMu)
  if (suggestion.amountUnit) form.amountUnit = suggestion.amountUnit
}

async function loadSuggestions() {
  suggestions.value = []
  selectedTemplateId.value = null
  if (!form.batchId || !form.operationType) return
  suggestionsLoading.value = true
  try {
    const data = await farmingRecordsApi.getFarmingTemplateSuggestions({
      batchId: form.batchId,
      operationType: form.operationType,
    })
    suggestions.value = listOf(data)
  } catch {
    suggestions.value = []
  } finally {
    suggestionsLoading.value = false
  }
}

function handleBatchOrTypeChange() {
  if (props.record) return
  // 批次或农事类型变化后，之前套用的模板不再适用，重置来源并重新匹配。
  sourceType.value = 'manual'
  sourceTemplateId.value = null
  loadSuggestions()
}

async function loadBatches() {
  batchesLoading.value = true
  try {
    const params = {}
    if (props.farmId) params.farmId = props.farmId
    if (props.regionId) params.regionId = props.regionId
    if (!props.farmId && !props.regionId) {
      const page = await plantingBatchesApi.listPlantingBatches({ page: 1, pageSize: 100 })
      batchOptions.value = listOf(page)
    } else {
      const data = await plantingBatchesApi.listPlantingBatches({ ...params, page: 1, pageSize: 100 })
      batchOptions.value = listOf(data)
    }
  } catch (error) {
    ElMessage.error(error.message || '加载种植批次失败')
  } finally {
    batchesLoading.value = false
  }
}

async function loadUsers() {
  usersLoading.value = true
  try {
    userOptions.value = await loadUserOptions()
  } catch {
    userOptions.value = []
  } finally {
    usersLoading.value = false
  }
}

function recordOperatorIds(record) {
  if (!record) return []
  if (Array.isArray(record.operatorUserIds)) return record.operatorUserIds
  if (Array.isArray(record.operatorIds)) return record.operatorIds
  if (Array.isArray(record.operators)) {
    return record.operators.map((item) => item.userId ?? item.user?.id ?? item.id).filter(Boolean)
  }
  if (record.operatorUserId) return [record.operatorUserId]
  return []
}

function resetForm() {
  const record = props.record
  suggestions.value = []
  selectedTemplateId.value = null
  Object.assign(form, {
    id: record?.id ?? null,
    batchId: record?.batchId ?? props.batchId ?? null,
    operationType: record?.operationType ?? record?.type ?? '',
    operationDate:
      record?.operationDate ??
      record?.operationTime ??
      new Date().toISOString().slice(0, 10),
    operatorUserIds: recordOperatorIds(record),
    content: record?.content || '',
    material: record?.material || '',
    amountPerMu:
      record?.amountPerMu === null || record?.amountPerMu === undefined
        ? null
        : Number(record.amountPerMu),
    amountUnit: record?.amountUnit || 'kg/亩',
    remark: record?.remark || '',
    status: record?.status || 'done',
  })
  sourceType.value = record?.sourceType || (record?.sourceTemplateId ? 'template' : 'manual')
  sourceTemplateId.value = record?.sourceTemplateId ?? null
  nextTick(() => formRef.value?.clearValidate())
}

async function prepare() {
  resetForm()
  await Promise.all([loadBatches(), loadUsers()])
  if (!props.record && form.operatorUserIds.length === 0 && authStore.user?.id) {
    form.operatorUserIds = [authStore.user.id]
  }
}

async function save() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  saving.value = true
  try {
    const payload = {
      batchId: form.batchId,
      operationType: form.operationType,
      operationDate: form.operationDate,
      operatorUserIds: form.operatorUserIds,
      content: form.content.trim(),
      material: form.material.trim(),
      amountPerMu: form.amountPerMu ?? null,
      amountUnit: form.amountUnit.trim() || 'kg/亩',
      remark: form.remark.trim(),
      status: form.status,
      sourceType: sourceType.value,
    }
    if (sourceType.value === 'template' && sourceTemplateId.value) {
      payload.sourceTemplateId = sourceTemplateId.value
    }
    let data
    if (form.id) {
      data = await farmingRecordsApi.updateFarmingRecord(form.id, payload)
      ElMessage.success('农事记录已更新')
    } else {
      data = await farmingRecordsApi.createFarmingRecord(payload)
      ElMessage.success('农事记录已创建')
    }
    emit('saved', data)
    close()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) prepare()
  },
)
</script>

<style scoped>
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.form-grid.three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.span-2 {
  grid-column: 1 / -1;
}

.template-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.field-hint,
.form-tip {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 760px) {
  .form-grid,
  .form-grid.three {
    grid-template-columns: 1fr;
  }
}
</style>

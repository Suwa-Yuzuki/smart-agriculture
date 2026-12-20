<template>
  <el-dialog
    :model-value="modelValue"
    :title="record ? '编辑采收记录' : '登记人工采收'"
    width="720px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-alert
      v-if="record?.source === 'simulation'"
      type="warning"
      :closable="false"
      show-icon
      title="模拟自动采收记录只读"
      description="自动采收由报告审核通过时生成并更新，不支持在此编辑或删除。"
      class="source-alert"
    />
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      :disabled="record?.source === 'simulation'"
    >
      <div class="form-grid">
        <el-form-item label="关联批次" prop="batchId" class="span-2">
          <el-select
            v-model="form.batchId"
            filterable
            :disabled="Boolean(record)"
            placeholder="请选择种植批次"
            :loading="batchesLoading"
            style="width: 100%"
            @change="handleBatchChange"
          >
            <el-option
              v-for="batch in batchOptions"
              :key="batch.id"
              :label="`${batch.batchNo || '批次#' + batch.id} · ${batch.batchName || batch.name || ''}`"
              :value="batch.id"
            />
          </el-select>
          <p v-if="selectedBatch" class="field-hint">
            作物：{{ selectedBatch.cropName || '-' }}；种植日期 {{ selectedBatch.plantingDate || '-' }}；
            预计采收 {{ selectedBatch.expectedHarvestDate || '-' }}；预计亩产
            {{ formatNumber(selectedBatch.expectedYieldPerMu) }} kg
          </p>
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
        <el-form-item label="采收人" prop="harvesterId">
          <el-select
            v-model="form.harvesterId"
            filterable
            :loading="usersLoading"
            placeholder="请选择采收人"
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
        <el-form-item label="采收面积（亩）" prop="harvestArea">
          <el-input-number
            v-model="form.harvestArea"
            :min="0"
            :max="9999999999.99"
            :precision="2"
            :step="0.5"
            :value-on-clear="null"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="产量（kg）" prop="yield">
          <el-input-number
            v-model="form.yield"
            :min="0"
            :max="99999999999.99"
            :precision="2"
            :step="10"
            :value-on-clear="null"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
      </div>
      <el-form-item label="备注 / 修改原因" prop="remark">
        <el-input
          v-model="form.remark"
          type="textarea"
          :rows="2"
          maxlength="500"
          show-word-limit
          placeholder="选填"
        />
      </el-form-item>

      <el-alert
        v-if="conflictVisible"
        type="warning"
        :closable="false"
        show-icon
        title="该批次已存在模拟自动采收记录，请选择处理方式"
        class="conflict-alert"
      >
        <template #default>
          <p class="conflict-message">{{ conflictMessage }}</p>
          <el-radio-group v-model="conflictResolution">
            <el-radio value="merge">合并：更新现有采收记录为本次填报值，不重复计量</el-radio>
            <el-radio value="append">追加：保留现有记录并新增一条人工采收记录</el-radio>
          </el-radio-group>
        </template>
      </el-alert>
      <p class="form-tip">
        默认采收日期取预计采收日期，采收面积取批次面积，产量默认按预计亩产×面积估算；有已通过报告时可由用户按报告调整产量修改。
      </p>
    </el-form>
    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button
        v-if="record?.source !== 'simulation'"
        type="primary"
        :loading="saving"
        @click="save"
      >
        {{ conflictVisible ? '确认并保存' : '保存' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as harvestRecordsApi from '@/api/harvestRecords'
import * as plantingBatchesApi from '@/api/plantingBatches'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf } from '@/utils/list'
import { loadUserOptions } from '@/utils/options'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  record: { type: Object, default: null },
  farmId: { type: [Number, String], default: null },
  regionId: { type: [Number, String], default: null },
  batchId: { type: [Number, String], default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const authStore = useAuthStore()
const formRef = ref()
const saving = ref(false)
const batchesLoading = ref(false)
const usersLoading = ref(false)
const batchOptions = ref([])
const userOptions = ref([])
const conflictVisible = ref(false)
const conflictResolution = ref('merge')
const conflictMessage = ref('')

const form = reactive({
  id: null,
  batchId: null,
  harvestDate: null,
  harvestArea: null,
  yield: null,
  harvesterId: null,
  remark: '',
})

const rules = {
  batchId: [{ required: true, message: '请选择关联批次', trigger: 'change' }],
  harvestDate: [{ required: true, message: '请选择采收日期', trigger: 'change' }],
  harvestArea: [{ required: true, message: '请输入采收面积', trigger: ['blur', 'change'] }],
  yield: [{ required: true, message: '请输入产量', trigger: ['blur', 'change'] }],
  harvesterId: [{ required: true, message: '请选择采收人', trigger: 'change' }],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}

const selectedBatch = computed(
  () => batchOptions.value.find((batch) => String(batch.id) === String(form.batchId)) || null,
)

function close() {
  emit('update:modelValue', false)
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function fillFromBatch() {
  const batch = selectedBatch.value
  if (!batch) return
  if (!props.record) {
    form.harvestDate = batch.expectedHarvestDate || today()
    form.harvestArea = Number(batch.area || 0) || null
    const perMu = Number(batch.expectedYieldPerMu || 0)
    const area = Number(batch.area || 0)
    if (perMu && area) form.yield = Number((perMu * area).toFixed(2))
  }
}

function handleBatchChange() {
  conflictVisible.value = false
  fillFromBatch()
}

async function loadBatches() {
  batchesLoading.value = true
  try {
    const params = { page: 1, pageSize: 100 }
    if (props.record?.farmId) params.farmId = props.record.farmId
    else if (props.farmId) params.farmId = props.farmId
    if (props.regionId) params.regionId = props.regionId
    const data = await plantingBatchesApi.listPlantingBatches(params)
    batchOptions.value = listOf(data)
    // 编辑历史记录或默认批次不在当前筛选范围时，补充单批次查询。
    const needId = props.record?.batchId ?? props.batchId
    if (needId && !batchOptions.value.some((batch) => String(batch.id) === String(needId))) {
      try {
        const batch = await plantingBatchesApi.getPlantingBatch(needId)
        const item = batch?.batch || batch
        if (item?.id) batchOptions.value.unshift(item)
      } catch {
        // 忽略补充失败，保存时由服务端校验。
      }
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

function resetForm() {
  const record = props.record
  conflictVisible.value = false
  conflictMessage.value = ''
  conflictResolution.value = 'merge'
  Object.assign(form, {
    id: record?.id ?? null,
    batchId: record?.batchId ?? props.batchId ?? null,
    harvestDate: record?.harvestDate ?? record?.harvestTime ?? null,
    harvestArea:
      record?.harvestArea === null || record?.harvestArea === undefined
        ? null
        : Number(record.harvestArea),
    yield: record?.yield === null || record?.yield === undefined ? null : Number(record.yield),
    harvesterId: record?.harvesterId ?? record?.harvesterUserId ?? null,
    remark: record?.remark || '',
  })
  nextTick(() => formRef.value?.clearValidate())
}

async function prepare() {
  resetForm()
  await Promise.all([loadBatches(), loadUsers()])
  if (!form.batchId && props.batchId) form.batchId = props.batchId
  if (!form.harvesterId) {
    const currentId = authStore.user?.id
    form.harvesterId = userOptions.value.some((user) => String(user.id) === String(currentId))
      ? currentId
      : userOptions.value[0]?.id ?? currentId ?? null
  }
  if (!props.record) fillFromBatch()
  if (!form.harvestDate && !props.record) form.harvestDate = today()
}

function payloadBase() {
  return {
    batchId: form.batchId,
    harvestDate: form.harvestDate,
    harvestArea: form.harvestArea,
    yield: form.yield,
    harvesterId: form.harvesterId,
    remark: form.remark.trim(),
  }
}

function isConflictError(error) {
  return (
    error?.status === 409 ||
    error?.code === 40901 ||
    error?.code === '40901'
  )
}

async function persist() {
  if (form.id) {
    await harvestRecordsApi.updateHarvestRecord(form.id, payloadBase())
    ElMessage.success('采收记录已更新')
  } else {
    const payload = payloadBase()
    if (conflictVisible.value) payload.conflictResolution = conflictResolution.value
    await harvestRecordsApi.createHarvestRecord(payload)
    ElMessage.success('采收记录已登记')
  }
}

async function save() {
  if (props.record?.source === 'simulation') return
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (conflictVisible.value && !conflictResolution.value) {
    ElMessage.warning('请选择合并或追加方式')
    return
  }
  saving.value = true
  try {
    await persist()
    emit('saved')
    close()
  } catch (error) {
    if (!form.id && isConflictError(error)) {
      conflictVisible.value = true
      conflictMessage.value =
        error.message || '检测到模拟自动采收记录冲突，请选择合并或追加。'
    } else {
      ElMessage.error(error.message || '保存失败，请稍后重试')
    }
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

.span-2 {
  grid-column: 1 / -1;
}

.field-hint,
.form-tip {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.source-alert,
.conflict-alert {
  margin-bottom: 14px;
}

.conflict-message {
  margin: 4px 0 10px;
  font-size: 13px;
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

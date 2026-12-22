<template>
  <el-dialog
    :model-value="modelValue"
    title="生长周期与采收 · 创建种植批次"
    width="720px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <div class="readonly-grid">
        <div>
          <span>农场</span>
          <strong>{{ farmName || '-' }}</strong>
        </div>
        <div>
          <span>区域</span>
          <strong>{{ region?.displayName || '-' }}</strong>
        </div>
        <div>
          <span>作物</span>
          <strong>{{ cropInfo.name || region?.cropName || '-' }}</strong>
        </div>
        <div>
          <span>面积（亩）</span>
          <strong>{{ formatNumber(region?.area) }}</strong>
        </div>
      </div>

      <div class="form-grid">
        <el-form-item label="批次编号" prop="batchNo">
          <el-input v-model="form.batchNo" maxlength="64" placeholder="留空由系统生成，全局唯一" />
        </el-form-item>
        <el-form-item label="批次名称" prop="batchName">
          <el-input v-model="form.batchName" maxlength="150" placeholder="留空由作物与农场生成" />
        </el-form-item>
        <el-form-item label="种植日期" prop="plantingDate">
          <el-date-picker
            v-model="form.plantingDate"
            type="date"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            placeholder="请选择种植日期"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="预计采收日期">
          <el-input :model-value="expectedHarvestDate || '选择种植日期后自动计算'" disabled />
        </el-form-item>
        <el-form-item label="负责人" prop="ownerUserId">
          <el-select
            v-model="form.ownerUserId"
            filterable
            :loading="usersLoading"
            placeholder="请选择负责人"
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
        <el-form-item label="生长周期（天）">
          <el-input :model-value="growthCycleDays ? `${growthCycleDays} 天` : '-'" disabled />
        </el-form-item>
      </div>
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="预计采收日期 = 种植日期 + 生长周期，由服务端计算"
      >
        <template #default>
          保存后批次将进入种植批次管理，并固化作物、区域、面积、生长周期、预计亩产与文档A/B版本快照。同一区域默认仅允许一个计划中、生长中或可采收的活动批次。
        </template>
      </el-alert>
    </el-form>
    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">创建批次</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as cropsApi from '@/api/crops'
import * as plantingBatchesApi from '@/api/plantingBatches'
import { useAuthStore } from '@/stores/auth'
import { formatNumber } from '@/utils/list'
import { loadUserOptions } from '@/utils/options'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  farmId: { type: [Number, String], required: true },
  farmName: { type: String, default: '' },
  farmOwnerUserId: { type: [Number, String], default: null },
  region: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const authStore = useAuthStore()
const formRef = ref()
const saving = ref(false)
const cropInfo = ref({})
const userOptions = ref([])
const usersLoading = ref(false)

const form = reactive({
  batchNo: '',
  batchName: '',
  plantingDate: null,
  ownerUserId: null,
})

const rules = {
  batchNo: [{ max: 64, message: '批次编号不能超过 64 个字符', trigger: 'blur' }],
  batchName: [{ max: 150, message: '批次名称不能超过 150 个字符', trigger: 'blur' }],
  plantingDate: [{ required: true, message: '请选择种植日期', trigger: 'change' }],
  ownerUserId: [{ required: true, message: '请选择负责人', trigger: 'change' }],
}

const growthCycleDays = computed(() =>
  Number(
    cropInfo.value.growthCycleDays ||
      cropInfo.value.cycleDays ||
      props.region?.growthCycleDays ||
      props.region?.cropGrowthCycleDays ||
      0,
  ),
)

function addDays(dateString, days) {
  if (!dateString || !days) return ''
  const date = new Date(`${dateString}T00:00:00`)
  if (Number.isNaN(date.getTime())) return ''
  date.setDate(date.getDate() + Number(days))
  const pad = (num) => String(num).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const expectedHarvestDate = computed(() => addDays(form.plantingDate, growthCycleDays.value))

function close() {
  emit('update:modelValue', false)
}

async function loadCrop() {
  if (!props.region?.cropId) return
  try {
    const data = await cropsApi.getCrop(props.region.cropId)
    cropInfo.value = data?.crop || data || {}
  } catch {
    cropInfo.value = {}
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

function pickDefaultOwner() {
  const preferred = props.farmOwnerUserId ?? authStore.user?.id
  if (userOptions.value.some((user) => String(user.id) === String(preferred))) return preferred
  return userOptions.value[0]?.id ?? authStore.user?.id ?? null
}

function resetForm() {
  Object.assign(form, {
    batchNo: '',
    batchName: '',
    plantingDate: null,
    ownerUserId: null,
  })
  cropInfo.value = {}
}

async function prepare() {
  resetForm()
  await Promise.all([loadCrop(), loadUsers()])
  if (!form.ownerUserId) form.ownerUserId = pickDefaultOwner()
  nextTick(() => formRef.value?.clearValidate())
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
      regionId: props.region.id,
      plantingDate: form.plantingDate,
      ownerUserId: form.ownerUserId,
    }
    if (form.batchNo.trim()) payload.batchNo = form.batchNo.trim()
    if (form.batchName.trim()) payload.batchName = form.batchName.trim()
    const data = await plantingBatchesApi.createPlantingBatch(payload)
    ElMessage.success('种植批次已创建')
    emit('saved', data)
    close()
  } catch (error) {
    ElMessage.error(error.message || '创建批次失败，请稍后重试')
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

.readonly-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}

.readonly-grid > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border: 1px solid #e7efe9;
  border-radius: 9px;
  background: #f7faf7;
}

.readonly-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.readonly-grid strong {
  color: #2b5a3e;
  font-size: 13px;
}

@media (max-width: 760px) {
  .form-grid,
  .readonly-grid {
    grid-template-columns: 1fr 1fr;
  }
}
</style>

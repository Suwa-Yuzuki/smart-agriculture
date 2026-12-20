<template>
  <el-dialog
    :model-value="modelValue"
    :title="farm ? '编辑农场' : '新建农场'"
    width="760px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <FarmFormFields
        v-model:form="form"
        :portal="portal"
        :climate-options="climateOptions"
        :user-options="userOptions"
        :users-loading="usersLoading"
      />
      <p class="form-tip">
        用户新建农场后先保存为草稿，可在农场列表中提交审批；管理员可通过“审批中心”审核农场申请。
      </p>
    </el-form>
    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as farmsApi from '@/api/farms'
import FarmFormFields from '@/components/farm/FarmFormFields.vue'
import { useAuthStore } from '@/stores/auth'
import { loadClimateOptions, loadUserOptions } from '@/utils/options'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  portal: { type: String, default: 'user' },
  farm: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const authStore = useAuthStore()
const formRef = ref()
const saving = ref(false)
const climateOptions = ref([])
const userOptions = ref([])
const usersLoading = ref(false)

const form = reactive({
  name: '',
  climateLocationId: null,
  totalArea: null,
  ownerUserId: null,
  contact: '',
  status: 'active',
  description: '',
})

const rules = {
  name: [
    { required: true, whitespace: true, message: '请输入农场名称', trigger: 'blur' },
    { max: 100, message: '农场名称不能超过 100 个字符', trigger: 'blur' },
  ],
  climateLocationId: [{ required: true, message: '请选择地理气候环境', trigger: 'change' }],
  totalArea: [{ required: true, message: '请输入总面积', trigger: ['blur', 'change'] }],
  ownerUserId: [{ required: true, message: '请选择负责人', trigger: 'change' }],
  contact: [{ max: 50, message: '联系方式不能超过 50 个字符', trigger: 'blur' }],
}

const isAdmin = computed(() => props.portal === 'admin')

function close() {
  emit('update:modelValue', false)
}

function resetForm() {
  const farm = props.farm
  Object.assign(form, {
    name: farm?.name || '',
    climateLocationId: farm?.climateLocationId ?? null,
    totalArea: farm?.totalArea ?? farm?.area ?? null,
    ownerUserId: farm?.ownerUserId ?? (isAdmin.value ? null : authStore.user?.id ?? null),
    contact: farm?.contact || '',
    status: farm?.status || 'active',
    description: farm?.description || '',
  })
  nextTick(() => formRef.value?.clearValidate())
}

async function loadOptions() {
  climateOptions.value = await loadClimateOptions().catch(() => [])
  if (isAdmin.value) {
    usersLoading.value = true
    try {
      userOptions.value = await loadUserOptions()
    } catch {
      userOptions.value = []
    } finally {
      usersLoading.value = false
    }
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
      name: form.name.trim(),
      climateLocationId: form.climateLocationId,
      totalArea: form.totalArea,
      contact: form.contact.trim(),
      description: form.description.trim(),
    }
    if (isAdmin.value) payload.ownerUserId = form.ownerUserId
    let data
    if (props.farm?.id) {
      data = await farmsApi.updateFarm(props.farm.id, payload)
      ElMessage.success('农场信息已更新')
    } else {
      data = await farmsApi.createFarm(payload)
      ElMessage.success('农场已创建，当前为草稿状态')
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
    if (visible) {
      resetForm()
      loadOptions()
    }
  },
  { immediate: true },
)

onMounted(() => {
  if (props.modelValue) loadOptions()
})
</script>

<style scoped>
.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}
</style>

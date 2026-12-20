<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <template #header>
        <div class="card-head">
          <div>
            <strong>农场申请</strong>
            <small>
              填写农场基本信息，先保存草稿，再提交审批。审批通过后可新增区域、创建种植批次并开始种植模拟。
            </small>
          </div>
          <el-button @click="goBack">返回农场列表</el-button>
        </div>
      </template>

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <FarmFormFields
          v-model:form="form"
          portal="user"
          :climate-options="climateOptions"
        />
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="申请流转说明"
          class="apply-alert"
        >
          <template #default>
            保存草稿后状态为“草稿”；提交审批后状态为“待审批”，农场与配置将锁定；审批通过后状态为“已通过”，即可继续配置区域与阈值；驳回后可修改并重新提交，形成新的审批记录。农场名称在本人农场内不可重复，总面积最多两位小数。
          </template>
        </el-alert>
      </el-form>

      <div class="apply-actions">
        <el-button @click="goBack">取消</el-button>
        <el-button :loading="savingDraft" :disabled="submitting" @click="save(false)">
          保存草稿
        </el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="savingDraft"
          @click="save(true)"
        >
          保存并提交审批
        </el-button>
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as farmsApi from '@/api/farms'
import FarmFormFields from '@/components/farm/FarmFormFields.vue'
import { useAuthStore } from '@/stores/auth'
import { loadClimateOptions } from '@/utils/options'

const router = useRouter()
const authStore = useAuthStore()
const formRef = ref()
const savingDraft = ref(false)
const submitting = ref(false)
const climateOptions = ref([])

const form = reactive({
  name: '',
  climateLocationId: null,
  totalArea: null,
  contact: authStore.user?.phone || '',
  status: 'active',
  description: '',
})

const rules = {
  name: [
    { required: true, whitespace: true, message: '请输入农场名称', trigger: 'blur' },
    { max: 100, message: '农场名称不能超过 100 个字符', trigger: 'blur' },
    { min: 1, message: '请输入农场名称', trigger: 'blur' },
  ],
  climateLocationId: [{ required: true, message: '请选择地理气候环境', trigger: 'change' }],
  totalArea: [{ required: true, message: '请输入总面积', trigger: ['blur', 'change'] }],
  contact: [{ max: 50, message: '联系方式不能超过 50 个字符', trigger: 'blur' }],
}

function goBack() {
  router.push('/user/farms')
}

async function save(submitAfterCreate) {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (submitAfterCreate) submitting.value = true
  else savingDraft.value = true
  let createdId = null
  try {
    const payload = {
      name: form.name.trim(),
      climateLocationId: form.climateLocationId,
      totalArea: form.totalArea,
      contact: form.contact.trim(),
      description: form.description.trim(),
    }
    const data = await farmsApi.createFarm(payload)
    createdId = data?.id || data?.farm?.id
    if (!createdId) throw new Error('服务端未返回农场编号')
    if (!submitAfterCreate) {
      ElMessage.success('农场草稿已保存')
    } else {
      try {
        await farmsApi.submitFarm(createdId)
        ElMessage.success('农场申请已保存并提交审批')
      } catch (error) {
        ElMessage.warning(
          `农场草稿已保存，但提交审批失败：${error.message || '请稍后在农场详情中重新提交'}`,
        )
      }
    }
    await router.replace(`/user/farms/${createdId}`)
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    savingDraft.value = false
    submitting.value = false
  }
}

onMounted(async () => {
  climateOptions.value = await loadClimateOptions().catch(() => [])
})
</script>

<style scoped>
.page-stack {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.card-head strong {
  display: block;
  color: #204434;
  font-size: 16px;
}

.card-head small {
  display: block;
  margin-top: 4px;
  max-width: 720px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.apply-alert {
  margin-top: 6px;
}

.apply-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid #eef3ef;
}
</style>

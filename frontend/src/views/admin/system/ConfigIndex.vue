<template>
  <div class="config-page">
    <el-card v-loading="loading" shadow="never" class="config-card">
      <template #header>
        <div class="card-head">
          <div>
            <strong>系统参数配置</strong>
            <small>平台名称、环境模拟任务开关与采样周期</small>
          </div>
          <el-tag v-if="updatedAt" type="info" effect="plain">
            最近更新：{{ formatDateTime(updatedAt) }}
          </el-tag>
        </div>
      </template>

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="config-form">
        <div class="config-grid">
          <el-form-item label="平台名称" prop="platformName">
            <el-input
              v-model="form.platformName"
              maxlength="50"
              show-word-limit
              placeholder="请输入 1-50 个字符的平台名称"
            />
            <p class="field-hint">用于登录页品牌名称和浏览器页面标题，保存后刷新页面即生效。</p>
          </el-form-item>

          <el-form-item label="环境模拟任务" prop="simulationEnabled">
            <div class="switch-row">
              <el-switch v-model="form.simulationEnabled" />
              <el-tag :type="form.simulationEnabled ? 'success' : 'info'" size="small">
                {{ form.simulationEnabled ? '开启' : '关闭' }}
              </el-tag>
            </div>
            <p class="field-hint">
              开启后调度器按采样周期为启用设备生成模拟环境数据并触发阈值预警；关闭后停止后续采样，历史数据保留。
            </p>
          </el-form-item>

          <el-form-item label="采样周期（秒）" prop="samplingIntervalSeconds">
            <el-input-number
              v-model="form.samplingIntervalSeconds"
              :min="10"
              :max="3600"
              :step="1"
              step-strictly
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">合法范围为 10-3600 秒的整数，建议根据设备数量与演示需要设置。</p>
          </el-form-item>

          <div class="saved-state">
            <span>已保存配置</span>
            <strong>{{ savedConfig.simulationEnabled ? '模拟任务开启' : '模拟任务关闭' }}</strong>
            <small>采样周期 {{ savedConfig.samplingIntervalSeconds }} 秒</small>
          </div>
        </div>

        <div class="config-actions">
          <el-button type="primary" :loading="saving" @click="saveConfig">保存配置</el-button>
          <el-button :disabled="saving" @click="loadConfig">恢复已保存</el-button>
        </div>
      </el-form>
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { getSystemConfigs, updateSystemConfigs } from '@/api/system'
import { formatDateTime } from '@/utils/format'
import { setPlatformName } from '@/utils/platform'

const route = useRoute()
const loading = ref(false)
const saving = ref(false)
const updatedAt = ref(null)
const formRef = ref()
const form = reactive({
  platformName: '',
  simulationEnabled: false,
  samplingIntervalSeconds: 60,
})
const savedConfig = reactive({
  platformName: '',
  simulationEnabled: false,
  samplingIntervalSeconds: 60,
})

function validateSamplingInterval(_rule, value, callback) {
  if (!Number.isInteger(value) || value < 10 || value > 3600) {
    callback(new Error('采样周期必须是 10-3600 的整数'))
    return
  }
  callback()
}

const rules = {
  platformName: [
    { required: true, whitespace: true, message: '请输入平台名称', trigger: 'blur' },
    { max: 50, message: '平台名称不能超过 50 个字符', trigger: 'blur' },
  ],
  samplingIntervalSeconds: [{ validator: validateSamplingInterval, trigger: ['blur', 'change'] }],
}

async function loadConfig() {
  loading.value = true
  try {
    const data = await getSystemConfigs()
    Object.assign(savedConfig, data)
    Object.assign(form, {
      platformName: data.platformName,
      simulationEnabled: Boolean(data.simulationEnabled),
      samplingIntervalSeconds: data.samplingIntervalSeconds,
    })
    updatedAt.value = data.updatedAt
  } catch (error) {
    ElMessage.error(error.message || '加载系统配置失败')
  } finally {
    loading.value = false
  }
}

async function saveConfig() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  saving.value = true
  const previousName = savedConfig.platformName
  try {
    const data = await updateSystemConfigs({
      platformName: form.platformName.trim(),
      simulationEnabled: form.simulationEnabled,
      samplingIntervalSeconds: form.samplingIntervalSeconds,
    })
    Object.assign(savedConfig, data)
    Object.assign(form, {
      platformName: data.platformName,
      simulationEnabled: Boolean(data.simulationEnabled),
      samplingIntervalSeconds: data.samplingIntervalSeconds,
    })
    updatedAt.value = data.updatedAt
    if (data.platformName !== previousName) {
      setPlatformName(data.platformName)
      document.title = `${route.meta.title || '系统配置'} - ${data.platformName}`
    }
    ElMessage.success('系统配置已保存')
  } catch (error) {
    ElMessage.error(error.message || '保存配置失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

onMounted(loadConfig)
</script>

<style scoped>
.config-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.card-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.card-head small {
  display: block;
  margin-top: 4px;
  color: #91a197;
  font-size: 12px;
}

.config-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 28px;
}

.config-grid :deep(.el-form-item) {
  margin-bottom: 18px;
}

.field-hint {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
}

.switch-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.saved-state {
  align-self: start;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.saved-state span {
  color: #8a9c91;
  font-size: 12px;
}

.saved-state strong {
  color: #2f5f42;
  font-size: 14px;
}

.saved-state small {
  color: #8b9c92;
  font-size: 12px;
}

.config-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
  padding-top: 18px;
  border-top: 1px solid #eef3ef;
}

@media (max-width: 800px) {
  .config-grid {
    grid-template-columns: 1fr;
  }
}
</style>

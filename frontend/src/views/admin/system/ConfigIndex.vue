<template>
  <div class="config-page">
    <el-card v-loading="loading" shadow="never" class="config-card">
      <template #header>
        <div class="card-head">
          <div>
            <strong>系统配置</strong>
            <small>平台名称、预警催办与模拟减产策略；配置保存后作用于后续运行、阈值预警与催办判定，不改写已生成报告和历史记录。</small>
          </div>
          <el-tag v-if="updatedAt" type="info" effect="plain">
            最近更新：{{ formatDateTime(updatedAt) }}
          </el-tag>
        </div>
      </template>

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="config-form">
        <div class="form-section-title">平台与通知</div>
        <div class="config-grid">
          <el-form-item label="平台名称" prop="platformName">
            <el-input
              v-model="form.platformName"
              maxlength="50"
              show-word-limit
              placeholder="请输入 1-50 个字符的平台名称"
            />
            <p class="field-hint">用于登录页品牌名称、侧边栏与浏览器页面标题，保存后刷新页面生效。</p>
          </el-form-item>
          <el-form-item label="预警催办时限（小时）" prop="warningReminderHours">
            <el-input-number
              v-model="form.warningReminderHours"
              :min="1"
              :max="8760"
              :precision="0"
              step-strictly
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">
              默认 48 小时；预警超过该时长仍为待处理/未处理时管理员可催办，同一预警在最近一次催办未满该时限前不重复开放催办。
            </p>
          </el-form-item>
        </div>

        <div class="form-section-title">阈值与减产模拟</div>
        <div class="config-grid">
          <el-form-item label="阈值预警连续越限天数" prop="envWarningConsecutiveDays">
            <el-input-number
              v-model="form.envWarningConsecutiveDays"
              :min="1"
              :max="30"
              :precision="0"
              step-strictly
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">默认 3 日；区域数值阈值连续超过上限/低于下限达到该天数时生成阈值预警（1—30 的整数）。</p>
          </el-form-item>
          <el-form-item label="产量波动阈值（%）" prop="yieldFluctuationPct">
            <el-input-number
              v-model="form.yieldFluctuationPct"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">默认 10%；用于产量波动与减产判定的百分比阈值，范围 0—100。</p>
          </el-form-item>
          <el-form-item label="已处理预警最小减产幅度（%）" prop="handledLossMinPct">
            <el-input-number
              v-model="form.handledLossMinPct"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">默认 10%；预警处理后在该区间内扣减产量，且不得大于最大减产幅度。</p>
          </el-form-item>
          <el-form-item label="已处理预警最大减产幅度（%）" prop="handledLossMaxPct">
            <el-input-number
              v-model="form.handledLossMaxPct"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">默认 30%；范围 0—100，且不得小于最小减产幅度。</p>
          </el-form-item>
          <el-form-item label="未处理预警最小减产幅度（%）" prop="unhandledLossMinPct">
            <el-input-number
              v-model="form.unhandledLossMinPct"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">默认 50%；范围 0—100，且不得大于最大减产幅度。</p>
          </el-form-item>
          <el-form-item label="未处理预警最大减产幅度（%）" prop="unhandledLossMaxPct">
            <el-input-number
              v-model="form.unhandledLossMaxPct"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              controls-position="right"
              style="width: 220px"
            />
            <p class="field-hint">默认 70%；范围 0—100，且不得小于最小减产幅度。</p>
          </el-form-item>
          <el-form-item label="单区域单活动批次约束" prop="singleActiveBatchEnforced">
            <div class="switch-row">
              <el-switch v-model="form.singleActiveBatchEnforced" />
              <el-tag :type="form.singleActiveBatchEnforced ? 'success' : 'warning'" size="small">
                {{ form.singleActiveBatchEnforced ? '已开启（P1约束生效）' : '已关闭（允许并发生长批次）' }}
              </el-tag>
            </div>
            <p class="field-hint">
              默认开启：同一区域同一时刻仅允许一个计划中、生长中或可采收的活动批次；关闭后可放宽，历史批次仍可查。
            </p>
          </el-form-item>
        </div>

        <div class="form-section-title">泛化品种词</div>
        <el-form-item label="泛化品种词集合（genericVarietyTerms）" prop="genericVarietyTerms">
          <el-select
            v-model="form.genericVarietyTerms"
            multiple
            filterable
            allow-create
            default-first-option
            :reserve-keyword="false"
            placeholder="输入词语后回车添加，可删除或修改"
            style="width: 100%"
          />
          <p class="field-hint">
            默认包含地方品种、早熟类型、中熟类型、晚熟类型、早熟品种、中熟品种、晚熟品种、鲜食品种、加工品种、糖用类型等。品种标签命中这些词时不进入区域显示名，而是仅在区域卡片显示泛化警告。
          </p>
        </el-form-item>

        <div class="saved-state">
          <span>已保存配置</span>
          <div class="saved-tags">
            <el-tag type="info" effect="plain">平台：{{ savedConfig.platformName || '-' }}</el-tag>
            <el-tag type="info" effect="plain">催办时限 {{ savedConfig.warningReminderHours }} 小时</el-tag>
            <el-tag type="info" effect="plain">连续越限 {{ savedConfig.envWarningConsecutiveDays }} 日</el-tag>
            <el-tag type="info" effect="plain">波动阈值 {{ savedConfig.yieldFluctuationPct }}%</el-tag>
            <el-tag type="info" effect="plain">
              已处理减产 {{ savedConfig.handledLossMinPct }}%—{{ savedConfig.handledLossMaxPct }}%
            </el-tag>
            <el-tag type="info" effect="plain">
              未处理减产 {{ savedConfig.unhandledLossMinPct }}%—{{ savedConfig.unhandledLossMaxPct }}%
            </el-tag>
            <el-tag :type="savedConfig.singleActiveBatchEnforced ? 'success' : 'warning'" effect="plain">
              单活动批次{{ savedConfig.singleActiveBatchEnforced ? '开启' : '关闭' }}
            </el-tag>
            <el-tag type="info" effect="plain">泛化词 {{ savedConfig.genericVarietyTerms.length }} 个</el-tag>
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
import { GENERIC_VARIETY_TERMS } from '@/utils/v2'

const route = useRoute()
const loading = ref(false)
const saving = ref(false)
const updatedAt = ref(null)
const formRef = ref()

const DEFAULTS = {
  platformName: '智慧农业信息管理平台',
  warningReminderHours: 48,
  envWarningConsecutiveDays: 3,
  yieldFluctuationPct: 10,
  handledLossMinPct: 10,
  handledLossMaxPct: 30,
  unhandledLossMinPct: 50,
  unhandledLossMaxPct: 70,
  singleActiveBatchEnforced: true,
  genericVarietyTerms: [...GENERIC_VARIETY_TERMS],
}

const form = reactive({
  ...DEFAULTS,
  genericVarietyTerms: [...GENERIC_VARIETY_TERMS],
})
const savedConfig = reactive({
  ...DEFAULTS,
  genericVarietyTerms: [...GENERIC_VARIETY_TERMS],
})

function normalizeTerms(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/[,，、;；\s]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return [...GENERIC_VARIETY_TERMS]
}

function normalizeConfig(data) {
  const source = data?.config || data?.configs || data || {}
  const pickNumber = (key, fallback) => {
    const value = source[key]
    if (value === null || value === undefined || value === '') return fallback
    const num = Number(value)
    return Number.isFinite(num) ? num : fallback
  }
  const pickBoolean = (key, fallback) => {
    const value = source[key]
    if (value === undefined || value === null) return fallback
    if (typeof value === 'boolean') return value
    if (typeof value === 'string') return ['true', '1', 'yes', 'on'].includes(value.toLowerCase())
    return Boolean(value)
  }
  return {
    platformName: source.platformName || source.platform_name || DEFAULTS.platformName,
    warningReminderHours: pickNumber('warningReminderHours', DEFAULTS.warningReminderHours),
    envWarningConsecutiveDays: pickNumber(
      'envWarningConsecutiveDays',
      DEFAULTS.envWarningConsecutiveDays,
    ),
    yieldFluctuationPct: pickNumber('yieldFluctuationPct', DEFAULTS.yieldFluctuationPct),
    handledLossMinPct: pickNumber('handledLossMinPct', DEFAULTS.handledLossMinPct),
    handledLossMaxPct: pickNumber('handledLossMaxPct', DEFAULTS.handledLossMaxPct),
    unhandledLossMinPct: pickNumber('unhandledLossMinPct', DEFAULTS.unhandledLossMinPct),
    unhandledLossMaxPct: pickNumber('unhandledLossMaxPct', DEFAULTS.unhandledLossMaxPct),
    singleActiveBatchEnforced: pickBoolean(
      'singleActiveBatchEnforced',
      DEFAULTS.singleActiveBatchEnforced,
    ),
    genericVarietyTerms: normalizeTerms(
      source.genericVarietyTerms ?? source.generic_variety_terms,
    ),
  }
}

function assignConfig(target, source) {
  Object.assign(target, {
    ...source,
    genericVarietyTerms: [...source.genericVarietyTerms],
  })
}

function integerRule(min, max, label) {
  return {
    validator: (_rule, value, callback) => {
      if (value === null || value === undefined) {
        callback(new Error(`请填写${label}`))
        return
      }
      if (!Number.isInteger(Number(value)) || Number(value) < min || Number(value) > max) {
        callback(new Error(`${label}需为 ${min}-${max} 的整数`))
        return
      }
      callback()
    },
    trigger: ['blur', 'change'],
  }
}

function percentRule(label) {
  return {
    validator: (_rule, value, callback) => {
      if (value === null || value === undefined) {
        callback(new Error(`请填写${label}`))
        return
      }
      const num = Number(value)
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        callback(new Error(`${label}需在 0-100 之间`))
        return
      }
      callback()
    },
    trigger: ['blur', 'change'],
  }
}

const rules = {
  platformName: [
    { required: true, whitespace: true, message: '请输入平台名称', trigger: 'blur' },
    { max: 50, message: '平台名称不能超过 50 个字符', trigger: 'blur' },
  ],
  warningReminderHours: [integerRule(1, 8760, '预警催办时限')],
  envWarningConsecutiveDays: [integerRule(1, 30, '连续越限天数')],
  yieldFluctuationPct: [percentRule('产量波动阈值')],
  handledLossMinPct: [
    percentRule('已处理预警最小减产幅度'),
    {
      validator: (_rule, value, callback) => {
        if (
          value !== null &&
          value !== undefined &&
          form.handledLossMaxPct !== null &&
          form.handledLossMaxPct !== undefined &&
          Number(value) > Number(form.handledLossMaxPct)
        ) {
          callback(new Error('已处理预警最小减产幅度不能大于最大减产幅度'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  handledLossMaxPct: [
    percentRule('已处理预警最大减产幅度'),
    {
      validator: (_rule, value, callback) => {
        if (
          value !== null &&
          value !== undefined &&
          form.handledLossMinPct !== null &&
          form.handledLossMinPct !== undefined &&
          Number(value) < Number(form.handledLossMinPct)
        ) {
          callback(new Error('已处理预警最大减产幅度不能小于最小减产幅度'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  unhandledLossMinPct: [
    percentRule('未处理预警最小减产幅度'),
    {
      validator: (_rule, value, callback) => {
        if (
          value !== null &&
          value !== undefined &&
          form.unhandledLossMaxPct !== null &&
          form.unhandledLossMaxPct !== undefined &&
          Number(value) > Number(form.unhandledLossMaxPct)
        ) {
          callback(new Error('最小减产幅度不能大于最大减产幅度'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  unhandledLossMaxPct: [
    percentRule('未处理预警最大减产幅度'),
    {
      validator: (_rule, value, callback) => {
        if (
          value !== null &&
          value !== undefined &&
          form.unhandledLossMinPct !== null &&
          form.unhandledLossMinPct !== undefined &&
          Number(value) < Number(form.unhandledLossMinPct)
        ) {
          callback(new Error('最大减产幅度不能小于最小减产幅度'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  genericVarietyTerms: [
    {
      validator: (_rule, value, callback) => {
        if (!Array.isArray(value) || value.filter((item) => String(item).trim()).length === 0) {
          callback(new Error('至少保留一个泛化品种词'))
        } else callback()
      },
      trigger: 'change',
    },
  ],
}

async function loadConfig() {
  loading.value = true
  try {
    const data = await getSystemConfigs()
    const normalized = normalizeConfig(data)
    assignConfig(savedConfig, normalized)
    assignConfig(form, normalized)
    updatedAt.value = data?.updatedAt || data?.updated_at || null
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
    const terms = Array.from(
      new Set(
        form.genericVarietyTerms
          .map((item) => String(item).trim())
          .filter(Boolean),
      ),
    )
    const payload = {
      platformName: form.platformName.trim(),
      warningReminderHours: Number(form.warningReminderHours),
      envWarningConsecutiveDays: Number(form.envWarningConsecutiveDays),
      yieldFluctuationPct: Number(form.yieldFluctuationPct),
      handledLossMinPct: Number(form.handledLossMinPct),
      handledLossMaxPct: Number(form.handledLossMaxPct),
      unhandledLossMinPct: Number(form.unhandledLossMinPct),
      unhandledLossMaxPct: Number(form.unhandledLossMaxPct),
      singleActiveBatchEnforced: Boolean(form.singleActiveBatchEnforced),
      genericVarietyTerms: terms.join('、'),
    }
    const data = await updateSystemConfigs(payload)
    const normalized = normalizeConfig(data && Object.keys(data).length > 0 ? data : payload)
    assignConfig(savedConfig, normalized)
    assignConfig(form, normalized)
    updatedAt.value = data?.updatedAt || data?.updated_at || new Date().toISOString()
    if (normalized.platformName !== previousName) {
      setPlatformName(normalized.platformName)
      document.title = `${route.meta.title || '系统配置'} - ${normalized.platformName}`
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
  align-items: flex-start;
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
  max-width: 760px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.config-grid {
 padding:20px 20px 2px; border-radius:12px; background:#f6f8fa;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 28px;
}

.config-grid :deep(.el-form-item) {
  margin-bottom: 18px;
}

.form-section-title {
  margin: 8px 0 14px;
  padding-top: 14px;
  border-top: 1px solid #edf2ee;
  color: #284b39;
  font-size: 16px;
  font-weight: 600;
}

.form-section-title:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: none;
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
  flex-wrap: wrap;
  gap: 12px;
}

.saved-state {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
  padding: 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.saved-state > span {
  color: #5d7366;
  font-size: 13px;
  font-weight: 600;
}

.saved-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.config-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
  padding-top: 18px;
  border-top: 1px solid #eef3ef;
}

@media (max-width: 800px) {
  .config-grid {
    grid-template-columns: 1fr;
  }
}
</style>

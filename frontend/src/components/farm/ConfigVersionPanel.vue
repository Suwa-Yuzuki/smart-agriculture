<template>
  <el-card shadow="never" class="config-card">
    <template #header>
      <div class="card-head">
        <div>
          <strong>配置与模拟审批</strong>
          <small>
            每个农场仅一份配置，修改直接生效；区域完成种植方式选择后可提交模拟审批，同时配置所需模拟侦测器，审批通过后方可开始模拟。
          </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="loadReadiness">刷新</el-button>
          <el-button v-if="canEditConfig" size="small" type="primary" plain @click="goEditConfig">
            编辑配置
          </el-button>
          <el-tooltip
            v-if="configExists"
            :disabled="!submitDisabledReason"
            :content="submitDisabledReason"
            placement="top"
          >
            <span>
              <el-button
                size="small"
                type="primary"
                :loading="submitting"
                :disabled="Boolean(submitDisabledReason)"
                @click="submitApproval"
              >
                提交模拟审批
              </el-button>
            </span>
          </el-tooltip>
          <el-tooltip
            v-if="configExists"
            :disabled="!deleteDisabledReason"
            :content="deleteDisabledReason"
            placement="top"
          >
            <span>
              <el-button
                size="small"
                type="danger"
                plain
                :loading="deleting"
                :disabled="!canDeleteConfig"
                @click="removeConfig"
              >
                删除当前配置
              </el-button>
            </span>
          </el-tooltip>
        </div>
      </div>
    </template>

    <el-alert
      v-if="loadError"
      type="error"
      :closable="false"
      show-icon
      title="加载配置与模拟审批信息失败"
      :description="loadError"
      class="panel-alert"
    />

    <div v-loading="loading" class="readiness-body">
      <el-empty
        v-if="!loading && !loadError && !configExists"
        description="该农场暂无配置"
        :image-size="72"
      >
        <el-button v-if="canEditConfig" type="primary" size="small" @click="goEditConfig">
          创建配置
        </el-button>
      </el-empty>

      <template v-else-if="readiness">
        <div class="status-grid">
          <div class="status-item">
            <span>区域数</span>
            <strong>{{ regionCount }} 个</strong>
            <small v-if="missingMethodRegions.length > 0">
              未选择种植方式：{{ missingMethodRegionsText }}
            </small>
            <small v-else-if="!hasRegions">暂无启用区域</small>
            <small v-else>各区域已完成种植方式选择</small>
          </div>
          <div class="status-item">
            <span>外部气候侦测器</span>
            <strong>
              <el-tag :type="externalTagType" size="small" effect="plain">
                {{ externalStatusLabel }}
              </el-tag>
            </strong>
            <small v-if="externalLabel">{{ externalLabel }}</small>
            <small v-else>开始模拟前需配置外部气候侦测器</small>
          </div>
          <div class="status-item">
            <span>区域模拟侦测器</span>
            <strong>{{ regionDetectorCount }} 个</strong>
            <small v-if="missingDetectorRegions.length > 0">
              待配置区域：{{ missingDetectorRegionsText }}
            </small>
            <small v-else-if="!hasRegions">暂无启用区域</small>
            <small v-else>非露天区域均已配置区域侦测器</small>
          </div>
          <div class="status-item">
            <span>模拟审批状态</span>
            <strong>
              <el-tag :type="approvalTag" size="small">{{ approvalLabel }}</el-tag>
            </strong>
            <small v-if="approval?.submittedAt">提交时间：{{ formatDateTimeShort(approval.submittedAt) }}</small>
            <small v-if="approval?.reviewedAt">审核时间：{{ formatDateTimeShort(approval.reviewedAt) }}</small>
          </div>
        </div>

        <el-alert
          v-if="approvalState === 'rejected'"
          type="error"
          :closable="false"
          show-icon
          :title="`模拟审批已驳回：${approvalComment || '请修改配置后重新提交'}`"
          class="panel-alert"
        />
        <el-alert
          v-else-if="approvalState === 'approved'"
          type="success"
          :closable="false"
          show-icon
          title="模拟审批已通过"
          class="panel-alert"
        />
        <el-alert
          v-else-if="approvalState === 'pending'"
          type="warning"
          :closable="false"
          show-icon
          title="模拟审批待管理员处理"
          description="审批期间可继续完善配置，但需审批通过后方可开始模拟。"
          class="panel-alert"
        />
        <el-alert
          v-else-if="approvalState === 'stale'"
          type="warning"
          :closable="false"
          show-icon
          title="配置已变更，需重新提交模拟审批"
          class="panel-alert"
        />
        <el-alert
          v-else-if="approvalState === 'voided'"
          type="info"
          :closable="false"
          show-icon
          title="原模拟审批已作废，请重新提交"
          class="panel-alert"
        />
        <el-alert
          v-else
          type="info"
          :closable="false"
          show-icon
          title="尚未提交模拟审批"
          description="请先完成区域种植方式选择与所需模拟侦测器配置，再提交模拟审批。"
          class="panel-alert"
        />

        <el-alert
          v-if="!isReady && reasons.length > 0"
          type="info"
          :closable="false"
          show-icon
          title="尚未满足开始模拟的条件"
          class="panel-alert"
        >
          <template #default>
            <ul class="reason-list">
              <li v-for="(reason, index) in reasons" :key="index">{{ reason }}</li>
            </ul>
          </template>
        </el-alert>
        <el-alert
          v-else-if="isReady"
          type="success"
          :closable="false"
          show-icon
          title="已满足开始模拟的全部前置条件"
          class="panel-alert"
        />
      </template>
    </div>
  </el-card>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { deleteFarmConfigVersion } from '@/api/farmConfigVersions'
import { getSimulationReadiness, submitSimulationApproval } from '@/api/simulationPlan'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'

const APPROVAL_STATE_META = {
  none: { label: '未提交', tagType: 'info' },
  pending: { label: '待审批', tagType: 'warning' },
  approved: { label: '已通过', tagType: 'success' },
  rejected: { label: '已驳回', tagType: 'danger' },
  stale: { label: '需重新提交', tagType: 'warning' },
  voided: { label: '已作废', tagType: 'info' },
}

const props = defineProps({
  farmId: { type: [Number, String], required: true },
  farm: { type: Object, default: null },
  portal: { type: String, default: 'user' },
})
const emit = defineEmits(['changed'])

const router = useRouter()
const authStore = useAuthStore()

const loading = ref(false)
const submitting = ref(false)
const deleting = ref(false)
const readiness = ref(null)
const loadError = ref('')

const portal = computed(() => props.portal || 'user')
const canEditConfig = computed(
  () =>
    authStore.can('farm-config:submit') ||
    authStore.can('region:manage') ||
    authStore.canAny([portal.value === 'admin' ? 'admin:sim-config' : 'user:sim-config']),
)

const approval = computed(() => readiness.value?.approval || null)

const approvalState = computed(() => {
  const state = readiness.value?.approvalState
  if (state) return state
  const current = approval.value
  if (!current) return 'none'
  if (current.status === 'pending') return 'pending'
  if (current.status === 'approved') return current.fingerprintValid === false ? 'stale' : 'approved'
  if (current.status === 'rejected') return 'rejected'
  if (current.status === 'voided') return 'voided'
  if (current.status === 'stale') return 'stale'
  return 'none'
})

const approvalLabel = computed(
  () => APPROVAL_STATE_META[approvalState.value]?.label || approvalState.value || '未提交',
)
const approvalTag = computed(() => APPROVAL_STATE_META[approvalState.value]?.tagType || 'info')
const approvalComment = computed(
  () => approval.value?.comment || approval.value?.reviewComment || approval.value?.remark || '',
)

const configExists = computed(() => {
  if (readiness.value) return Boolean(readiness.value.configVersionId)
  return Boolean(props.farm?.activeConfigVersionId || props.farm?.configVersionId)
})

const isReady = computed(() => Boolean(readiness.value?.ready))
const reasons = computed(() => labelsOf(readiness.value?.reasons))

const missingMethodRegions = computed(() => labelsOf(readiness.value?.regions?.missingMethodRegions))
const missingMethodRegionsText = computed(() => missingMethodRegions.value.join('、'))

const missingDetectorRegions = computed(() =>
  labelsOf(readiness.value?.detectors?.missingRegionDetectorRegions),
)
const missingDetectorRegionsText = computed(() => missingDetectorRegions.value.join('、'))

const regionCount = computed(() => {
  const value = readiness.value?.regions?.count
  return value === null || value === undefined ? '-' : value
})
const hasRegions = computed(() => Number(regionCount.value) > 0)

const regionDetectorCount = computed(() => {
  const value = readiness.value?.detectors?.regionCount
  if (value === null || value === undefined) return 0
  if (Array.isArray(value)) return value.length
  return value
})

const externalDetectorValue = computed(() => readiness.value?.detectors?.external)
const externalConfigured = computed(() => truthyFlag(externalDetectorValue.value))
const externalReady = computed(() => {
  const value = readiness.value?.detectors?.externalReady
  if (value !== undefined) return Boolean(value)
  const detector = externalDetectorValue.value
  if (!detector) return false
  if (typeof detector === 'object' && !Array.isArray(detector)) {
    return detector.status !== 'disabled'
  }
  return true
})
const externalTagType = computed(() => {
  if (!externalConfigured.value) return 'warning'
  return externalReady.value ? 'success' : 'warning'
})
const externalStatusLabel = computed(() => {
  if (!externalConfigured.value) return '未配置'
  return externalReady.value ? '已配置' : '已配置（停用）'
})
const externalLabel = computed(() => {
  const value = externalDetectorValue.value
  if (!value || typeof value !== 'object' || Array.isArray(value)) return ''
  const name = value.name || value.detectorCode || ''
  const status = value.status === 'disabled' ? '已停用' : value.status === 'active' ? '启用' : ''
  return [name, status].filter(Boolean).join(' · ')
})

const canSubmitApproval = computed(() => Boolean(readiness.value?.canSubmitApproval))
const submitDisabledReason = computed(() => {
  if (!configExists.value) return '请先创建配置'
  if (approvalState.value === 'pending') return '模拟审批待管理员处理，暂不可重复提交'
  if (approvalState.value === 'approved') return '模拟审批已通过，无需重复提交'
  if (!readiness.value) return '配置与模拟审批信息尚未加载'
  if (!canSubmitApproval.value) return reasons.value[0] || '尚未满足提交模拟审批的条件'
  return ''
})

const canDeleteConfig = computed(() => Boolean(readiness.value?.canDeleteConfig) && configExists.value)
const deleteDisabledReason = computed(() => {
  if (!configExists.value) return '当前没有配置'
  if (canDeleteConfig.value) return ''
  return (
    readiness.value?.deleteBlockedReason ||
    '当前存在种植批次或模拟运行等依赖，暂不可删除配置'
  )
})

function labelsOf(value) {
  let list = value
  if (list && !Array.isArray(list) && typeof list === 'object') {
    list = list.regions || list.list || list.items || list.names
  }
  if (!Array.isArray(list)) return []
  return list.map(labelOfItem).filter(Boolean)
}

function labelOfItem(item) {
  if (item === null || item === undefined) return ''
  if (typeof item === 'string' || typeof item === 'number') return String(item)
  return (
    item.displayName ||
    item.regionName ||
    item.name ||
    item.label ||
    item.message ||
    item.reason ||
    item.text ||
    (item.regionId || item.id ? `区域#${item.regionId || item.id}` : '')
  )
}

function truthyFlag(value) {
  if (value === null || value === undefined) return false
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value > 0
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') {
    return Boolean(
      value.id ||
        value.detectorCode ||
        value.name ||
        value.configured ||
        value.exists ||
        value.status,
    )
  }
  return Boolean(value)
}

async function loadReadiness() {
  if (!props.farmId) return
  loading.value = true
  loadError.value = ''
  try {
    readiness.value = (await getSimulationReadiness(props.farmId)) || null
  } catch (error) {
    readiness.value = null
    loadError.value = error.message || '加载配置与模拟审批信息失败'
    ElMessage.error(loadError.value)
  } finally {
    loading.value = false
  }
}

function goEditConfig() {
  router.push({
    path: `/${portal.value}/simulation-config`,
    query: { farmId: props.farmId },
  })
}

async function submitApproval() {
  if (submitDisabledReason.value) {
    ElMessage.warning(submitDisabledReason.value)
    return
  }
  try {
    await ElMessageBox.confirm(
      '确定提交模拟审批吗？提交后由管理员审批，审批通过后方可开始模拟。',
      '提交模拟审批',
      { type: 'warning', confirmButtonText: '提交审批', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  submitting.value = true
  try {
    await submitSimulationApproval(props.farmId)
    ElMessage.success('已提交管理员审批')
    emit('changed')
    await loadReadiness()
  } catch (error) {
    ElMessage.error(error.message || '提交模拟审批失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

async function removeConfig() {
  if (!canDeleteConfig.value) {
    if (deleteDisabledReason.value) ElMessage.warning(deleteDisabledReason.value)
    return
  }
  const configId = readiness.value?.configVersionId || props.farm?.activeConfigVersionId
  if (!configId) {
    ElMessage.warning('当前没有可删除的配置')
    return
  }
  try {
    await ElMessageBox.confirm(
      '删除后系统不会自动生成新配置，需要重新配置。确定删除当前配置吗？',
      '删除当前配置',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  deleting.value = true
  try {
    await deleteFarmConfigVersion(configId)
    ElMessage.success('当前配置已删除')
    emit('changed')
    await loadReadiness()
  } catch (error) {
    const blocked = error?.data?.deleteBlockedReason || error?.data?.reason
    ElMessage.error(blocked || error.message || '删除当前配置失败，请稍后重试')
    await loadReadiness()
  } finally {
    deleting.value = false
  }
}

watch(
  () => props.farmId,
  (value) => {
    if (!value) return
    readiness.value = null
    loadReadiness()
  },
)

// 农场详情刷新（区域、批次、模拟操作后）时同步刷新前置条件与审批状态。
watch(
  () => props.farm,
  (value) => {
    if (value && props.farmId) loadReadiness()
  },
)

onMounted(() => {
  if (props.farmId) loadReadiness()
})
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
  max-width: 640px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.panel-alert {
  margin-top: 12px;
}

.readiness-body {
  min-height: 90px;
}

.status-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.status-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border: 1px solid #e8f0ea;
  border-radius: 10px;
  background: #f7faf7;
}

.status-item > span {
  color: #8a9c91;
  font-size: 12px;
}

.status-item > strong {
  color: #2b5a3e;
  font-size: 14px;
  word-break: break-word;
}

.status-item small {
  color: #7a8d81;
  font-size: 12px;
  line-height: 1.6;
  word-break: break-word;
}

.reason-list {
  margin: 4px 0 0;
  padding-left: 18px;
  line-height: 1.8;
}

@media (max-width: 960px) {
  .status-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .status-grid {
    grid-template-columns: 1fr;
  }
}
</style>

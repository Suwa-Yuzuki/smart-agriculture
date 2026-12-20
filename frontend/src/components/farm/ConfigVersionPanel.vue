<template>
  <el-card shadow="never" class="config-card">
    <template #header>
      <div class="card-head">
        <div>
          <strong>配置版本</strong>
          <small>
            区域、种植方式、阈值、侦测器与外部环境的每次修改都会形成配置版本；待审批与被驳回版本会锁定模拟。
          </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="loadVersions">刷新</el-button>
          <el-button
            v-if="canCreateVersion"
            size="small"
            type="primary"
            :loading="creatingVersion"
            @click="createVersion"
          >
            新建配置版本
          </el-button>
          <el-button
            v-if="canEditInPage"
            size="small"
            type="primary"
            plain
            @click="goEditConfig"
          >
            前往配置编辑
          </el-button>
        </div>
      </div>
    </template>

    <el-alert
      v-if="lockHint"
      :type="lockHint.type"
      :closable="false"
      show-icon
      :title="lockHint.title"
      class="lock-alert"
    />

    <el-table v-loading="loading" :data="versions" stripe empty-text="暂无配置版本">
      <el-table-column label="版本" width="110">
        <template #default="{ row }">
          <div class="version-cell">
            <strong>v{{ row.versionNo ?? '-' }}</strong>
            <el-tag v-if="isActive(row)" type="success" size="small" effect="plain">当前生效</el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="configStatusTag(row.status)" size="small">
            {{ configStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="气候场景" min-width="120">
        <template #default="{ row }">{{ row.climateName || row.climateLocationName || row.climateLocation?.name || '-' }}</template>
      </el-table-column>
      <el-table-column label="区域/阈值" width="120">
        <template #default="{ row }">
          <span>{{ row.regionCount ?? row.regions?.length ?? '-' }} 区域</span>
        </template>
      </el-table-column>
      <el-table-column label="提交时间" width="150">
        <template #default="{ row }">{{ formatDateTimeShort(row.submittedAt) }}</template>
      </el-table-column>
      <el-table-column label="审核时间" width="150">
        <template #default="{ row }">{{ formatDateTimeShort(row.reviewedAt) }}</template>
      </el-table-column>
      <el-table-column label="审核意见" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">{{ row.reviewComment || '-' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="190" fixed="right">
        <template #default="{ row }">
          <div class="row-actions">
            <el-button link type="primary" @click="openDetail(row)">详情</el-button>
            <el-button
              v-if="row.status === 'draft' && canSubmitVersion"
              link
              type="primary"
              @click="submitVersion(row)"
            >
              提交审批
            </el-button>
            <el-button
              v-if="row.status === 'draft' || row.status === 'approved' || row.status === 'rejected'"
              link
              type="primary"
              @click="goEditConfig(row)"
            >
              {{ row.status === 'draft' ? '编辑配置' : '调整配置' }}
            </el-button>
          </div>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" title="配置版本详情" size="640px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detail">
          <div class="detail-head">
            <div>
              <span class="eyebrow">配置版本</span>
              <h3>v{{ detail.versionNo }} · {{ detail.climateName || detail.climateLocationName || '-' }}</h3>
              <p>
                创建 {{ formatDateTimeShort(detail.createdAt) }}；提交
                {{ formatDateTimeShort(detail.submittedAt) }}；审核
                {{ formatDateTimeShort(detail.reviewedAt) }}
              </p>
            </div>
            <el-tag :type="configStatusTag(detail.status)" effect="plain">
              {{ configStatusLabel(detail.status) }}
            </el-tag>
          </div>
          <p v-if="detail.reviewComment" class="review-comment">
            审核意见：{{ detail.reviewComment }}
          </p>

          <el-empty
            v-if="detailRegions.length === 0"
            description="该版本暂无区域快照"
            :image-size="80"
          />
          <div v-for="region in detailRegions" :key="region.id" class="region-block">
            <div class="region-head">
              <strong>{{ region.displayName }}</strong>
              <span>
                {{ formatNumber(region.area) }} 亩 ·
                {{ plantingMethodLabel(region.plantingMethod) }}
              </span>
            </div>
            <el-table :data="region.metrics" size="small" border empty-text="暂无阈值行">
              <el-table-column label="条件" width="100">
                <template #default="{ row }">{{ conditionLabel(row.conditionKey) }}</template>
              </el-table-column>
              <el-table-column label="阈值 / 说明" min-width="150">
                <template #default="{ row }">{{ metricSummary(row) }}</template>
              </el-table-column>
              <el-table-column label="来源" width="80">
                <template #default="{ row }">{{ metricSourceLabel(row.source) }}</template>
              </el-table-column>
              <el-table-column label="预警" width="70">
                <template #default="{ row }">
                  <el-tag v-if="row.alertEnabled" type="warning" size="small">启用</el-tag>
                  <span v-else class="muted">关闭</span>
                </template>
              </el-table-column>
            </el-table>
            <div class="detector-line">
              模拟侦测器：
              <template v-if="region.detectors.length > 0">
                <el-tag
                  v-for="detector in region.detectors"
                  :key="detector.id || detector.detectorCode"
                  size="small"
                  effect="plain"
                  class="detector-tag"
                >
                  {{ detector.name || detector.detectorCode }}（{{ envMetricLabel(detector.metricKey) }}）
                </el-tag>
              </template>
              <span v-else class="muted">无</span>
            </div>
          </div>
        </template>
      </div>
    </el-drawer>
  </el-card>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as farmConfigVersionsApi from '@/api/farmConfigVersions'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { formatNumber, listOf, pick } from '@/utils/list'
import {
  CONDITION_KEYS,
  configStatusLabel,
  configStatusTag,
  conditionLabel,
  envMetricLabel,
  isNumericCondition,
  plantingMethodLabel,
} from '@/utils/v2'

const props = defineProps({
  farmId: { type: [Number, String], required: true },
  farm: { type: Object, default: null },
  portal: { type: String, default: 'user' },
})
const emit = defineEmits(['changed'])

const router = useRouter()
const authStore = useAuthStore()

const loading = ref(false)
const versions = ref([])
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)
const detailRegions = ref([])
const creatingVersion = ref(false)

const portal = computed(() => props.portal || 'user')
const canManage = computed(
  () =>
    authStore.can('farm-config:submit') ||
    authStore.can('region:manage') ||
    authStore.canAny([portal.value === 'admin' ? 'admin:sim-config' : 'user:sim-config']),
)
const canSubmitVersion = computed(
  () => authStore.can('farm-config:submit') || authStore.canAny([portal.value === 'admin' ? 'admin:sim-config' : 'user:sim-config']),
)
const canEditInPage = computed(() => canManage.value)

const sortedVersions = computed(() =>
  [...versions.value].sort((a, b) => Number(b.versionNo || 0) - Number(a.versionNo || 0)),
)
const latest = computed(() => sortedVersions.value[0] || null)

const canCreateVersion = computed(() => {
  if (!canManage.value) return false
  return !latest.value || ['approved', 'rejected'].includes(latest.value.status)
})

const lockHint = computed(() => {
  if (!latest.value) {
    return {
      type: 'info',
      title: '尚未生成配置版本，可通过“新建配置版本”或在配置编辑页新增区域后生成。',
    }
  }
  if (latest.value.status === 'pending') {
    return {
      type: 'warning',
      title: '最新配置版本正在审批中，配置已锁定，暂不可修改或开始模拟。',
    }
  }
  if (latest.value.status === 'rejected') {
    return {
      type: 'error',
      title: '最新配置版本已被驳回，配置锁定且不可开始模拟；请调整配置生成新版本后重新提交。',
    }
  }
  if (latest.value.status === 'draft') {
    return {
      type: 'info',
      title: '存在草稿配置版本，提交审批并通过前不可开始模拟。',
    }
  }
  return null
})

function isActive(row) {
  return (
    row.status === 'approved' &&
    props.farm?.activeConfigVersionId &&
    String(row.id) === String(props.farm.activeConfigVersionId)
  )
}

function metricSummary(metric) {
  if (isNumericCondition(metric.conditionKey)) {
    const min = metric.lowerValue ?? metric.lower_value
    const max = metric.upperValue ?? metric.upper_value
    const unit = metric.unit || CONDITION_KEYS.find((item) => item.key === metric.conditionKey)?.unit || ''
    if ((min === null || min === undefined || min === '') && (max === null || max === undefined || max === '')) {
      return metric.rawValue || '-'
    }
    return `${min ?? '-'} ~ ${max ?? '-'} ${unit}`
  }
  return metric.rawValue || metric.raw_value || '-'
}

function metricSourceLabel(source) {
  if (source === 'crop') return '作物A'
  if (source === 'manual') return '手工'
  if (source === 'legacy') return '历史迁移'
  return source || '-'
}

function normalizeRows(data) {
  const version = data?.version || data?.configVersion || data || {}
  const regions = listOf(data?.regions || data?.configRegions || version.regions || version.configRegions)
  const flatMetrics = listOf(data?.metrics || version.metrics || version.configMetrics)
  const flatDetectors = listOf(data?.detectors || version.detectors || version.configDetectors)
  return {
    version,
    regions: regions.map((region) => {
      const metrics =
        listOf(region.metrics || region.configMetrics).length > 0
          ? listOf(region.metrics || region.configMetrics)
          : flatMetrics.filter(
              (item) =>
                String(pick(item, ['configRegionId', 'regionId', 'farmConfigRegionId'])) ===
                String(region.id),
            )
      const detectors =
        listOf(region.detectors || region.configDetectors).length > 0
          ? listOf(region.detectors || region.configDetectors)
          : flatDetectors.filter(
              (item) =>
                String(pick(item, ['configRegionId', 'regionId', 'farmConfigRegionId'])) ===
                String(region.id),
            )
      return {
        ...region,
        metrics:
          metrics.length > 0
            ? metrics
            : CONDITION_KEYS.map((item) => ({
                conditionKey: item.key,
                unit: item.unit,
                rawValue: '-',
                source: '-',
                alertEnabled: false,
              })),
        detectors,
      }
    }),
  }
}

async function loadVersions() {
  loading.value = true
  try {
    const data = await farmConfigVersionsApi.listFarmConfigVersions({
      farmId: props.farmId,
      page: 1,
      pageSize: 50,
    })
    versions.value = listOf(data)
  } catch (error) {
    ElMessage.error(error.message || '加载配置版本失败')
  } finally {
    loading.value = false
  }
}

async function createNewVersion(navigate) {
  if (!canCreateVersion.value) {
    ElMessage.warning(lockHint.value?.title || '当前暂不可新建配置版本')
    return
  }
  creatingVersion.value = true
  try {
    const data = await farmConfigVersionsApi.createFarmConfigVersion({
      farmId: props.farmId,
      climateLocationId: props.farm?.climateLocationId ?? null,
    })
    ElMessage.success('新的配置版本已创建')
    emit('changed', data)
    const newId = data?.id ?? data?.version?.id
    if (navigate && newId) {
      router.push({
        path: `/${portal.value}/simulation-config`,
        query: { farmId: props.farmId, versionId: newId },
      })
      return
    }
    await loadVersions()
  } catch (error) {
    ElMessage.error(error.message || '创建配置版本失败')
  } finally {
    creatingVersion.value = false
  }
}

function createVersion() {
  createNewVersion(true)
}

async function submitVersion(row) {
  try {
    await ElMessageBox.confirm(
      `确定提交配置版本 v${row.versionNo} 审批吗？提交后配置将锁定，审批期间不可修改或开始模拟。`,
      '提交配置版本',
      { type: 'warning', confirmButtonText: '提交审批', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await farmConfigVersionsApi.submitFarmConfigVersion(row.id)
    ElMessage.success('配置版本已提交审批')
    emit('changed')
    await loadVersions()
  } catch (error) {
    ElMessage.error(error.message || '提交失败，请稍后重试')
  }
}

async function openDetail(row) {
  detailVisible.value = true
  detail.value = row
  detailRegions.value = []
  detailLoading.value = true
  try {
    const data = await farmConfigVersionsApi.getFarmConfigVersion(row.id)
    const normalized = normalizeRows(data)
    detail.value = { ...row, ...normalized.version }
    detailRegions.value = normalized.regions
  } catch (error) {
    ElMessage.error(error.message || '加载配置版本详情失败')
  } finally {
    detailLoading.value = false
  }
}

function goEditConfig(row) {
  const pending = versions.value.find((item) => item.status === 'pending')
  if (pending) {
    ElMessage.warning('存在待审批的配置版本，请先完成审批后再调整配置')
    return
  }
  const draft = versions.value.find((item) => item.status === 'draft')
  const targetId = row?.status === 'draft' ? row.id : draft?.id
  if (targetId) {
    router.push({
      path: `/${portal.value}/simulation-config`,
      query: { farmId: props.farmId, versionId: targetId },
    })
    return
  }
  if (!canCreateVersion.value) {
    ElMessage.warning('当前暂不可调整配置')
    return
  }
  createNewVersion(true)
}

watch(
  () => props.farmId,
  (value) => {
    if (value) loadVersions()
  },
)

onMounted(loadVersions)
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

.lock-alert {
  margin-bottom: 14px;
}

.version-cell {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.detail-body {
  min-height: 200px;
  padding: 0 4px 16px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf2ee;
}

.eyebrow {
  color: #93a49a;
  font-size: 12px;
}

.detail-head h3 {
  margin: 6px 0 4px;
  color: #214330;
  font-size: 18px;
}

.detail-head p {
  margin: 0;
  color: #7a8d81;
  font-size: 12px;
  line-height: 1.7;
}

.review-comment {
  margin: 12px 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f6f9f6;
  color: #5c7164;
  font-size: 13px;
}

.region-block {
  margin-top: 18px;
}

.region-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
}

.region-head strong {
  color: #284b39;
  font-size: 14px;
}

.region-head span {
  color: #8a9c91;
  font-size: 12px;
}

.detector-line {
  margin-top: 10px;
  color: #6d8275;
  font-size: 12px;
  line-height: 1.9;
}

.detector-tag {
  margin: 0 6px 4px 0;
}

.muted {
  color: #9aa9a0;
}
</style>

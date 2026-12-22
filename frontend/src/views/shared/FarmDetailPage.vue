<template>
  <div class="page-stack farm-detail">
    <el-alert
      v-if="loadError"
      type="error"
      :closable="false"
      show-icon
      :title="loadErrorStatus === 403 ? '无权访问该农场' : '加载农场失败'"
      :description="loadError"
      class="full-alert"
    >
      <template #default>
        <el-button v-if="loadErrorStatus !== 403" size="small" @click="loadAll">重试</el-button>
        <el-button size="small" @click="goBack">返回列表</el-button>
      </template>
    </el-alert>

    <el-card id="farm-top" v-if="farm" v-loading="loading" shadow="never" class="hero-card">
      <div class="hero-head">
        <div class="hero-main">
          <div class="hero-eyebrow">
            <el-button link type="primary" @click="goBack">
              <el-icon><ArrowLeft /></el-icon>
              返回农场列表
            </el-button>
            <span v-if="isAdmin">管理端</span>
            <span v-else>用户端</span>
          </div>
          <h2>{{ farm.name }}</h2>
          <div class="hero-tags">
            <el-tag :type="approvalStatusTag(farm.approvalStatus)" size="small">
              审批：{{ approvalStatusLabel(farm.approvalStatus) }}
            </el-tag>
            <el-tag :type="farmStatusTag(farm.status)" size="small">
              {{ farmStatusLabel(farm.status) }}
            </el-tag>
          </div>
        </div>
        <div class="hero-actions">
          <el-button
            v-if="canSubmitFarm && canSubmitFarmNow"
            type="primary"
            :loading="submitting"
            @click="submitFarm"
          >
            提交农场审批
          </el-button>
          <el-button v-if="canEditFarm" @click="editVisible = true">编辑农场</el-button>
          <el-button
            v-if="isAdmin && canEditFarm"
            :type="farm.status === 'active' ? 'warning' : 'success'"
            plain
            @click="toggleFarmStatus"
          >
            {{ farm.status === 'active' ? '停用农场' : '启用农场' }}
          </el-button>
        </div>
      </div>

      <el-alert
        v-if="farm.approvalStatus === 'rejected'"
        type="error"
        :closable="false"
        show-icon
        title="农场申请已被驳回"
        :description="
          farm.reviewComment || farm.rejectReason || '请修改农场信息与配置后重新提交审批。'
        "
        class="hero-alert"
      />
      <el-alert
        v-else-if="farm.approvalStatus === 'pending'"
        type="warning"
        :closable="false"
        show-icon
        title="农场申请审批中，通过前不可新增区域、批次或开始模拟"
        class="hero-alert"
      />
      <el-alert
        v-else-if="farm.approvalStatus !== 'approved'"
        type="info"
        :closable="false"
        show-icon
        title="农场申请尚未提交"
        description="保存草稿后请提交审批；审批通过后可新增区域、创建批次并开始模拟。"
        class="hero-alert"
      />
      <el-alert
        v-if="farm.status === 'disabled'"
        type="warning"
        :closable="false"
        show-icon
        title="农场已停用，不可新增区域、批次或开始模拟，历史数据保留"
        class="hero-alert"
      />
      <div class="info-grid">
        <div>
          <span>负责人</span>
          <strong>{{
            farm.ownerName || farm.ownerRealName || `用户#${farm.ownerUserId ?? '-'}`
          }}</strong>
        </div>
        <div>
          <span>联系方式</span>
          <strong>{{ farm.contact || '-' }}</strong>
        </div>
        <div>
          <span>地理气候环境</span>
          <strong>{{ farm.climateName || farm.climateLocationName || '-' }}</strong>
        </div>
        <div>
          <span>总面积 / 已用 / 剩余（亩）</span>
          <strong>
            {{ formatNumber(areaInfo.totalArea ?? farm.totalArea) }} /
            {{ formatNumber(areaInfo.usedArea) }} /
            {{ formatNumber(areaInfo.remainingArea) }}
          </strong>
        </div>
        <div>
          <span>区域数量</span>
          <strong>{{ areaInfo.regionsCount ?? regions.length }} 个</strong>
        </div>
        <div>
          <span>当前模拟日期</span>
          <strong>{{ farm.simulationCurrentDate || '尚未开始模拟' }}</strong>
        </div>
      </div>
      <p v-if="farm.description" class="farm-description">{{ farm.description }}</p>
    </el-card>

    <template v-if="farm">
      <nav class="farm-jump" aria-label="农场详情分区">
        <button @click="jumpTo('farm-top')">农场概况</button>
        <button @click="jumpTo('farm-config')">配置与审批</button>
        <button @click="jumpTo('farm-regions')">种植区域</button>
        <button @click="jumpTo('farm-run')">模拟运行</button>
      </nav>
      <div id="farm-config" class="farm-anchor">
        <ConfigVersionPanel
          :farm-id="farm.id"
          :farm="farm"
          :portal="portal"
          @changed="handleConfigChanged"
        />
      </div>
      <el-card id="farm-regions" shadow="never" class="regions-card">
        <template #header>
          <div class="section-head">
            <div>
              <strong>区域</strong>
              <small> 区域按创建顺序编号，总面积不能超过农场面积。 </small>
            </div>
            <el-tooltip
              :disabled="!addRegionDisabledReason"
              :content="addRegionDisabledReason"
              placement="top"
            >
              <span>
                <el-button
                  type="primary"
                  size="small"
                  :disabled="Boolean(addRegionDisabledReason)"
                  @click="openCreateRegion"
                >
                  <el-icon><Plus /></el-icon>
                  新增区域
                </el-button>
              </span>
            </el-tooltip>
          </div>
        </template>

        <el-empty v-if="regions.length === 0" :description="regionsEmptyText" :image-size="84" />

        <div v-else class="region-grid">
          <article v-for="region in regions" :key="region.id" class="region-card">
            <div class="region-top">
              <div>
                <h3>{{ region.displayName || region.name }}</h3>
                <p>
                  {{ region.cropName || '作物' }}
                  <template v-if="region.varietyLabel"> · {{ region.varietyLabel }}</template>
                </p>
              </div>
              <el-tag :type="region.status === 'active' ? 'success' : 'info'" size="small">
                {{ region.status === 'active' ? '启用' : '停用' }}
              </el-tag>
            </div>

            <el-alert
              v-if="region.genericWarning"
              type="warning"
              :closable="false"
              show-icon
              :title="`品种泛化词“${region.varietyLabel || '泛化品种'}”未进入区域标题，仅作为参考信息`"
              class="generic-alert"
            />

            <div class="region-meta">
              <div>
                <span>面积</span>
                <strong>{{ formatNumber(region.area) }} 亩</strong>
              </div>
              <div>
                <span>种植模式</span>
                <strong>{{ plantingMethodLabel(region.plantingMethod) }}</strong>
              </div>
              <div>
                <span>生长周期</span>
                <strong>{{ growthCycle(region) }}</strong>
              </div>
              <div>
                <span>生长状态</span>
                <strong>
                  <el-tag
                    v-if="activeBatch(region)?.growthStatus"
                    :type="growthStatusTag(activeBatch(region).growthStatus)"
                    size="small"
                  >
                    {{ growthStatusLabel(activeBatch(region).growthStatus) }}
                  </el-tag>
                  <span v-else class="muted">暂无活动批次</span>
                </strong>
              </div>
              <div>
                <span>风险状态</span>
                <strong>
                  <el-tag
                    v-if="activeBatch(region)?.riskStatus"
                    :type="riskStatusTag(activeBatch(region).riskStatus)"
                    size="small"
                  >
                    {{ riskStatusLabel(activeBatch(region).riskStatus) }}
                  </el-tag>
                  <span v-else class="muted">-</span>
                </strong>
              </div>
              <div>
                <span>当前批次</span>
                <strong>{{
                  activeBatch(region)?.batchNo || activeBatch(region)?.batchName || '-'
                }}</strong>
              </div>
            </div>

            <p v-if="region.plantingNotes" class="region-notes">
              种植注意事项：{{ region.plantingNotes }}
            </p>

            <button type="button" class="condition-toggle" @click="toggleConditions(region)">
              <span>12项适种条件摘要</span>
              <el-icon><component :is="conditionsOpen[region.id] ? ArrowUp : ArrowDown" /></el-icon>
            </button>
            <div
              v-if="conditionsOpen[region.id]"
              v-loading="conditionsLoading[region.id]"
              class="condition-grid"
            >
              <div v-for="item in conditionsOf(region)" :key="item.key" class="condition-item">
                <span>{{ item.label }}</span>
                <strong>{{ item.text }}</strong>
              </div>
            </div>

            <div class="region-actions">
              <el-button
                link
                type="primary"
                :disabled="regionLocked"
                @click="openEditRegion(region)"
              >
                编辑
              </el-button>
              <el-button
                link
                type="primary"
                :disabled="regionLocked || Boolean(activeBatch(region))"
                :title="activeBatch(region) ? '该区域已有活动批次，请先采收或等待当前批次结束' : ''"
                @click="openBatchDialog(region)"
              >
                生长周期与采收
              </el-button>
              <el-button
                link
                type="primary"
                :disabled="regionLocked"
                @click="openFarmingDialog(region)"
              >
                新增农事记录
              </el-button>
              <el-button
                link
                type="primary"
                :disabled="regionLocked"
                @click="openHarvestDialog(region)"
              >
                新增采收记录
              </el-button>
              <el-button link type="danger" :disabled="regionLocked" @click="deleteRegion(region)">
                删除
              </el-button>
            </div>
          </article>
        </div>
      </el-card>

      <div id="farm-run" class="farm-anchor">
        <SimulationWorkbench
          :farm="farm"
          :portal="portal"
          @changed="handleSimulationChanged"
          @completed="handleSimulationCompleted"
        />
      </div>
    </template>

    <el-empty
      v-else-if="!loading && !loadError"
      description="未找到农场或无权访问"
      :image-size="90"
    >
      <el-button type="primary" @click="goBack">返回农场列表</el-button>
    </el-empty>

    <RegionDialog
      v-if="farm"
      v-model="regionDialogVisible"
      :farm-id="farm.id"
      :region="editingRegion"
      :remaining-area="Number(areaInfo.remainingArea || 0)"
      :total-area="Number(areaInfo.totalArea ?? farm.totalArea ?? 0)"
      @saved="handleRegionSaved"
    />
    <BatchCreateDialog
      v-if="farm"
      v-model="batchDialogVisible"
      :farm-id="farm.id"
      :farm-name="farm.name"
      :farm-owner-user-id="farm.ownerUserId"
      :region="batchRegion"
      @saved="handleBatchSaved"
    />
    <FarmingRecordDialog
      v-if="farm"
      v-model="farmingDialogVisible"
      :farm-id="farm.id"
      :region-id="farmingRegion?.id"
      :batch-id="farmingBatchId"
      :portal="portal"
      @saved="handleRecordSaved"
    />
    <HarvestRecordDialog
      v-if="farm"
      v-model="harvestDialogVisible"
      :farm-id="farm.id"
      :region-id="harvestRegion?.id"
      :batch-id="harvestBatchId"
      @saved="handleRecordSaved"
    />
    <FarmFormDialog v-model="editVisible" :portal="portal" :farm="farm" @saved="handleFarmSaved" />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, ArrowLeft, ArrowUp, Plus } from '@element-plus/icons-vue'
import * as cropsApi from '@/api/crops'
import * as farmRegionsApi from '@/api/farmRegions'
import * as farmsApi from '@/api/farms'
import * as plantingBatchesApi from '@/api/plantingBatches'
import BatchCreateDialog from '@/components/farm/BatchCreateDialog.vue'
import ConfigVersionPanel from '@/components/farm/ConfigVersionPanel.vue'
import FarmFormDialog from '@/components/farm/FarmFormDialog.vue'
import RegionDialog from '@/components/farm/RegionDialog.vue'
import SimulationWorkbench from '@/components/farm/SimulationWorkbench.vue'
import FarmingRecordDialog from '@/components/farming/FarmingRecordDialog.vue'
import HarvestRecordDialog from '@/components/farming/HarvestRecordDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf, pick } from '@/utils/list'
import {
  CONDITION_KEYS,
  approvalStatusLabel,
  approvalStatusTag,
  farmStatusLabel,
  farmStatusTag,
  formatRangeValue,
  growthStatusLabel,
  growthStatusTag,
  isNumericCondition,
  plantingMethodLabel,
  riskStatusLabel,
  riskStatusTag,
} from '@/utils/v2'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() => (isAdmin.value ? 'admin:farms' : 'user:farms'))

function jumpTo(id){ document.getElementById(id)?.scrollIntoView({block:'start'}) }
const loading = ref(false)
const loadError = ref('')
const loadErrorStatus = ref(null)
const submitting = ref(false)
const farm = ref(null)
const areaInfo = reactive({
  totalArea: null,
  usedArea: 0,
  remainingArea: 0,
  regionsCount: 0,
})
const regions = ref([])
const batches = ref([])

const regionDialogVisible = ref(false)
const editingRegion = ref(null)
const batchDialogVisible = ref(false)
const batchRegion = ref(null)
const farmingDialogVisible = ref(false)
const farmingRegion = ref(null)
const farmingBatchId = ref(null)
const harvestDialogVisible = ref(false)
const harvestRegion = ref(null)
const harvestBatchId = ref(null)
const editVisible = ref(false)

const conditionsOpen = reactive({})
const conditionsLoading = reactive({})
const cropInfoCache = reactive({})

const canEditFarm = computed(
  () => authStore.can('farm:update') || authStore.canAny([menuPermission.value]),
)
const canSubmitFarm = computed(
  () => authStore.can('farm:submit') || authStore.canAny([menuPermission.value]),
)
const canManageRegion = computed(
  () => authStore.can('region:manage') || authStore.canAny([menuPermission.value]),
)
const canSubmitFarmNow = computed(
  () => farm.value?.approvalStatus === 'draft' || farm.value?.approvalStatus === 'rejected',
)

const regionLocked = computed(
  () =>
    !canManageRegion.value ||
    farm.value?.approvalStatus !== 'approved' ||
    farm.value?.status !== 'active',
)

const addRegionDisabledReason = computed(() => {
  if (!canManageRegion.value) return '当前账号缺少区域管理权限'
  if (farm.value?.approvalStatus !== 'approved') return '农场审批通过后才能新增区域'
  if (farm.value?.status !== 'active') return '农场已停用，不可新增区域'
  const remaining = Number(areaInfo.remainingArea || 0)
  if (remaining <= 0) return '剩余面积为 0 亩，不可继续新增区域'
  return ''
})

const regionsEmptyText = computed(() => {
  if (addRegionDisabledReason.value) return `暂无区域：${addRegionDisabledReason.value}`
  return '暂无区域，点击右上角“新增区域”开始配置种植'
})

function goBack() {
  router.push(`/${portal.value}/farms`)
}

function activeBatch(region) {
  if (region.activeBatch) return region.activeBatch
  const matched = batches.value
    .filter(
      (batch) =>
        String(batch.regionId) === String(region.id) &&
        ['planned', 'growing', 'harvestable'].includes(batch.growthStatus || batch.status),
    )
    .sort((a, b) => Number(b.id || 0) - Number(a.id || 0))
  return matched[0] || null
}

function growthCycle(region) {
  const batch = activeBatch(region)
  const days =
    batch?.growthCycleDays ||
    region.growthCycleDays ||
    region.cropGrowthCycleDays ||
    cropInfoCache[region.cropId]?.growthCycleDays
  return days ? `${days} 天` : '-'
}

function cropInfoOf(region) {
  return cropInfoCache[region.cropId] || null
}

function normalizeConditions(source) {
  const conditions = listOf(source?.conditions || source?.cropConditions)
  return CONDITION_KEYS.map((item) => {
    const found = conditions.find(
      (condition) =>
        (condition.conditionKey || condition.condition_key || condition.key) === item.key,
    )
    let text = '-'
    if (found) {
      if (isNumericCondition(item.key)) {
        const min = pick(found, ['minValue', 'min_value', 'lowerValue', 'lower_value'])
        const max = pick(found, ['maxValue', 'max_value', 'upperValue', 'upper_value'])
        text =
          min === undefined && max === undefined
            ? found.rawValue || found.raw_value || '-'
            : formatRangeValue(min, max, found.unit || item.unit)
      } else {
        text = found.rawValue || found.raw_value || '-'
      }
    }
    return { key: item.key, label: item.label, text }
  })
}

function conditionsOf(region) {
  const nested = region.conditions || region.cropConditions
  if (nested && nested.length > 0) return normalizeConditions({ conditions: nested })
  const cached = cropInfoOf(region)
  if (cached) return normalizeConditions(cached)
  return CONDITION_KEYS.map((item) => ({ key: item.key, label: item.label, text: '-' }))
}

async function toggleConditions(region) {
  conditionsOpen[region.id] = !conditionsOpen[region.id]
  if (!conditionsOpen[region.id]) return
  if (region.conditions || region.cropConditions || cropInfoCache[region.cropId]) return
  if (!region.cropId) return
  conditionsLoading[region.id] = true
  try {
    const data = await cropsApi.getCrop(region.cropId)
    cropInfoCache[region.cropId] = data?.crop || data || {}
  } catch (error) {
    ElMessage.error(error.message || '加载作物适种条件失败')
  } finally {
    conditionsLoading[region.id] = false
  }
}

async function loadFarm() {
  const data = await farmsApi.getFarm(route.params.id)
  farm.value = data?.farm || data || null
}

async function loadArea() {
  try {
    const data = await farmsApi.getFarmAvailableArea(route.params.id)
    const info = data?.availableArea || data || {}
    Object.assign(areaInfo, {
      totalArea: info.totalArea ?? farm.value?.totalArea ?? null,
      usedArea: info.usedArea ?? 0,
      remainingArea: info.remainingArea ?? 0,
      regionsCount: info.regionsCount ?? regions.value.length,
    })
  } catch {
    // 面积接口失败时使用列表数据估算。
    const used = regions.value.reduce((sum, region) => sum + Number(region.area || 0), 0)
    const total = Number(farm.value?.totalArea || 0)
    Object.assign(areaInfo, {
      totalArea: total,
      usedArea: used,
      remainingArea: Math.max(0, total - used),
      regionsCount: regions.value.length,
    })
  }
}

async function loadRegions() {
  const data = await farmRegionsApi.listFarmRegions({
    farmId: route.params.id,
    page: 1,
    pageSize: 200,
  })
  regions.value = listOf(data)
  for (const region of regions.value) {
    if (conditionsOpen[region.id] === undefined) conditionsOpen[region.id] = false
    if (region.cropId && (region.conditions || region.cropConditions) && !cropInfoCache[region.cropId]) {
      cropInfoCache[region.cropId] = {
        conditions: region.conditions || region.cropConditions,
      }
    }
  }
  // 预取作物档案，用于区域卡片的生长周期与 12 项适种条件摘要。
  const cropIds = [
    ...new Set(regions.value.map((region) => region.cropId).filter((id) => id !== null && id !== undefined)),
  ]
  await Promise.all(
    cropIds.map(async (cropId) => {
      try {
        const data = await cropsApi.getCrop(cropId)
        const item = data?.crop
          ? {
              ...data.crop,
              conditions: data.conditions || data.crop.conditions || data.cropConditions,
            }
          : data || {}
        cropInfoCache[cropId] = { ...(cropInfoCache[cropId] || {}), ...item }
      } catch {
        // 单个作物档案加载失败不影响其他区域展示。
      }
    }),
  )
}

async function loadBatches() {
  try {
    const data = await plantingBatchesApi.listPlantingBatches({
      farmId: route.params.id,
      page: 1,
      pageSize: 100,
    })
    batches.value = listOf(data)
  } catch {
    batches.value = []
  }
}

async function loadAll({ silent = false } = {}) {
  if (!silent) loading.value = true
  loadError.value = ''
  loadErrorStatus.value = null
  try {
    await loadFarm()
    await Promise.all([loadRegions(), loadBatches()])
    await loadArea()
  } catch (error) {
    loadErrorStatus.value = error.status || null
    if ([403, 404].includes(Number(error.status))) farm.value = null
    if (!silent) loadError.value = error.message || '加载农场详情失败'
  } finally {
    loading.value = false
  }
}

async function refreshDetail() {
  await loadAll({ silent: true })
}

function openCreateRegion() {
  if (addRegionDisabledReason.value) {
    ElMessage.warning(addRegionDisabledReason.value)
    return
  }
  editingRegion.value = null
  regionDialogVisible.value = true
}

function openEditRegion(region) {
  if (regionLocked.value) {
    ElMessage.warning('当前状态不可编辑区域')
    return
  }
  editingRegion.value = region
  regionDialogVisible.value = true
}

function openBatchDialog(region) {
  if (regionLocked.value) {
    ElMessage.warning('当前状态不可创建批次')
    return
  }
  if (activeBatch(region)) {
    ElMessage.warning('该区域已有活动批次，请先采收或等待当前批次结束')
    return
  }
  batchRegion.value = region
  batchDialogVisible.value = true
}

function openFarmingDialog(region) {
  const batch = activeBatch(region)
  if (!batch) {
    ElMessage.warning('该区域暂无活动批次，请先通过“生长周期与采收”创建批次')
    return
  }
  farmingRegion.value = region
  farmingBatchId.value = batch.id
  farmingDialogVisible.value = true
}

function openHarvestDialog(region) {
  const batch = activeBatch(region)
  if (!batch) {
    ElMessage.warning('该区域暂无活动批次，请先通过“生长周期与采收”创建批次')
    return
  }
  harvestRegion.value = region
  harvestBatchId.value = batch.id
  harvestDialogVisible.value = true
}

async function deleteRegion(region) {
  try {
    await ElMessageBox.confirm(
      `确定删除区域“${region.displayName}”吗？存在批次、农事或采收关联的区域不可删除，可改为停用。`,
      '删除区域',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await farmRegionsApi.deleteFarmRegion(region.id)
    ElMessage.success('区域已删除')
    await refreshDetail()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

async function handleRegionSaved() {
  await refreshDetail()
}

async function handleBatchSaved() {
  await refreshDetail()
}

async function handleRecordSaved() {
  await refreshDetail()
}

async function handleConfigChanged() {
  await refreshDetail()
}

async function handleSimulationChanged() {
  await refreshDetail()
}

async function handleSimulationCompleted() {
  await refreshDetail()
}

async function handleFarmSaved() {
  await refreshDetail()
}

async function submitFarm() {
  if (!farm.value) return
  try {
    await ElMessageBox.confirm(
      `确定提交农场“${farm.value.name}”的审批申请吗？提交后农场信息将锁定，审批期间不可修改。`,
      '提交农场审批',
      { type: 'warning', confirmButtonText: '提交审批', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  submitting.value = true
  try {
    await farmsApi.submitFarm(farm.value.id)
    ElMessage.success('农场申请已提交审批')
    await refreshDetail()
  } catch (error) {
    ElMessage.error(error.message || '提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}

async function toggleFarmStatus() {
  if (!farm.value) return
  const next = farm.value.status === 'active' ? 'disabled' : 'active'
  const label = next === 'active' ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `确定${label}农场“${farm.value.name}”吗？停用后不可新增区域、批次或开始模拟，历史数据保留。`,
      `${label}农场`,
      { type: 'warning', confirmButtonText: label, cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await farmsApi.updateFarmStatus(farm.value.id, next)
    ElMessage.success(`农场已${label}`)
    await refreshDetail()
  } catch (error) {
    ElMessage.error(error.message || '操作失败，请稍后重试')
  }
}

onMounted(() => {
  loadAll()
})

watch(
  () => route.params.id,
  (next, previous) => {
    if (next && next !== previous) {
      farm.value = null
      regions.value = []
      batches.value = []
      loadAll()
    }
  },
)
</script>

<style scoped>
.page-stack {
  display: grid;
  gap: 16px;
}

.full-alert,
.hero-alert {
  margin-bottom: 12px;
}

.hero-card,
.regions-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.hero-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 14px;
}

.hero-eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #8fa097;
  font-size: 12px;
}

.hero-main h2 {
  margin: 8px 0;
  color: #1d3c2d;
  font-size: 22px;
}

.hero-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 20px;
}

.info-grid > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.info-grid span {
  color: #8b9b92;
  font-size: 12px;
}

.info-grid strong {
  color: #2a4938;
  font-size: 14px;
  word-break: break-word;
}

.farm-description {
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px dashed #e9efeb;
  color: #667c6e;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-wrap;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.section-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.section-head small {
  display: block;
  margin-top: 4px;
  max-width: 680px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.region-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(330px, 1fr));
  gap: 16px;
}

.region-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid #e6eee8;
  border-radius: 12px;
  background: #fbfdfb;
}

.region-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.region-top h3 {
  margin: 0 0 5px;
  color: #213f30;
  font-size: 16px;
}

.region-top p {
  margin: 0;
  color: #81948a;
  font-size: 12px;
}

.generic-alert {
  padding: 6px 10px;
}

.region-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}

.region-meta > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.region-meta span {
  color: #8a9c91;
  font-size: 12px;
}

.region-meta strong {
  color: #2b5a3e;
  font-size: 13px;
}

.region-notes {
  margin: 0;
  padding: 9px 11px;
  border-radius: 8px;
  background: #f3f8f4;
  color: #617769;
  font-size: 12px;
  line-height: 1.7;
}

.condition-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #e7efe9;
  border-radius: 8px;
  background: #ffffff;
  color: #48634f;
  font-size: 12px;
  cursor: pointer;
}

.condition-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  min-height: 40px;
  padding: 10px;
  border-radius: 8px;
  background: #f5f9f6;
}

.condition-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.condition-item span {
  color: #8a9c91;
  font-size: 11px;
}

.condition-item strong {
  color: #2f5f42;
  font-size: 12px;
  font-weight: 600;
  word-break: break-word;
}

.region-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  padding-top: 10px;
  border-top: 1px dashed #e9efeb;
}

.region-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.muted {
  color: #9aa9a0;
}

@media (max-width: 860px) {
  .info-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .region-grid {
    grid-template-columns: 1fr;
  }
}

.farm-anchor,
.regions-card,
.hero-card {
  scroll-margin-top: 142px;
  min-width: 0;
}
.farm-jump {
  display: flex;
  box-shadow: 0 4px 16px #18324908;
  position: sticky;
  top: 68px;
  background: white;
  z-index: 12;
  border-radius: 12px;
  border: 1px solid var(--line);
  padding: 6px;
  gap: 4px;
}
.farm-jump button {
  background: none;
  color: #455769;
  border: 0;
  cursor: pointer;
  padding: 11px 16px;
  font-size: 14px;
  border-radius: 7px;
}
.farm-jump button:hover,
.farm-jump button:focus {
  background: #e6f6f1;
  color: #006c54;
}
.hero-head {
  background:
    linear-gradient(90deg, #fff 22%, #ffffffa8 45%, transparent 85%),
    url('@/rice.svg') center 52% / cover;
  margin: -21px -21px 18px;
  padding: 24px;
}
.hero-main h2 {
  font-size: 26px;
}
.info-grid > div {
  overflow-wrap: anywhere;
}
@media (max-width: 860px) {
  .farm-jump {
    top: 58px;
  }
  .farm-jump button {
    flex: 1;
    padding: 10px 0;
    font-size: 12px;
  }
}
</style>

<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="page-head">
        <div>
          <strong>种植模拟与环境配置</strong>
          <small>
            按农场与配置版本维护区域种植方式、逐区域 12 项阈值与模拟侦测器；外部环境取农场气候场景。用户提交后需管理员审批通过，待审批/已驳回版本不可修改且不可开始模拟。
          </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="refreshAll">刷新</el-button>
          <el-button
            v-if="canCreateVersion"
            size="small"
            type="primary"
            plain
            :loading="creatingVersion"
            @click="createVersion"
          >
            新建配置版本
          </el-button>
          <el-button
            v-if="version?.status === 'draft' && canEditPermission"
            size="small"
            type="primary"
            :loading="submittingVersion"
            @click="submitVersion"
          >
            {{ isAdmin ? '提交生效' : '提交审批' }}
          </el-button>
        </div>
      </div>

      <div class="selector-row">
        <div class="selector-item">
          <span>农场</span>
          <el-select
            v-model="farmId"
            filterable
            placeholder="请选择农场"
            style="width: 240px"
            @change="handleFarmChange"
          >
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="`${farm.name}（${approvalStatusLabel(farm.approvalStatus)}）`"
              :value="farm.id"
            />
          </el-select>
        </div>
        <div class="selector-item">
          <span>配置版本</span>
          <el-select
            v-model="versionId"
            filterable
            :disabled="!farmId || versions.length === 0"
            placeholder="暂无配置版本"
            style="width: 240px"
            @change="handleVersionSelect"
          >
            <el-option
              v-for="item in sortedVersions"
              :key="item.id"
              :label="`v${item.versionNo ?? item.id} · ${configStatusLabel(item.status)}${String(item.id) === String(farm?.activeConfigVersionId) ? ' · 当前生效' : ''}`"
              :value="item.id"
            />
          </el-select>
        </div>
        <template v-if="version">
          <el-tag :type="configStatusTag(version.status)" size="small">
            {{ configStatusLabel(version.status) }}
          </el-tag>
          <el-tag
            v-if="String(version.id) === String(farm?.activeConfigVersionId)"
            type="success"
            size="small"
            effect="plain"
          >
            当前生效版本
          </el-tag>
        </template>
        <el-button v-if="farmId" link type="primary" @click="goFarmDetail">查看农场详情</el-button>
      </div>

      <el-alert
        v-if="lockInfo"
        :type="lockInfo.type"
        :closable="false"
        show-icon
        :title="lockInfo.title"
        class="lock-alert"
      />
    </el-card>

    <template v-if="farmId">
      <el-card v-if="!version && !loading" shadow="never" class="page-card">
        <el-empty description="该农场暂无配置版本，可新建配置版本后在农场详情中新增区域" :image-size="86">
          <el-button
            v-if="canCreateVersion"
            type="primary"
            :loading="creatingVersion"
            @click="createVersion"
          >
            新建配置版本
          </el-button>
        </el-empty>
      </el-card>

      <el-tabs v-else-if="version" v-model="activeTab" class="config-tabs">
        <el-tab-pane label="阈值与侦测器" name="config">
          <div class="config-columns">
            <el-card shadow="never" class="inner-card">
              <template #header>
                <div class="section-head">
                  <div>
                    <strong>种植方式与区域</strong>
                    <small>每个区域固定 12 行阈值；数值型填写上下限，水分/土壤/养分填写文字说明。</small>
                  </div>
                  <div class="section-actions">
                    <el-select
                      v-model="currentRegionId"
                      placeholder="选择区域"
                      style="width: 230px"
                      @change="handleRegionChange"
                    >
                      <el-option
                        v-for="region in regions"
                        :key="region.id"
                        :label="`${region.displayName || region.name}（${formatNumber(region.area)}亩）`"
                        :value="region.id"
                      />
                    </el-select>
                    <el-tooltip :disabled="!addRegionDisabledReason" :content="addRegionDisabledReason" placement="top">
                      <span>
                        <el-button
                          v-if="canEditPermission"
                          size="small"
                          :disabled="Boolean(addRegionDisabledReason)"
                          @click="openRegionDialog"
                        >
                          <el-icon><Plus /></el-icon>
                          新增区域
                        </el-button>
                      </span>
                    </el-tooltip>
                  </div>
                </div>
              </template>

              <el-empty
                v-if="regions.length === 0"
                description="该配置版本暂无区域，请先新增区域"
                :image-size="80"
              />

              <template v-else-if="currentRegion">
                <div class="region-strip">
                  <div>
                    <span>区域</span>
                    <strong>{{ currentRegion.displayName || currentRegion.name }}</strong>
                  </div>
                  <div>
                    <span>面积</span>
                    <strong>{{ formatNumber(currentRegion.area) }} 亩</strong>
                  </div>
                  <div>
                    <span>种植模式</span>
                    <strong>{{ plantingMethodLabel(currentRegion.plantingMethod) }}</strong>
                  </div>
                  <div>
                    <span>承载设施</span>
                    <strong>{{ carrierLabel(currentRegion.carrierFacility) }}</strong>
                  </div>
                  <div>
                    <span>作物</span>
                    <strong>{{ currentRegion.cropName || currentRegion.crop?.name || '-' }}</strong>
                  </div>
                </div>

                <el-alert
                  type="info"
                  :closable="false"
                  show-icon
                  :title="methodHint"
                  class="method-alert"
                />

                <el-table :data="metricRows" size="small" border class="metric-table">
                  <el-table-column label="适种条件" width="92">
                    <template #default="{ row }">{{ row.label }}</template>
                  </el-table-column>
                  <el-table-column label="下限 / 上限 或 文字说明" min-width="285">
                    <template #default="{ row }">
                      <div v-if="row.numeric" class="bound-row">
                        <el-input-number
                          v-model="row.lowerValue"
                          :precision="2"
                          :step="1"
                          :value-on-clear="null"
                          :disabled="!editable"
                          controls-position="right"
                          size="small"
                          placeholder="下限"
                          style="width: 118px"
                        />
                        <span class="range-sep">~</span>
                        <el-input-number
                          v-model="row.upperValue"
                          :precision="2"
                          :step="1"
                          :value-on-clear="null"
                          :disabled="!editable"
                          controls-position="right"
                          size="small"
                          placeholder="上限"
                          style="width: 118px"
                        />
                      </div>
                      <el-input
                        v-else
                        v-model="row.rawValue"
                        size="small"
                        maxlength="255"
                        :disabled="!editable"
                        placeholder="文字说明"
                      />
                    </template>
                  </el-table-column>
                  <el-table-column label="单位" width="72">
                    <template #default="{ row }">{{ row.unit || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="来源" width="86">
                    <template #default="{ row }">
                      <el-tag :type="row.source === 'crop' ? 'success' : row.source === 'legacy' ? 'info' : 'warning'" size="small" effect="plain">
                        {{ metricSourceLabel(row.source) }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="阈值预警" width="78">
                    <template #default="{ row }">
                      <el-switch
                        v-model="row.alertEnabled"
                        size="small"
                        :disabled="!editable || !row.numeric"
                      />
                    </template>
                  </el-table-column>
                </el-table>

                <div class="metric-actions">
                  <el-tooltip :disabled="editable" :content="lockInfo?.title || '当前版本不可编辑'" placement="top">
                    <span>
                      <el-button type="primary" size="small" :disabled="!editable" :loading="savingMetrics" @click="saveMetrics">
                        保存阈值
                      </el-button>
                    </span>
                  </el-tooltip>
                  <el-tooltip :disabled="editable" :content="lockInfo?.title || '当前版本不可编辑'" placement="top">
                    <span>
                      <el-button size="small" :disabled="!editable" :loading="resettingMetrics" @click="resetMetrics">
                        重置为作物默认
                      </el-button>
                    </span>
                  </el-tooltip>
                  <el-button v-if="editable" size="small" :disabled="!metricsDirty" @click="rebuildMetricRows">
                    撤销未保存修改
                  </el-button>
                  <span class="action-hint">
                    手工修改后来源记为 manual；预警开关仅对数值型阈值生效。
                  </span>
                </div>

                <div class="divider-title">
                  <div>
                    <strong>模拟侦测器</strong>
                    <small>模拟侦测器是配置快照中的逻辑对象，不代表真实设备，也不阻断模拟引擎。</small>
                  </div>
                  <el-button
                    v-if="editable"
                    size="small"
                    type="primary"
                    plain
                    @click="openDetectorDialog()"
                  >
                    <el-icon><Plus /></el-icon>
                    新增模拟侦测器
                  </el-button>
                </div>
                <el-table
                  :data="currentRegion.detectors || []"
                  size="small"
                  border
                  empty-text="暂无模拟侦测器"
                >
                  <el-table-column label="编码" min-width="110">
                    <template #default="{ row }">{{ row.detectorCode || row.code || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="名称" min-width="130">
                    <template #default="{ row }">{{ row.name || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="监测指标" width="96">
                    <template #default="{ row }">{{ envMetricLabel(row.metricKey || row.metric) }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="78">
                    <template #default="{ row }">
                      <el-tag :type="row.status === 'disabled' ? 'info' : 'success'" size="small">
                        {{ row.status === 'disabled' ? '停用' : '启用' }}
                      </el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="备注" min-width="120" show-overflow-tooltip>
                    <template #default="{ row }">{{ row.remark || '-' }}</template>
                  </el-table-column>
                  <el-table-column v-if="editable" label="操作" width="112">
                    <template #default="{ row }">
                      <el-button link type="primary" @click="openDetectorDialog(row)">编辑</el-button>
                      <el-button link type="danger" @click="deleteDetector(row)">删除</el-button>
                    </template>
                  </el-table-column>
                </el-table>
              </template>
            </el-card>

            <el-card shadow="never" class="inner-card">
              <template #header>
                <div class="section-head">
                  <div>
                    <strong>外部环境（地理气候）</strong>
                    <small>取农场关联气候场景；四季指标与六类灾害概率由时间推进读取。</small>
                  </div>
                </div>
              </template>
              <ExternalEnvironmentPanel :climate="climateDetail" :loading="climateLoading" />
            </el-card>
          </div>
        </el-tab-pane>

        <el-tab-pane label="外部环境" name="environment">
          <el-card shadow="never" class="inner-card">
            <ExternalEnvironmentPanel :climate="climateDetail" :loading="climateLoading" />
          </el-card>
        </el-tab-pane>

        <el-tab-pane label="环境监测数据（只读）" name="observations">
          <EnvironmentObservationsPage v-if="activeTab === 'observations'" />
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-card v-else shadow="never" class="page-card">
      <el-empty description="请选择农场查看或配置种植模拟环境" :image-size="90" />
    </el-card>

    <RegionDialog
      v-if="farm"
      v-model="regionDialogVisible"
      :farm-id="farm.id"
      :remaining-area="Number(availableArea.remainingArea || 0)"
      :total-area="Number(availableArea.totalArea ?? farm.totalArea ?? 0)"
      @saved="handleRegionSaved"
    />

    <el-dialog
      v-model="detectorVisible"
      :title="detectorForm.id ? '编辑模拟侦测器' : '新增模拟侦测器'"
      width="560px"
      destroy-on-close
    >
      <el-form ref="detectorFormRef" :model="detectorForm" :rules="detectorRules" label-position="top">
        <div class="form-grid">
          <el-form-item label="侦测器编码" prop="detectorCode">
            <el-input v-model="detectorForm.detectorCode" maxlength="50" placeholder="如 DET-TEMP-01" />
          </el-form-item>
          <el-form-item label="侦测器名称" prop="name">
            <el-input v-model="detectorForm.name" maxlength="100" placeholder="请输入名称" />
          </el-form-item>
          <el-form-item label="监测指标" prop="metricKey">
            <el-select v-model="detectorForm.metricKey" style="width: 100%">
              <el-option
                v-for="metric in numericMetrics"
                :key="metric.key"
                :label="`${metric.label}${metric.unit ? '（' + metric.unit + '）' : ''}`"
                :value="metric.key"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="状态" prop="status">
            <el-select v-model="detectorForm.status" style="width: 100%">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="备注" prop="remark">
          <el-input v-model="detectorForm.remark" type="textarea" :rows="2" maxlength="255" show-word-limit />
        </el-form-item>
        <p class="form-tip">模拟侦测器仅用于配置与报告元数据，比真实设备状态更弱：当前版本不以其状态阻断引擎。</p>
      </el-form>
      <template #footer>
        <el-button @click="detectorVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingDetector" @click="saveDetector">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import * as climateLocationsApi from '@/api/climateLocations'
import * as farmConfigVersionsApi from '@/api/farmConfigVersions'
import * as farmsApi from '@/api/farms'
import EnvironmentObservationsPage from '@/views/shared/EnvironmentObservationsPage.vue'
import ExternalEnvironmentPanel from '@/components/farm/ExternalEnvironmentPanel.vue'
import RegionDialog from '@/components/farm/RegionDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf, pick } from '@/utils/list'
import { loadFarmOptions } from '@/utils/options'
import {
  CARRIER_FACILITY_OPTIONS,
  CONDITION_KEYS,
  approvalStatusLabel,
  configStatusLabel,
  configStatusTag,
  envMetricLabel,
  labelOf,
  plantingMethodLabel,
} from '@/utils/v2'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() =>
  isAdmin.value ? 'admin:sim-config' : 'user:sim-config',
)

const loading = ref(false)
const farmOptions = ref([])
const farmId = ref(null)
const versions = ref([])
const versionId = ref(null)
const version = ref(null)
const regions = ref([])
const currentRegionId = ref(null)
const activeTab = ref('config')
const climateDetail = ref(null)
const climateLoading = ref(false)
const availableArea = reactive({ totalArea: null, remainingArea: 0 })

const metricRows = ref([])
const metricSnapshot = ref('')
const savingMetrics = ref(false)
const resettingMetrics = ref(false)
const creatingVersion = ref(false)
const submittingVersion = ref(false)

const regionDialogVisible = ref(false)

const detectorVisible = ref(false)
const detectorFormRef = ref()
const savingDetector = ref(false)
const detectorForm = reactive({
  id: null,
  detectorCode: '',
  name: '',
  metricKey: 'temperature',
  status: 'active',
  remark: '',
})

const numericMetrics = CONDITION_KEYS.filter((item) => item.numeric)

const detectorRules = {
  detectorCode: [
    { required: true, whitespace: true, message: '请输入侦测器编码', trigger: 'blur' },
    { max: 50, message: '编码不能超过 50 个字符', trigger: 'blur' },
  ],
  name: [
    { required: true, whitespace: true, message: '请输入侦测器名称', trigger: 'blur' },
    { max: 100, message: '名称不能超过 100 个字符', trigger: 'blur' },
  ],
  metricKey: [{ required: true, message: '请选择监测指标', trigger: 'change' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
}

const farm = computed(() => farmOptions.value.find((item) => String(item.id) === String(farmId.value)) || null)
const sortedVersions = computed(() =>
  [...versions.value].sort((a, b) => Number(b.versionNo || 0) - Number(a.versionNo || 0)),
)
const hasPendingVersion = computed(() => versions.value.some((item) => item.status === 'pending'))
const currentRegion = computed(
  () => regions.value.find((region) => String(region.id) === String(currentRegionId.value)) || null,
)

const canEditPermission = computed(
  () =>
    authStore.can('farm-config:submit') ||
    authStore.can('region:manage') ||
    authStore.canAny([menuPermission.value]),
)
const canCreateVersion = computed(() => {
  if (!farmId.value || !canEditPermission.value) return false
  if (versions.value.length === 0) return true
  return !versions.value.some((item) => ['draft', 'pending'].includes(item.status))
})

const editable = computed(() => {
  if (!version.value || !canEditPermission.value) return false
  const status = version.value.status
  if (status === 'draft') return true
  if (!isAdmin.value) return false
  if (hasPendingVersion.value) return false
  const latest = sortedVersions.value[0]
  return Boolean(latest && String(latest.id) === String(version.value.id) && ['approved', 'rejected'].includes(status))
})

const lockInfo = computed(() => {
  if (!version.value) return null
  const status = version.value.status
  if (status === 'pending') {
    return { type: 'warning', title: '该配置版本正在审批中，配置已锁定，不可修改且不可开始模拟。' }
  }
  if (status === 'rejected') {
    return {
      type: 'error',
      title: '该配置版本已被驳回，不可修改且不可开始模拟；请调整配置并生成新的版本后重新提交。',
    }
  }
  if (!editable.value) {
    return {
      type: 'info',
      title: isAdmin.value
        ? '历史配置版本不可修改；如需调整请基于当前生效版本创建新配置版本。'
        : '已生效配置版本及历史版本不可直接修改；如需调整区域、阈值或侦测器，请新建配置版本。',
    }
  }
  return null
})

const metricsDirty = computed(() => {
  try {
    return JSON.stringify(metricRows.value.map((row) => ({ ...row }))) !== metricSnapshot.value
  } catch {
    return false
  }
})

const addRegionDisabledReason = computed(() => {
  if (!canEditPermission.value) return '当前账号缺少配置编辑权限'
  if (farm.value?.approvalStatus !== 'approved') return '农场审批通过后才能新增区域'
  if (farm.value?.status !== 'active') return '农场已停用，不可新增区域'
  if (version.value && ['pending', 'rejected'].includes(version.value.status)) {
    return '最新配置版本待审批或已驳回，配置已锁定'
  }
  if (Number(availableArea.remainingArea || 0) <= 0) return '剩余面积为 0 亩，不可继续新增区域'
  return ''
})

const methodHint = computed(() => {
  const region = currentRegion.value
  if (!region) return ''
  const method = region.plantingMethod
  const base = `${plantingMethodLabel(method)}：`
  if (['climate_controlled', 'hydroponics', 'aeroponics', 'substrate'].includes(method)) {
    return `${base}受控环境模拟，阈值默认按作物A适种条件带入，可在A范围内调整；调整后来源记为手工。人工气候/无土不生成外部环境类与自然灾害预警。`
  }
  return `${base}外部环境模拟，不自动带入/不要求作物阈值，可手工配置可用指标；受外部环境与城市灾害影响，外部环境不虚构湿度与光照。`
})

function carrierLabel(value) {
  if (!value) return '-'
  return labelOf(CARRIER_FACILITY_OPTIONS, value)
}

function metricSourceLabel(source) {
  if (source === 'crop') return '作物A'
  if (source === 'legacy') return '历史迁移'
  return '手工'
}

function numOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function normalizeVersion(data) {
  const versionData = data?.version || data?.configVersion || data || {}
  const regionList = listOf(
    data?.regions || data?.configRegions || versionData.regions || versionData.configRegions,
  )
  const flatMetrics = listOf(data?.metrics || versionData.metrics || versionData.configMetrics)
  const flatDetectors = listOf(data?.detectors || versionData.detectors || versionData.configDetectors)
  const mappedRegions = regionList.map((region) => {
    const nestedMetrics = listOf(region.metrics || region.configMetrics)
    const nestedDetectors = listOf(region.detectors || region.configDetectors)
    return {
      ...region,
      metrics:
        nestedMetrics.length > 0
          ? nestedMetrics
          : flatMetrics.filter(
              (item) =>
                String(pick(item, ['configRegionId', 'regionId', 'farmConfigRegionId'])) ===
                String(region.id),
            ),
      detectors:
        nestedDetectors.length > 0
          ? nestedDetectors
          : flatDetectors.filter(
              (item) =>
                String(pick(item, ['configRegionId', 'regionId', 'farmConfigRegionId'])) ===
                String(region.id),
            ),
    }
  })
  return { version: versionData, regions: mappedRegions }
}

function rebuildMetricRows() {
  const region = currentRegion.value
  const sourceMetrics = region?.metrics || []
  metricRows.value = CONDITION_KEYS.map((item) => {
    const found = sourceMetrics.find(
      (metric) => (metric.conditionKey || metric.condition_key || metric.key) === item.key,
    )
    const rawValue = found?.rawValue ?? found?.raw_value ?? found?.value ?? ''
    return {
      conditionKey: item.key,
      label: item.label,
      unit: found?.unit || item.unit,
      numeric: item.numeric,
      lowerValue: numOrNull(found?.lowerValue ?? found?.lower_value ?? found?.minValue),
      upperValue: numOrNull(found?.upperValue ?? found?.upper_value ?? found?.maxValue),
      rawValue: rawValue === null || rawValue === undefined ? '' : String(rawValue),
      source: found?.source || 'manual',
      alertEnabled: item.numeric ? Boolean(found?.alertEnabled ?? found?.alert_enabled) : false,
    }
  })
  metricSnapshot.value = JSON.stringify(metricRows.value.map((row) => ({ ...row })))
}

async function loadClimate() {
  const climateId = version.value?.climateLocationId ?? farm.value?.climateLocationId
  if (!climateId) {
    climateDetail.value = null
    return
  }
  climateLoading.value = true
  try {
    const data = await climateLocationsApi.getClimateLocation(climateId)
    climateDetail.value = data?.climateLocation || data?.climate || data || null
  } catch {
    climateDetail.value = null
  } finally {
    climateLoading.value = false
  }
}

async function loadVersionDetail() {
  if (!versionId.value) return
  try {
    const data = await farmConfigVersionsApi.getFarmConfigVersion(versionId.value)
    const normalized = normalizeVersion(data)
    version.value = { ...normalized.version, id: versionId.value }
    regions.value = normalized.regions
    if (!regions.value.some((region) => String(region.id) === String(currentRegionId.value))) {
      currentRegionId.value = regions.value[0]?.id ?? null
    }
    rebuildMetricRows()
    await loadClimate()
  } catch (error) {
    ElMessage.error(error.message || '加载配置版本详情失败')
  }
}

async function loadVersions({ preferredId = null, latestFirst = false } = {}) {
  versions.value = []
  if (!farmId.value) return
  try {
    const data = await farmConfigVersionsApi.listFarmConfigVersions({
      farmId: farmId.value,
      page: 1,
      pageSize: 50,
    })
    versions.value = listOf(data)
  } catch (error) {
    ElMessage.error(error.message || '加载配置版本列表失败')
  }
  const sorted = [...versions.value].sort((a, b) => Number(b.versionNo || 0) - Number(a.versionNo || 0))
  const candidates = (latestFirst ? [preferredId] : [preferredId, route.query.versionId, versionId.value])
    .filter((id) => id !== null && id !== undefined && id !== '')
    .map((id) => Number(id))
  let targetId = null
  for (const candidate of candidates) {
    if (sorted.some((item) => Number(item.id) === candidate)) {
      targetId = candidate
      break
    }
  }
  if (!targetId) targetId = sorted[0]?.id ?? null
  versionId.value = targetId
  if (!targetId) {
    version.value = null
    regions.value = []
    currentRegionId.value = null
    metricRows.value = []
    climateDetail.value = null
    return
  }
  await loadVersionDetail()
}

async function loadAvailableArea() {
  if (!farmId.value) return
  try {
    const data = await farmsApi.getFarmAvailableArea(farmId.value)
    const info = data?.availableArea || data || {}
    availableArea.totalArea = info.totalArea ?? farm.value?.totalArea ?? null
    availableArea.remainingArea = info.remainingArea ?? 0
  } catch {
    availableArea.totalArea = farm.value?.totalArea ?? null
    availableArea.remainingArea = 0
  }
}

async function refreshAll() {
  loading.value = true
  try {
    const [farms] = await Promise.all([
      loadFarmOptions().catch(() => null),
      loadVersions(),
      loadAvailableArea(),
    ])
    // 刷新农场列表以同步当前生效配置版本、审批状态与最新版本状态。
    if (Array.isArray(farms)) farmOptions.value = farms
  } finally {
    loading.value = false
  }
}

async function handleFarmChange() {
  versionId.value = null
  currentRegionId.value = null
  version.value = null
  regions.value = []
  await refreshAll()
}

async function handleVersionSelect(value) {
  versionId.value = value
  await loadVersionDetail()
}

async function handleRegionChange() {
  rebuildMetricRows()
}

async function createVersion() {
  if (!farmId.value) return
  creatingVersion.value = true
  try {
    const data = await farmConfigVersionsApi.createFarmConfigVersion({
      farmId: farmId.value,
      climateLocationId: version.value?.climateLocationId ?? farm.value?.climateLocationId ?? null,
    })
    const newId = data?.id || data?.version?.id
    ElMessage.success('配置版本已创建，可继续配置阈值与侦测器')
    await loadVersions({ preferredId: newId })
    await loadAvailableArea()
  } catch (error) {
    ElMessage.error(error.message || '创建配置版本失败')
  } finally {
    creatingVersion.value = false
  }
}

async function submitVersion() {
  if (!version.value?.id) return
  try {
    await ElMessageBox.confirm(
      `确定提交配置版本 v${version.value.versionNo ?? ''} 审批吗？提交后配置锁定，通过前不可修改或开始模拟。`,
      '提交配置版本',
      { type: 'warning', confirmButtonText: '提交审批', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  submittingVersion.value = true
  try {
    const data = await farmConfigVersionsApi.submitFarmConfigVersion(version.value.id)
    const status = data?.status || data?.version?.status
    ElMessage.success(
      status === 'approved' ? '配置版本已直接通过并生效' : '配置版本已提交审批',
    )
    await loadVersions({ preferredId: version.value.id })
    await loadAvailableArea()
  } catch (error) {
    ElMessage.error(error.message || '提交失败，请稍后重试')
  } finally {
    submittingVersion.value = false
  }
}

function buildMetricsPayload() {
  const original = JSON.parse(metricSnapshot.value || '[]')
  return metricRows.value.map((row) => {
    const old = original.find((item) => item.conditionKey === row.conditionKey)
    const changed =
      !old ||
      old.lowerValue !== row.lowerValue ||
      old.upperValue !== row.upperValue ||
      old.rawValue !== row.rawValue ||
      old.alertEnabled !== row.alertEnabled
    const isNumeric = row.numeric
    if (isNumeric && row.lowerValue !== null && row.upperValue !== null && row.lowerValue > row.upperValue) {
      throw new Error(`${row.label}的下限不能大于上限`)
    }
    return {
      conditionKey: row.conditionKey,
      lowerValue: isNumeric ? row.lowerValue : null,
      upperValue: isNumeric ? row.upperValue : null,
      rawValue: isNumeric ? null : String(row.rawValue || ''),
      unit: row.unit || '',
      // 后端只接受 crop/manual；历史迁移行或手工修改后统一按 manual 保存。
      source:
        row.source === 'crop' && !changed
          ? 'crop'
          : 'manual',
      alertEnabled: isNumeric ? Boolean(row.alertEnabled) : false,
    }
  })
}

async function saveMetrics() {
  if (!currentRegion.value || !version.value?.id) return
  let metrics
  try {
    metrics = buildMetricsPayload()
  } catch (error) {
    ElMessage.warning(error.message)
    return
  }
  savingMetrics.value = true
  try {
    const data = await farmConfigVersionsApi.saveFarmConfigMetrics(version.value.id, {
      configRegionId: currentRegion.value.id,
      metrics,
    })
    ElMessage.success(
      data?.versionCreated || (data?.id && String(data.id) !== String(version.value.id))
        ? '阈值已保存，系统已生成新的配置版本'
        : '阈值已保存',
    )
    await reloadAfterVersionMutation(data?.id ?? data?.version?.id)
  } catch (error) {
    ElMessage.error(error.message || '保存阈值失败')
  } finally {
    savingMetrics.value = false
  }
}

async function resetMetrics() {
  if (!currentRegion.value || !version.value?.id) return
  try {
    await ElMessageBox.confirm(
      '确定将该区域阈值重置为作物档案默认值吗？手工调整的阈值将被覆盖。',
      '重置阈值',
      { type: 'warning', confirmButtonText: '重置', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  resettingMetrics.value = true
  try {
    const data = await farmConfigVersionsApi.resetFarmConfigMetrics(version.value.id, {
      configRegionId: currentRegion.value.id,
    })
    ElMessage.success('阈值已重置为作物默认')
    await reloadAfterVersionMutation(data?.id ?? data?.version?.id)
  } catch (error) {
    ElMessage.error(error.message || '重置阈值失败')
  } finally {
    resettingMetrics.value = false
  }
}

function openRegionDialog() {
  if (addRegionDisabledReason.value) {
    ElMessage.warning(addRegionDisabledReason.value)
    return
  }
  regionDialogVisible.value = true
}

async function handleRegionSaved() {
  // 新增/编辑区域会生成新的草稿配置版本，保存后自动切到最新版本。
  loading.value = true
  try {
    versionId.value = null
    await loadVersions({ latestFirst: true })
    await loadAvailableArea()
  } finally {
    loading.value = false
  }
}

function openDetectorDialog(row) {
  Object.assign(detectorForm, {
    id: row?.id ?? null,
    detectorCode: row?.detectorCode || row?.code || '',
    name: row?.name || '',
    metricKey: row?.metricKey || row?.metric || 'temperature',
    status: row?.status || 'active',
    remark: row?.remark || '',
  })
  detectorVisible.value = true
  nextTick(() => detectorFormRef.value?.clearValidate())
}

async function saveDetector() {
  const valid = await detectorFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid || !version.value?.id || !currentRegion.value) return
  savingDetector.value = true
  try {
    const basePayload = {
      detectorCode: detectorForm.detectorCode.trim(),
      name: detectorForm.name.trim(),
      metricKey: detectorForm.metricKey,
      status: detectorForm.status,
      remark: detectorForm.remark.trim(),
    }
    let data
    if (detectorForm.id) {
      data = await farmConfigVersionsApi.updateFarmConfigDetector(
        version.value.id,
        detectorForm.id,
        basePayload,
      )
      ElMessage.success('模拟侦测器已更新')
    } else {
      data = await farmConfigVersionsApi.addFarmConfigDetector(version.value.id, {
        configRegionId: currentRegion.value.id,
        ...basePayload,
      })
      ElMessage.success('模拟侦测器已新增')
    }
    detectorVisible.value = false
    await reloadAfterVersionMutation(data?.configVersionId)
  } catch (error) {
    ElMessage.error(error.message || '保存模拟侦测器失败')
  } finally {
    savingDetector.value = false
  }
}

async function deleteDetector(row) {
  if (!version.value?.id) return
  try {
    await ElMessageBox.confirm(
      `确定删除模拟侦测器“${row.name || row.detectorCode}”吗？`,
      '删除模拟侦测器',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    const data = await farmConfigVersionsApi.deleteFarmConfigDetector(version.value.id, row.id)
    ElMessage.success('模拟侦测器已删除')
    await reloadAfterVersionMutation(data?.configVersionId)
  } catch (error) {
    ElMessage.error(error.message || '删除模拟侦测器失败')
  }
}

function goFarmDetail() {
  router.push(`/${portal.value}/farms/${farmId.value}`)
}

async function reloadAfterVersionMutation(returnedVersionId) {
  if (returnedVersionId && String(returnedVersionId) !== String(versionId.value)) {
    versionId.value = Number(returnedVersionId)
  }
  await refreshAll()
}

onMounted(async () => {
  loading.value = true
  try {
    farmOptions.value = await loadFarmOptions().catch(() => [])
    const queryFarmId = route.query.farmId ? Number(route.query.farmId) : null
    if (queryFarmId && farmOptions.value.some((item) => Number(item.id) === queryFarmId)) {
      farmId.value = queryFarmId
    } else if (farmOptions.value.length > 0) {
      farmId.value = farmOptions.value[0].id
    }
    await refreshAll()
  } finally {
    loading.value = false
  }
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

.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
}

.page-head strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.page-head small {
  display: block;
  margin-top: 4px;
  max-width: 760px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.selector-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
  margin-top: 16px;
}

.selector-item {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #5c7164;
  font-size: 13px;
}

.lock-alert {
  margin-top: 14px;
}

.config-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}

.inner-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.section-head strong {
  display: block;
  color: #204434;
  font-size: 14px;
}

.section-head small {
  display: block;
  margin-top: 3px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.section-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.region-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 12px;
}

.region-strip > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 11px;
  border-radius: 9px;
  background: #f6faf7;
}

.region-strip span {
  color: #8a9c91;
  font-size: 12px;
}

.region-strip strong {
  color: #2b5a3e;
  font-size: 13px;
}

.method-alert {
  margin-bottom: 12px;
}

.metric-table :deep(.cell) {
  padding-top: 4px;
  padding-bottom: 4px;
}

.bound-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.range-sep {
  color: #9aa9a0;
}

.metric-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 12px 0 6px;
}

.action-hint {
  color: #93a299;
  font-size: 12px;
}

.divider-title {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin: 20px 0 10px;
  padding-top: 14px;
  border-top: 1px dashed #e7eee9;
}

.divider-title strong {
  display: block;
  color: #204434;
  font-size: 14px;
}

.divider-title small {
  display: block;
  margin-top: 3px;
  color: #91a197;
  font-size: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 1150px) {
  .config-columns {
    grid-template-columns: 1fr;
  }

  .region-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .form-grid {
    grid-template-columns: 1fr;
  }

  .region-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

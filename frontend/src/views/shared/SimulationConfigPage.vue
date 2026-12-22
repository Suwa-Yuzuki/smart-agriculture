<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card config-intro">
      <div class="page-head">
        <div>
          <strong>种植模拟与环境配置</strong>
          <small> 每个农场共用一份配置，修改后立即生效。请在农场详情中提交模拟审批。 </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="refreshAll">刷新</el-button>
          <el-button v-if="farmId" link type="primary" @click="goFarmDetail"
            >查看农场详情</el-button
          >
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
      </div>
    </el-card>

    <template v-if="farmId">
      <el-card
        v-if="loading && !configVersion"
        v-loading="true"
        shadow="never"
        class="page-card loading-card"
      />

      <el-alert
        v-if="loadError"
        type="error"
        :closable="false"
        show-icon
        title="加载农场配置失败"
        :description="loadError"
        class="load-alert"
      />

      <el-card v-else-if="!configVersion && !loading" shadow="never" class="page-card">
        <el-empty description="该农场暂无配置" :image-size="86">
          <p class="empty-hint">每农场仅一份配置，创建后可维护区域、阈值与模拟侦测器。</p>
          <el-tooltip
            :disabled="!createConfigDisabledReason"
            :content="createConfigDisabledReason"
            placement="top"
          >
            <span>
              <el-button
                type="primary"
                :loading="creatingConfig"
                :disabled="Boolean(createConfigDisabledReason)"
                @click="createConfig"
              >
                创建配置
              </el-button>
            </span>
          </el-tooltip>
        </el-empty>
      </el-card>

      <el-tabs v-else-if="configVersion" v-model="activeTab" class="config-tabs">
        <el-tab-pane label="阈值与侦测器" name="config">
          <div class="config-columns">
            <el-card shadow="never" class="inner-card">
              <template #header>
                <div class="section-head">
                  <div>
                    <strong>种植方式与区域</strong>
                    <small
                      >每个区域固定 12 行阈值；数值型填写上下限，水分/土壤/养分填写文字说明。</small
                    >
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
                    <el-tooltip
                      :disabled="!addRegionDisabledReason"
                      :content="addRegionDisabledReason"
                      placement="top"
                    >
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
                description="该配置暂无区域，请先新增区域"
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
                      <el-tag
                        :type="
                          row.source === 'crop'
                            ? 'success'
                            : row.source === 'legacy'
                              ? 'info'
                              : 'warning'
                        "
                        size="small"
                        effect="plain"
                      >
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
                  <el-tooltip
                    :disabled="!editDisabledReason"
                    :content="editDisabledReason || '当前不可编辑'"
                    placement="top"
                  >
                    <span>
                      <el-button
                        type="primary"
                        size="small"
                        :disabled="!editable"
                        :loading="savingMetrics"
                        @click="saveMetrics"
                      >
                        保存阈值
                      </el-button>
                    </span>
                  </el-tooltip>
                  <el-tooltip
                    :disabled="!editDisabledReason"
                    :content="editDisabledReason || '当前不可编辑'"
                    placement="top"
                  >
                    <span>
                      <el-button
                        size="small"
                        :disabled="!editable"
                        :loading="resettingMetrics"
                        @click="resetMetrics"
                      >
                        重置为作物默认
                      </el-button>
                    </span>
                  </el-tooltip>
                  <el-button
                    v-if="editable"
                    size="small"
                    :disabled="!metricsDirty"
                    @click="rebuildMetricRows"
                  >
                    撤销未保存修改
                  </el-button>
                  <span class="action-hint">
                    手工修改后来源记为 manual；预警开关仅对数值型阈值生效。
                  </span>
                </div>

                <div class="divider-title">
                  <div>
                    <strong>区域模拟侦测器</strong>
                    <small>{{ regionDetectorHint }}</small>
                  </div>
                  <el-button
                    v-if="canAddRegionDetector"
                    size="small"
                    type="primary"
                    plain
                    @click="openDetectorDialog()"
                  >
                    <el-icon><Plus /></el-icon>
                    新增模拟侦测器
                  </el-button>
                </div>
                <el-alert
                  v-if="isOpenFieldRegion"
                  type="info"
                  :closable="false"
                  show-icon
                  title="露天种植无需区域模拟侦测器，直接使用外部气候侦测器"
                  class="method-alert"
                />
                <el-table
                  :data="currentRegion.detectors || []"
                  size="small"
                  border
                  :empty-text="regionDetectorEmptyText"
                >
                  <el-table-column label="编码" min-width="110">
                    <template #default="{ row }">{{
                      row.detectorCode || row.code || '-'
                    }}</template>
                  </el-table-column>
                  <el-table-column label="名称" min-width="130">
                    <template #default="{ row }">{{ row.name || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="监测指标" width="110">
                    <template #default="{ row }">{{ row.metricLabel || '全部监测指标' }}</template>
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
                      <el-button link type="primary" @click="openDetectorDialog(row)"
                        >编辑</el-button
                      >
                      <el-button link type="danger" @click="deleteDetector(row)">删除</el-button>
                    </template>
                  </el-table-column>
                </el-table>
              </template>
            </el-card>

            <div class="config-side">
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

              <el-card shadow="never" class="inner-card">
                <template #header>
                  <div class="section-head">
                    <div>
                      <strong>外部气候侦测器</strong>
                      <small>
                        同一农场仅一个，用于监测所选城市的四季气候；露天种植直接使用本侦测器。
                      </small>
                    </div>
                    <div v-if="externalDetectors.length > 0" class="section-actions">
                      <span class="action-hint">已配置（最多 1 个）</span>
                    </div>
                  </div>
                </template>

                <template v-if="externalDetectors.length > 0">
                  <div
                    v-for="detector in externalDetectors"
                    :key="detector.id || detector.detectorCode"
                    class="external-detector"
                  >
                    <div class="external-detector-grid">
                      <div>
                        <span>编码</span>
                        <strong>{{ detector.detectorCode || detector.code || '-' }}</strong>
                      </div>
                      <div>
                        <span>名称</span>
                        <strong>{{ detector.name || '-' }}</strong>
                      </div>
                      <div>
                        <span>状态</span>
                        <strong>
                          <el-tag
                            :type="detector.status === 'disabled' ? 'info' : 'success'"
                            size="small"
                          >
                            {{ detector.status === 'disabled' ? '停用' : '启用' }}
                          </el-tag>
                        </strong>
                      </div>
                      <div>
                        <span>监测指标</span>
                        <strong>{{ detector.metricLabel || '全部监测指标' }}</strong>
                      </div>
                    </div>
                    <p class="detector-remark">备注：{{ detector.remark || '-' }}</p>
                    <div v-if="editable" class="detector-actions">
                      <el-button
                        link
                        type="primary"
                        @click="openDetectorDialog(detector, 'external')"
                      >
                        编辑
                      </el-button>
                      <el-button link type="danger" @click="deleteDetector(detector)"
                        >删除</el-button
                      >
                    </div>
                  </div>
                </template>
                <el-empty v-else description="尚未配置外部气候侦测器" :image-size="64">
                  <p class="empty-hint">{{ externalDetectorHint }}</p>
                  <el-button
                    v-if="editable"
                    size="small"
                    type="primary"
                    @click="openDetectorDialog(null, 'external')"
                  >
                    新增外部气候侦测器
                  </el-button>
                </el-empty>
              </el-card>
            </div>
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
      :title="detectorDialogTitle"
      width="560px"
      destroy-on-close
    >
      <el-form
        ref="detectorFormRef"
        :model="detectorForm"
        :rules="detectorRules"
        label-position="top"
      >
        <div class="form-grid">
          <el-form-item label="侦测器编码" prop="detectorCode">
            <el-input
              v-model="detectorForm.detectorCode"
              maxlength="50"
              placeholder="选填，留空由系统自动生成"
            />
          </el-form-item>
          <el-form-item label="侦测器名称" prop="name">
            <el-input
              v-model="detectorForm.name"
              maxlength="100"
              placeholder="选填，留空由系统自动生成"
            />
          </el-form-item>
          <el-form-item label="状态" prop="status">
            <el-select v-model="detectorForm.status" style="width: 100%">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="备注" prop="remark">
          <el-input
            v-model="detectorForm.remark"
            type="textarea"
            :rows="2"
            maxlength="255"
            show-word-limit
          />
        </el-form-item>
        <p class="form-tip">
          保存后自动包含全部监测指标；编码、名称选填，新增时留空由系统自动生成。
        </p>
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
import { getSimulationReadiness } from '@/api/simulationPlan'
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
const loadError = ref('')
const farmOptions = ref([])
const farmId = ref(null)
const configVersion = ref(null)
const regions = ref([])
const externalDetectors = ref([])
const currentRegionId = ref(null)
const activeTab = ref('config')
const climateDetail = ref(null)
const climateLoading = ref(false)
const availableArea = reactive({ totalArea: null, remainingArea: 0 })

const metricRows = ref([])
const metricSnapshot = ref('')
const savingMetrics = ref(false)
const resettingMetrics = ref(false)
const creatingConfig = ref(false)

const regionDialogVisible = ref(false)

const detectorVisible = ref(false)
const detectorFormRef = ref()
const savingDetector = ref(false)
const detectorForm = reactive({
  id: null,
  scope: 'region',
  detectorCode: '',
  name: '',
  initialCode: '',
  initialName: '',
  status: 'active',
  remark: '',
})

const detectorRules = {
  detectorCode: [{ max: 50, message: '编码不能超过 50 个字符', trigger: 'blur' }],
  name: [{ max: 100, message: '名称不能超过 100 个字符', trigger: 'blur' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
}

const farm = computed(
  () => farmOptions.value.find((item) => String(item.id) === String(farmId.value)) || null,
)
const currentRegion = computed(
  () => regions.value.find((region) => String(region.id) === String(currentRegionId.value)) || null,
)
const isOpenFieldRegion = computed(() => currentRegion.value?.plantingMethod === 'open_field')
const regionDetectors = computed(() => currentRegion.value?.detectors || [])

const canEditPermission = computed(
  () =>
    authStore.can('farm-config:submit') ||
    authStore.can('region:manage') ||
    authStore.canAny([menuPermission.value]),
)

const editable = computed(
  () =>
    Boolean(configVersion.value) &&
    canEditPermission.value &&
    farm.value?.approvalStatus === 'approved' &&
    farm.value?.status === 'active',
)

const editDisabledReason = computed(() => {
  if (!configVersion.value) return '尚未创建配置'
  if (!canEditPermission.value) return '当前账号缺少配置编辑权限'
  if (!farm.value) return '农场信息未加载'
  if (farm.value.approvalStatus !== 'approved') return '农场审批通过后才能编辑配置'
  if (farm.value.status !== 'active') return '农场已停用，不可编辑配置'
  return ''
})

const createConfigDisabledReason = computed(() => {
  if (!canEditPermission.value) return '当前账号缺少配置编辑权限'
  if (!farm.value) return '农场信息未加载'
  if (farm.value.approvalStatus !== 'approved') return '农场审批通过后才能创建配置'
  if (farm.value.status !== 'active') return '农场已停用，不可创建配置'
  return ''
})

const addRegionDisabledReason = computed(() => {
  if (!canEditPermission.value) return '当前账号缺少配置编辑权限'
  if (!configVersion.value) return '请先创建配置'
  if (!farm.value) return '农场信息未加载'
  if (farm.value.approvalStatus !== 'approved') return '农场审批通过后才能新增区域'
  if (farm.value.status !== 'active') return '农场已停用，不可新增区域'
  if (Number(availableArea.remainingArea || 0) <= 0) return '剩余面积为 0 亩，不可继续新增区域'
  return ''
})

const canAddRegionDetector = computed(
  () => editable.value && !isOpenFieldRegion.value && regionDetectors.value.length === 0,
)

const regionDetectorHint = computed(() => {
  const region = currentRegion.value
  if (!region) return ''
  if (isOpenFieldRegion.value) {
    return '露天种植直接套用外部气候侦测器，无需配置区域模拟侦测器。'
  }
  if (regionDetectors.value.length > 0) {
    return '该区域已配置模拟侦测器（每个区域最多 1 个）；保存后自动包含全部监测指标。'
  }
  return '每个非露天区域最多 1 个模拟侦测器；保存后自动包含全部监测指标。'
})

const regionDetectorEmptyText = computed(() =>
  isOpenFieldRegion.value
    ? '露天种植直接使用外部气候侦测器，无需区域模拟侦测器'
    : '暂无区域模拟侦测器',
)

const detectorDialogTitle = computed(() => {
  if (detectorForm.id) return '编辑模拟侦测器'
  return detectorForm.scope === 'external' ? '新增外部气候侦测器' : '新增区域模拟侦测器'
})

const externalDetectorHint = computed(() => {
  if (!editable.value) return editDisabledReason.value || '当前不可配置外部气候侦测器'
  return '保存后自动包含全部监测指标；同一农场仅一个外部气候侦测器。'
})

const metricsDirty = computed(() => {
  try {
    return JSON.stringify(metricRows.value.map((row) => ({ ...row }))) !== metricSnapshot.value
  } catch {
    return false
  }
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

function normalizeConfig(data) {
  const config = data?.version || data?.configVersion || data || {}
  const regionList = listOf(
    data?.regions || data?.configRegions || config.regions || config.configRegions,
  )
  const flatMetrics = listOf(data?.metrics || config.metrics || config.configMetrics)
  const flatDetectors = listOf(data?.detectors || config.detectors || config.configDetectors)
  const mappedRegions = regionList.map((region) => {
    const nestedMetrics = listOf(region.metrics || region.configMetrics)
    const nestedDetectors = listOf(region.detectors || region.configDetectors)
    const regionDetectors = (
      nestedDetectors.length > 0
        ? nestedDetectors
        : flatDetectors.filter(
            (item) =>
              String(pick(item, ['configRegionId', 'regionId', 'farmConfigRegionId'])) ===
              String(region.id),
          )
    ).filter((item) => item?.detectorScope !== 'external')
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
      detectors: regionDetectors,
    }
  })

  let external = listOf(data?.externalDetectors || config.externalDetectors).filter(Boolean)
  if (external.length === 0) {
    const single = data?.externalDetector || config.externalDetector
    if (single) external = [single]
  }
  if (external.length === 0) {
    external = flatDetectors.filter(
      (item) => item?.detectorScope === 'external' && item?.configRegionId == null,
    )
  }
  return { version: config, regions: mappedRegions, externalDetectors: external }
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
  const climateId = configVersion.value?.climateLocationId ?? farm.value?.climateLocationId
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

function clearConfig() {
  configVersion.value = null
  regions.value = []
  externalDetectors.value = []
  currentRegionId.value = null
  metricRows.value = []
  metricSnapshot.value = ''
  climateDetail.value = null
}

function extractConfigId(data) {
  if (!data) return null
  return (
    data.id ??
    data.configVersionId ??
    data.version?.id ??
    data.configVersion?.id ??
    data.farmConfigVersionId ??
    null
  )
}

async function resolveUniqueConfigId() {
  // readiness 返回农场唯一配置 ID，作为首选来源。
  try {
    const readiness = await getSimulationReadiness(farmId.value)
    if (readiness?.configVersionId) return readiness.configVersionId
  } catch {
    // readiness 不可用时回退到配置列表。
  }
  try {
    const data = await farmConfigVersionsApi.listFarmConfigVersions({
      farmId: farmId.value,
      page: 1,
      pageSize: 2,
    })
    const list = listOf(data)
    if (list.length > 0) return list[0].id
  } catch {
    // 列表接口也不可用时，再由农场上的唯一配置标识兜底。
  }
  return farm.value?.activeConfigVersionId ?? farm.value?.configVersionId ?? null
}

async function loadConfig() {
  loadError.value = ''
  if (!farmId.value) {
    clearConfig()
    return
  }
  const previousRegionId = currentRegionId.value
  try {
    const configId = await resolveUniqueConfigId()
    if (!configId) {
      clearConfig()
      return
    }
    const data = await farmConfigVersionsApi.getFarmConfigVersion(configId)
    const normalized = normalizeConfig(data)
    configVersion.value = { ...normalized.version, id: normalized.version.id ?? configId }
    regions.value = normalized.regions
    externalDetectors.value = normalized.externalDetectors
    currentRegionId.value = regions.value.some(
      (region) => String(region.id) === String(previousRegionId),
    )
      ? previousRegionId
      : regions.value[0]?.id ?? null
    rebuildMetricRows()
    await loadClimate()
  } catch (error) {
    clearConfig()
    loadError.value = error.message || '加载农场配置失败'
    ElMessage.error(loadError.value)
  }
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
      loadAvailableArea(),
      loadConfig(),
    ])
    if (Array.isArray(farms)) {
      farmOptions.value = farms
      await loadClimate()
    }
  } finally {
    loading.value = false
  }
}

async function reloadConfig() {
  await Promise.all([loadConfig(), loadAvailableArea()])
}

async function handleFarmChange() {
  clearConfig()
  activeTab.value = 'config'
  await refreshAll()
}

async function handleRegionChange() {
  rebuildMetricRows()
}

async function createConfig() {
  if (!farmId.value) return
  if (createConfigDisabledReason.value) {
    ElMessage.warning(createConfigDisabledReason.value)
    return
  }
  creatingConfig.value = true
  try {
    const data = await farmConfigVersionsApi.createFarmConfigVersion({
      farmId: farmId.value,
      climateLocationId: configVersion.value?.climateLocationId ?? farm.value?.climateLocationId ?? null,
    })
    ElMessage.success('配置已创建，可继续维护区域、阈值与模拟侦测器')
    const createdId = extractConfigId(data)
    await refreshAll()
    if (!configVersion.value && createdId) {
      try {
        const detail = await farmConfigVersionsApi.getFarmConfigVersion(createdId)
        const normalized = normalizeConfig(detail)
        configVersion.value = { ...normalized.version, id: normalized.version.id ?? createdId }
        regions.value = normalized.regions
        externalDetectors.value = normalized.externalDetectors
        currentRegionId.value = regions.value[0]?.id ?? null
        rebuildMetricRows()
        await loadClimate()
      } catch {
        // refreshAll 已呈现错误或空状态，此处不再重复提示。
      }
    }
  } catch (error) {
    ElMessage.error(error.message || '创建配置失败')
  } finally {
    creatingConfig.value = false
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
      source: row.source === 'crop' && !changed ? 'crop' : 'manual',
      alertEnabled: isNumeric ? Boolean(row.alertEnabled) : false,
    }
  })
}

async function saveMetrics() {
  if (!currentRegion.value || !configVersion.value?.id) return
  let metrics
  try {
    metrics = buildMetricsPayload()
  } catch (error) {
    ElMessage.warning(error.message)
    return
  }
  savingMetrics.value = true
  try {
    await farmConfigVersionsApi.saveFarmConfigMetrics(configVersion.value.id, {
      configRegionId: currentRegion.value.id,
      metrics,
    })
    ElMessage.success('阈值已保存')
    await reloadConfig()
  } catch (error) {
    ElMessage.error(error.message || '保存阈值失败')
  } finally {
    savingMetrics.value = false
  }
}

async function resetMetrics() {
  if (!currentRegion.value || !configVersion.value?.id) return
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
    await farmConfigVersionsApi.resetFarmConfigMetrics(configVersion.value.id, {
      configRegionId: currentRegion.value.id,
    })
    ElMessage.success('阈值已重置为作物默认')
    await reloadConfig()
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
  await reloadConfig()
}

function openDetectorDialog(row = null, scope = 'region') {
  const resolvedScope = row?.detectorScope || scope || 'region'
  Object.assign(detectorForm, {
    id: row?.id ?? null,
    scope: resolvedScope === 'external' ? 'external' : 'region',
    detectorCode: row?.detectorCode || row?.code || '',
    name: row?.name || '',
    initialCode: row?.detectorCode || row?.code || '',
    initialName: row?.name || '',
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
  if (!valid || !configVersion.value?.id) return
  const isExternal = detectorForm.scope === 'external'
  if (!isExternal && !currentRegion.value) return
  savingDetector.value = true
  try {
    const code = detectorForm.detectorCode.trim()
    const name = detectorForm.name.trim()
    const payload = {
      status: detectorForm.status,
      remark: detectorForm.remark.trim(),
    }
    if (detectorForm.id) {
      const finalCode = code || detectorForm.initialCode
      const finalName = name || detectorForm.initialName
      if (finalCode) payload.detectorCode = finalCode
      if (finalName) payload.name = finalName
      await farmConfigVersionsApi.updateFarmConfigDetector(
        configVersion.value.id,
        detectorForm.id,
        payload,
      )
      ElMessage.success(isExternal ? '外部气候侦测器已更新' : '区域模拟侦测器已更新')
    } else {
      if (code) payload.detectorCode = code
      if (name) payload.name = name
      if (isExternal) {
        payload.scope = 'external'
      } else {
        payload.configRegionId = currentRegion.value.id
      }
      await farmConfigVersionsApi.addFarmConfigDetector(configVersion.value.id, payload)
      ElMessage.success(isExternal ? '外部气候侦测器已新增' : '区域模拟侦测器已新增')
    }
    detectorVisible.value = false
    await reloadConfig()
  } catch (error) {
    ElMessage.error(error.message || '保存模拟侦测器失败')
  } finally {
    savingDetector.value = false
  }
}

async function deleteDetector(row) {
  if (!configVersion.value?.id || !row?.id) return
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
    await farmConfigVersionsApi.deleteFarmConfigDetector(configVersion.value.id, row.id)
    ElMessage.success('模拟侦测器已删除')
    await reloadConfig()
  } catch (error) {
    ElMessage.error(error.message || '删除模拟侦测器失败')
  }
}

function goFarmDetail() {
  router.push(`/${portal.value}/farms/${farmId.value}`)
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

.loading-card {
  min-height: 180px;
}

.load-alert {
  border-radius: 10px;
}

.empty-hint {
  margin: 0 0 10px;
  color: #8a9c91;
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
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
  align-items: center;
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

.config-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}

.config-side {
  display: grid;
  gap: 16px;
  align-content: start;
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

.external-detector {
  padding: 12px;
  border: 1px solid #e8f0ea;
  border-radius: 10px;
  background: #f7faf7;
}

.external-detector + .external-detector {
  margin-top: 10px;
}

.external-detector-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}

.external-detector-grid > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.external-detector-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.external-detector-grid strong {
  color: #2b5a3e;
  font-size: 13px;
  word-break: break-word;
}

.detector-remark {
  margin: 10px 0 0;
  color: #617769;
  font-size: 12px;
  line-height: 1.7;
}

.detector-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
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

  .external-detector-grid {
    grid-template-columns: 1fr;
  }
}

.config-intro :deep(.el-card__body) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
}
.config-intro .selector-row {
  margin: 0;
  order: -1;
}
.config-intro .selector-item {
  display: grid;
  font-size: 14px;
  font-weight: 600;
  color: #253e42;
}
.config-intro .page-head {
  flex: 1 1 420px;
  margin: 0;
  border-left: 1px solid var(--line);
  padding-left: 20px;
}
@media (max-width: 780px) {
  .config-intro .page-head {
    border: none;
    padding: 0;
  }
}
</style>

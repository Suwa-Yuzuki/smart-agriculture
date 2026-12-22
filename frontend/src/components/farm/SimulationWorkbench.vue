<template>
  <el-card shadow="never" class="sim-card">
    <template #header>
      <div class="card-head">
        <div>
          <strong>种植模拟 · 时间推进</strong>
          <small>
            模拟开始后由后台按模拟日自动推进，可暂停、继续、修改生长周期或重置。切换页面或刷新时模拟会自动暂停并保留进度，返回后可以继续。
          </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="refreshAll">刷新</el-button>
          <el-tooltip
            v-if="!activeRun"
            :disabled="!startDisabledReason"
            :content="startDisabledReason"
            placement="top"
          >
            <span>
              <el-button
                size="small"
                type="primary"
                :disabled="Boolean(startDisabledReason)"
                :loading="starting"
                @click="openStartDialog"
              >
                开始模拟
              </el-button>
            </span>
          </el-tooltip>
          <el-button
            v-else-if="activeRun.status === 'paused' && canControlRun"
            size="small"
            type="primary"
            :loading="resuming"
            @click="resumeRun(activeRun)"
          >
            继续模拟
          </el-button>
        </div>
      </div>
    </template>

    <el-alert
      v-if="!activeRun && !readinessLoading && startReasons.length"
      type="info"
      :closable="false"
      show-icon
      :title="readiness?.ready ? '开始条件提示' : '暂不可开始模拟'"
      class="hint-alert"
    >
      <ul class="reason-list">
        <li v-for="(reason, index) in startReasons" :key="index">{{ reason }}</li>
      </ul>
    </el-alert>

    <div v-if="currentRun" class="run-panel">
      <div class="run-head">
        <div>
          <span class="eyebrow">模拟运行 #{{ currentRun.id }}</span>
          <h3>
            <el-tag :type="runStatusTag(currentRun.status)" size="small">
              {{ runStatusLabel(currentRun.status) }}
            </el-tag>
            <span class="run-duration">生长周期 {{ currentRun.durationDays ?? '-' }} 天</span>
          </h3>
          <p>
            种子 {{ currentRun.randomSeed ?? '-' }} · 算法版本
            {{ currentRun.algorithmVersion || '-' }} · 发起端
            {{ currentRun.createdPortal === 'admin' ? '管理端' : '用户端' }}
          </p>
        </div>
        <div class="run-actions">
          <template v-if="isRunning">
            <el-button
              v-if="canControlRun"
              type="primary"
              size="small"
              :loading="pausing"
              @click="pauseRun"
            >
              暂停模拟
            </el-button>
            <el-button v-if="canControlRun" size="small" :loading="resetting" @click="resetRun">
              重置模拟
            </el-button>
            <el-button
              v-if="canFinish"
              size="small"
              type="warning"
              :loading="finishing"
              :disabled="!canFinishNow"
              @click="finishRun"
            >
              结束并生成报告
            </el-button>
            <el-button v-if="canReplay" size="small" @click="replayRun">复算比对</el-button>
          </template>
          <template v-else-if="isPaused">
            <el-button
              v-if="canControlRun"
              type="primary"
              size="small"
              :loading="resuming"
              @click="resumeRun()"
            >
              继续模拟
            </el-button>
            <el-button v-if="canControlRun" size="small" @click="openDurationDialog">
              修改生长周期
            </el-button>
            <el-button v-if="canControlRun" size="small" :loading="resetting" @click="resetRun">
              重置模拟
            </el-button>
            <el-button
              v-if="canFinish"
              size="small"
              type="warning"
              :loading="finishing"
              :disabled="!canFinishNow"
              @click="finishRun"
            >
              结束并生成报告
            </el-button>
            <el-button v-if="canReplay" size="small" @click="replayRun">复算比对</el-button>
          </template>
          <el-button v-else-if="canReplay" size="small" @click="replayRun">复算比对</el-button>
          <el-button v-if="reportId" size="small" type="success" plain @click="goReport">
            查看报告
          </el-button>
        </div>
      </div>

      <div class="progress-row">
        <div class="progress-meta">
          <span>基准日 {{ currentRun.baseDate || '-' }}</span>
          <span>当前模拟日 {{ currentRun.currentDate || '-' }}</span>
          <span>已经过了 {{ currentRun.progressDays ?? 0 }} 天</span>
        </div>
        <el-progress
          :percentage="progressPercent"
          :stroke-width="10"
          :show-text="false"
          :status="currentRun.status === 'completed' ? 'success' : undefined"
          class="sim-progress"
        />
      </div>

      <el-alert
        v-if="currentRun.lastError"
        type="error"
        :closable="false"
        show-icon
        :title="`运行异常：${currentRun.lastError}`"
        class="hint-alert"
      />

      <el-tabs v-model="activeTab" class="run-tabs" @tab-change="handleTabChange">
        <el-tab-pane label="批次快照" name="batches">
          <el-table
            v-loading="snapshotLoading"
            :data="runBatches"
            size="small"
            stripe
            empty-text="暂无批次快照"
          >
            <el-table-column label="批次" min-width="160">
              <template #default="{ row }">
                <div class="cell-stack">
                  <strong>{{ row.batchNo || row.batch?.batchNo || `批次#${row.batchId}` }}</strong>
                  <small>{{ row.batchName || row.batch?.batchName || row.cropName || '' }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="面积（亩）" width="95">
              <template #default="{ row }">{{ formatNumber(row.area) }}</template>
            </el-table-column>
            <el-table-column label="预计采收" width="108">
              <template #default="{ row }">{{ row.expectedHarvestDate || '-' }}</template>
            </el-table-column>
            <el-table-column label="生长状态" width="100">
              <template #default="{ row }">
                <el-tag :type="growthStatusTag(row.growthStatus)" size="small">
                  {{ growthStatusLabel(row.growthStatus) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="风险状态" width="95">
              <template #default="{ row }">
                <el-tag :type="riskStatusTag(row.riskStatus)" size="small">
                  {{ riskStatusLabel(row.riskStatus) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="预计产量(kg)" width="120">
              <template #default="{ row }">{{ formatNumber(row.expectedYield) }}</template>
            </el-table-column>
            <el-table-column label="调整产量(kg)" width="180">
              <template #default="{ row }">
                <template v-if="canEstimateYield(row.growthStatus)">
                  {{ formatNumber(row.adjustedYield) }}
                </template>
                <span v-else class="muted-cell">生长周期未满，无法估算产量</span>
              </template>
            </el-table-column>
            <el-table-column label="未处理预警" width="100">
              <template #default="{ row }">{{ row.unhandledWarningCount ?? '-' }}</template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="环境观测（模拟）" name="observations">
          <el-table
            v-loading="snapshotLoading"
            :data="observationGroups"
            row-key="key"
            size="small"
            stripe
            empty-text="暂无模拟环境观测"
          >
            <el-table-column label="模拟日期" width="120">
              <template #default="{ row }">{{ row.simDate || '-' }}</template>
            </el-table-column>
            <el-table-column label="区域 / 农作物" min-width="220">
              <template #default="{ row }">{{ row.label }}</template>
            </el-table-column>
            <el-table-column label="操作" width="120" align="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="openObservationDetail(row)"
                  >查看详情</el-button
                >
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane :label="`预警记录（${runWarnings.length}）`" name="warnings">
          <el-table
            v-loading="snapshotLoading"
            :data="runWarnings"
            size="small"
            stripe
            empty-text="本次运行暂无预警"
          >
            <el-table-column label="预警日期" width="108">
              <template #default="{ row }">{{ row.warningDate || '-' }}</template>
            </el-table-column>
            <el-table-column label="类型" width="100">
              <template #default="{ row }">
                <el-tag :type="warningTypeTag(row.warningType)" size="small">
                  {{ warningTypeLabel(row.warningType) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="事件 / 指标" min-width="130">
              <template #default="{ row }">
                {{
                  row.warningType === 'natural_hazard'
                    ? hazardLabel(row.hazardType)
                    : envMetricLabel(row.metric || row.metricKey)
                }}
              </template>
            </el-table-column>
            <el-table-column label="严重度" width="80">
              <template #default="{ row }">
                <el-tag :type="warningSeverityTag(row.severity)" size="small">
                  {{ warningSeverityLabel(row.severity) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag :type="warningStatusTag(row.status)" size="small">
                  {{ warningStatusLabel(row.status) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="影响产量" width="85">
              <template #default="{ row }">{{ row.affectsYield ? '是' : '否' }}</template>
            </el-table-column>
          </el-table>
          <div class="tab-footer">
            <el-button link type="primary" @click="goWarnings">前往预警管理处理</el-button>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>
    <el-empty
      v-else-if="!loading"
      description="该农场暂无模拟运行，满足条件后可点击右上角“开始模拟”"
      :image-size="84"
    />

    <el-dialog v-model="startVisible" title="开始种植模拟" width="560px" destroy-on-close>
      <el-form ref="startFormRef" :model="startForm" :rules="startRules" label-position="top">
        <el-form-item label="模拟农作物的生长周期（天）" prop="durationDays">
          <el-input-number
            v-model="startForm.durationDays"
            :min="1"
            :max="3650"
            :precision="0"
            controls-position="right"
            style="width: 220px"
          />
          <p class="field-hint">
            以生长周期作为本次模拟的总时长，范围 1—3650 天；推进达到批次作物生长周期（含相等）即可采收；开始后暂停时可修改。
          </p>
        </el-form-item>
        <el-form-item label="随机种子" prop="randomSeed">
          <div class="seed-row">
            <el-input-number
              v-model="startForm.randomSeed"
              :min="0"
              :max="4294967295"
              :precision="0"
              controls-position="right"
              style="width: 220px"
            />
            <el-button @click="regenerateSeed">随机生成</el-button>
          </div>
          <p class="field-hint">相同种子与输入可复现同一环境、灾害与预警序列；种子会随运行保存。</p>
        </el-form-item>
        <el-alert type="info" :closable="false" show-icon title="本次运行将固化气候快照与批次快照">
          <template #default>
            范围内批次：{{ readiness?.activeBatchCount ?? '-' }}
            个计划中/生长中批次。运行期间新建批次不纳入本次运行。
          </template>
        </el-alert>
      </el-form>
      <template #footer>
        <el-button @click="startVisible = false">取消</el-button>
        <el-button type="primary" :loading="starting" @click="startRun">开始模拟</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="durationVisible" title="修改生长周期" width="480px" destroy-on-close>
      <el-form
        ref="durationFormRef"
        :model="durationForm"
        :rules="durationRules"
        label-position="top"
      >
        <el-form-item label="模拟农作物的生长周期（天）" prop="durationDays">
          <el-input-number
            v-model="durationForm.durationDays"
            :min="1"
            :max="3650"
            :precision="0"
            controls-position="right"
            style="width: 220px"
          />
          <p class="field-hint">生长周期范围 1—3650 天；推进达到作物生长周期（含相等）即可采收；修改仅对本次运行生效。</p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="durationVisible = false">取消</el-button>
        <el-button type="primary" :loading="updatingDuration" @click="submitDuration">
          保存
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="observationDetailVisible"
      :title="observationDetailTitle"
      width="640px"
      destroy-on-close
    >
      <div v-if="observationDetailRows.length" class="obs-detail-grid">
        <div
          v-for="(row, index) in observationDetailRows"
          :key="row.id ?? `${metricKeyOf(row)}-${index}`"
          class="obs-metric-card"
        >
          <div class="obs-metric-head">
            <span class="obs-metric-name">{{ envMetricLabel(metricKeyOf(row)) }}</span>
            <el-tag v-if="row.warningTriggered || row.alertTriggered" type="warning" size="small">
              触发预警
            </el-tag>
            <el-tag v-else type="success" size="small" effect="plain">未触发</el-tag>
          </div>
          <div class="obs-metric-value">
            {{ formatNumber(row.value) }}
            <small>{{ row.unit || envMetricUnit(metricKeyOf(row)) }}</small>
          </div>
          <div class="obs-metric-threshold">阈值：{{ thresholdText(row) }}</div>
        </div>
      </div>
      <el-empty v-else description="暂无指标数据" :image-size="60" />
    </el-dialog>

    <el-dialog v-model="replayVisible" title="模拟复算比对" width="620px" destroy-on-close>
      <div v-loading="replaying" class="replay-body">
        <template v-if="replayResult">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="运行编号">
              {{ replayResult.runId ?? currentRun?.id ?? '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="比对结果">
              {{
                replayResult.matched === true || replayResult.consistent === true
                  ? '一致'
                  : replayResult.matched === false || replayResult.consistent === false
                    ? '不一致'
                    : '-'
              }}
            </el-descriptions-item>
            <el-descriptions-item label="算法版本">
              {{ replayResult.algorithmVersion || currentRun?.algorithmVersion || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="随机种子">
              {{ replayResult.randomSeed ?? currentRun?.randomSeed ?? '-' }}
            </el-descriptions-item>
          </el-descriptions>
          <pre class="replay-json">{{ prettyReplay }}</pre>
          <p class="field-hint">复算只读比对，不写入任何业务表。</p>
        </template>
        <el-empty v-else description="点击复算按钮查看结果" :image-size="70" />
      </div>
      <template #footer>
        <el-button @click="replayVisible = false">关闭</el-button>
        <el-button type="primary" :loading="replaying" @click="replayRun">重新复算</el-button>
      </template>
    </el-dialog>

    <WarningPopupStack
      v-if="currentRun && (isRunning || isPaused)"
      :run-id="currentRun.id"
      :current-date="currentRun.currentDate || currentRun.baseDate || ''"
      @reminder="handleWarningReminder"
      @changed="handleWarningsChanged"
    />
  </el-card>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as environmentObservationsApi from '@/api/environmentObservations'
import * as simulationPlanApi from '@/api/simulationPlan'
import * as simulationRunsApi from '@/api/simulationRuns'
import * as warningsApi from '@/api/warnings'
import WarningPopupStack from './WarningPopupStack.vue'
import { useAuthStore } from '@/stores/auth'
import { getToken } from '@/utils/auth'
import { formatNumber, listOf, pick } from '@/utils/list'
import {
  envMetricLabel,
  envMetricUnit,
  formatRangeValue,
  growthStatusLabel,
  growthStatusTag,
  hazardLabel,
  riskStatusLabel,
  riskStatusTag,
  simulationRunStatusLabel,
  simulationRunStatusTag,
  warningSeverityLabel,
  warningSeverityTag,
  warningStatusLabel,
  warningStatusTag,
  warningTypeLabel,
  warningTypeTag,
} from '@/utils/v2'

const props = defineProps({
  farm: { type: Object, required: true },
  portal: { type: String, default: 'user' },
})
const emit = defineEmits(['changed', 'completed'])

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const portal = computed(() => props.portal || route.meta.portal || 'user')
const farmId = computed(() => props.farm?.id)

const canStart = computed(
  () =>
    authStore.can('simulation:start') ||
    authStore.canAny([portal.value === 'admin' ? 'admin:sim-config' : 'user:sim-config']),
)
const canControlRun = computed(
  () => authStore.can('simulation:advance') || authStore.can('simulation:start'),
)
const canFinish = computed(
  () => authStore.can('simulation:finish') || authStore.can('simulation:start'),
)
const canReplay = computed(
  () => authStore.can('simulation:replay') || authStore.can('simulation:start'),
)

const loading = ref(false)
const runs = ref([])
const currentRun = ref(null)
const activeTab = ref('batches')
const snapshotLoading = ref(false)
const runBatches = ref([])
const runObservations = ref([])
const runWarnings = ref([])

const readiness = ref(null)
const readinessLoading = ref(false)
const readinessError = ref('')

const starting = ref(false)
const startVisible = ref(false)
const startFormRef = ref()
const startForm = reactive({ durationDays: 10, randomSeed: 123456 })
const pausing = ref(false)
const resuming = ref(false)
const resetting = ref(false)
const finishing = ref(false)
const durationVisible = ref(false)
const durationFormRef = ref()
const durationForm = reactive({ durationDays: 10 })
const updatingDuration = ref(false)
const replayVisible = ref(false)
const replaying = ref(false)
const replayResult = ref(null)
const observationDetailVisible = ref(false)
const observationDetailGroup = ref(null)

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')

let pollTimer = null
let pollPending = false
let snapshotLoadedFor = null
let snapshotPending = false
let pausePromise = null

const isRunning = computed(() => currentRun.value?.status === 'running')
const isPaused = computed(() => currentRun.value?.status === 'paused')
const activeRun = computed(() => {
  const current = currentRun.value
  if (current && ['running', 'paused'].includes(current.status)) return current
  return runs.value.find((run) => ['running', 'paused'].includes(run.status)) || null
})
const canFinishNow = computed(() => Number(currentRun.value?.progressDays || 0) > 0)
const progressPercent = computed(() => {
  const total = Number(currentRun.value?.durationDays || 0)
  const done = Number(currentRun.value?.progressDays || 0)
  if (!total) return 0
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)))
})
const reportId = computed(() => {
  const run = currentRun.value
  if (!run) return null
  const direct = pick(run, ['reportId', 'simulationReportId', 'reportDraftId'])
  if (direct) return direct
  return run.report?.id || run.reportDraft?.id || null
})

const readinessReasonList = computed(() => {
  const value = readiness.value
  if (!value) return []
  const raw = Array.isArray(value.reasons)
    ? value.reasons
    : typeof value.reasons === 'string'
      ? [value.reasons]
      : []
  return raw
    .map((item) => {
      if (typeof item === 'string') return item.trim()
      return item?.message || item?.reason || item?.label || item?.text || ''
    })
    .filter(Boolean)
})
const startDisabledReason = computed(() => {
  if (!canStart.value) return '当前账号没有开始模拟的权限。'
  if (readinessLoading.value && !readiness.value) return '正在检查开始条件…'
  if (!readiness.value) return readinessError.value || '暂未获取到开始条件，请稍后刷新重试。'
  if (readiness.value.ready) return ''
  return readinessReasonList.value.join('；') || '当前不满足开始模拟条件。'
})
const startReasons = computed(() => {
  if (!readiness.value) {
    return readinessLoading.value
      ? []
      : [readinessError.value || '暂未获取到开始条件，请稍后刷新重试。']
  }
  if (readinessReasonList.value.length) return readinessReasonList.value
  return readiness.value.ready ? [] : ['当前不满足开始模拟条件。']
})

const startRules = {
  durationDays: [
    {
      required: true,
      message: '请填写模拟农作物的生长周期（天）',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule, value, callback) => {
        if (!Number.isInteger(value) || value < 1 || value > 3650) {
          callback(new Error('生长周期需为 1—3650 的整数'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  randomSeed: [
    { required: true, message: '请填写随机种子', trigger: ['blur', 'change'] },
    {
      validator: (_rule, value, callback) => {
        if (!Number.isInteger(value) || value < 0 || value > 4294967295) {
          callback(new Error('随机种子需为 0—4294967295 的整数'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
}

const durationRules = {
  durationDays: [
    {
      required: true,
      message: '请填写模拟农作物的生长周期（天）',
      trigger: ['blur', 'change'],
    },
    {
      validator: (_rule, value, callback) => {
        if (!Number.isInteger(value) || value < 1 || value > 3650) {
          callback(new Error('生长周期需为 1—3650 的整数'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
}

const prettyReplay = computed(() => {
  try {
    return JSON.stringify(replayResult.value, null, 2)
  } catch {
    return String(replayResult.value)
  }
})

const observationGroups = computed(() => {
  const groups = new Map()
  for (const row of runObservations.value) {
    const simDate = row.simDate || row.date || ''
    const rawRegion =
      row.regionDisplayName ||
      row.regionName ||
      (row.regionId != null ? `区域#${row.regionId}` : '')
    const cropName = row.cropName || row.crop || ''
    const variety = row.cropVariety || ''
    let cropLabel = cropName
    if (cropName && variety && !String(cropName).includes(variety)) {
      cropLabel = `${cropName}（${variety}）`
    } else if (!cropName && variety) {
      cropLabel = variety
    }
    const regionLabel = observationRegionLabel(rawRegion, cropName, cropLabel)
    const key = [simDate, row.regionId ?? rawRegion, row.cropId ?? cropLabel].join('|')
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        simDate,
        label: regionLabel || '未知区域',
        rows: [],
      }
      groups.set(key, group)
    }
    group.rows.push(row)
  }
  return [...groups.values()].sort((a, b) => {
    if (a.simDate !== b.simDate) return String(a.simDate).localeCompare(String(b.simDate))
    return a.label.localeCompare(b.label, 'zh-Hans-CN')
  })
})
const observationDetailRows = computed(() => observationDetailGroup.value?.rows || [])
const observationDetailTitle = computed(() => {
  const group = observationDetailGroup.value
  if (!group) return '环境观测详情'
  return `${group.simDate || '-'} · ${group.label}`
})

defineExpose({ refresh: refreshAll })

function runStatusLabel(value) {
  return simulationRunStatusLabel(value) || '-'
}
function runStatusTag(value) {
  return simulationRunStatusTag(value)
}
function canEstimateYield(growthStatus) {
  return ['harvestable', 'harvested'].includes(growthStatus)
}
// 区域名可能已包含作物（如旧版“大麦(苏啤3号)[A区]”），统一整理成“A区 · 大麦（苏啤3号）”。
function observationRegionLabel(regionText, cropName, cropLabel) {
  const region = String(regionText || '').trim()
  if (!region) return cropLabel || ''
  if (!cropName || !region.includes(cropName)) {
    return [region, cropLabel].filter(Boolean).join(' · ')
  }
  const bracket = /\[([^\]]+)\]\s*$/.exec(region)
  let area = ''
  if (bracket) area = bracket[1]
  else if (/^[^·\s]+区$/.test(region)) area = region
  return area ? [area, cropLabel].filter(Boolean).join(' · ') : region
}
function metricKeyOf(row) {
  return row?.metricKey || row?.metric || ''
}
function thresholdText(row) {
  const snapshot = row?.thresholdSnapshot || row?.threshold
  const unit = row?.unit || envMetricUnit(metricKeyOf(row))
  if (snapshot && typeof snapshot === 'object') {
    const min = snapshot.lowerValue ?? snapshot.lower_value ?? snapshot.minValue ?? snapshot.lower
    const max = snapshot.upperValue ?? snapshot.upper_value ?? snapshot.maxValue ?? snapshot.upper
    if (min !== undefined || max !== undefined) return formatRangeValue(min, max, unit)
    if (snapshot.rawValue) return String(snapshot.rawValue)
    return '-'
  }
  if (snapshot !== undefined && snapshot !== null && snapshot !== '') return String(snapshot)
  const min = row?.lowerValue ?? row?.lowerLimit ?? row?.minValue
  const max = row?.upperValue ?? row?.upperLimit ?? row?.maxValue
  if (min !== undefined || max !== undefined) return formatRangeValue(min, max, unit)
  return '-'
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function ensurePolling() {
  if (!isRunning.value || !currentRun.value?.id) {
    stopPolling()
    return
  }
  if (pollTimer) return
  pollTimer = setInterval(async () => {
    const id = currentRun.value?.id
    if (!id || pollPending) return
    pollPending = true
    try {
      const detail = await simulationRunsApi.getSimulationRun(id)
      if (currentRun.value?.id !== id) return
      // 暂停/结束请求可能先于在途的轮询响应返回，忽略这类过期的“运行中”状态。
      const detailStatus = normalizeRun(detail)?.status
      if (detailStatus === 'running' && currentRun.value?.status !== 'running') return
      applyRunDetail(detail)
    } catch {
      // 轮询失败时保持上一次进度，下一轮继续尝试；用户也可手动刷新。
    } finally {
      pollPending = false
    }
  }, 500)
}

function normalizeRun(data) {
  return data?.run || data?.simulationRun || data || {}
}

function upsertRunListItem(run) {
  if (!run?.id) return
  const index = runs.value.findIndex((item) => String(item.id) === String(run.id))
  if (index >= 0) runs.value[index] = { ...runs.value[index], ...run }
  else runs.value.unshift({ ...run })
}

function applyRunDetail(data) {
  const run = normalizeRun(data) || {}
  const hasRun = Object.keys(run).length > 0
  if (!hasRun && !currentRun.value) return
  const previous = currentRun.value
  const wasRunning = previous?.status === 'running'
  const previousDate = previous?.currentDate
  const sameRun = !run.id || !previous?.id || String(run.id) === String(previous.id)
  currentRun.value = hasRun ? { ...(sameRun ? previous : {}), ...run } : { ...previous }
  if (data?.report || run.report) {
    currentRun.value.report = data.report || run.report
  }
  if (run.id) upsertRunListItem(run)
  if (run.batches || data?.batches) {
    runBatches.value = listOf(run.batches || data.batches)
  } else if (run.runBatches || data?.runBatches) {
    runBatches.value = listOf(run.runBatches || data.runBatches)
  }
  const nextStatus = currentRun.value.status
  const id = currentRun.value.id
  if (nextStatus === 'completed' && wasRunning) {
    stopPolling()
    ElMessage.success('模拟运行已完成，报告草稿已生成')
    if (activeTab.value !== 'batches' && id) loadSnapshot(id, { silent: true })
    loadReadiness()
    emit('completed', currentRun.value)
    emit('changed')
  } else if (nextStatus === 'running') {
    ensurePolling()
  } else {
    stopPolling()
  }
  if (
    wasRunning &&
    nextStatus === 'running' &&
    previousDate &&
    currentRun.value.currentDate &&
    previousDate !== currentRun.value.currentDate &&
    activeTab.value !== 'batches' &&
    id
  ) {
    loadSnapshot(id, { silent: true })
  }
}

function resetSnapshot() {
  runBatches.value = []
  runObservations.value = []
  runWarnings.value = []
  snapshotLoadedFor = null
}

async function loadRunDetail(id, { full = false } = {}) {
  try {
    const data = await simulationRunsApi.getSimulationRun(id)
    applyRunDetail(data)
    if (full) {
      resetSnapshot()
      await loadSnapshot(id)
    }
  } catch (error) {
    ElMessage.error(error.message || '加载模拟运行失败')
  }
}

async function loadSnapshot(runId, { silent = false } = {}) {
  if (!runId || snapshotPending) return
  snapshotPending = true
  if (!silent) snapshotLoading.value = true
  try {
    const [runDetail, observationData, warningData] = await Promise.all([
      simulationRunsApi.getSimulationRun(runId).catch(() => null),
      environmentObservationsApi
        .listEnvironmentObservations({ runId, page: 1, pageSize: 500 })
        .catch(() => undefined),
      warningsApi.listWarnings({ runId, page: 1, pageSize: 200 }).catch(() => undefined),
    ])
    if (runDetail) {
      const detail = normalizeRun(runDetail)
      const batchList = listOf(detail.batches || runDetail.batches)
      const runBatchList = listOf(detail.runBatches || runDetail.runBatches)
      if (batchList.length > 0) runBatches.value = batchList
      else if (runBatchList.length > 0) runBatches.value = runBatchList
    }
    if (observationData !== undefined) runObservations.value = listOf(observationData)
    if (warningData !== undefined) runWarnings.value = listOf(warningData)
    snapshotLoadedFor = runId
  } finally {
    snapshotPending = false
    snapshotLoading.value = false
  }
}

function handleTabChange(name) {
  if (!currentRun.value?.id) return
  if (name === 'observations' || name === 'warnings') {
    if (snapshotLoadedFor !== currentRun.value.id) loadSnapshot(currentRun.value.id)
  }
}

async function loadReadiness() {
  if (!farmId.value) {
    readiness.value = null
    return
  }
  readinessLoading.value = true
  readinessError.value = ''
  try {
    const data = await simulationPlanApi.getSimulationReadiness(farmId.value)
    readiness.value = data?.readiness || data || null
  } catch (error) {
    readiness.value = null
    readinessError.value = error.message || '加载开始条件失败'
  } finally {
    readinessLoading.value = false
  }
}

async function loadRuns() {
  if (!farmId.value) return
  try {
    const data = await simulationRunsApi.listSimulationRuns({
      farmId: farmId.value,
      page: 1,
      pageSize: 20,
    })
    runs.value = listOf(data)
    const sorted = [...runs.value].sort((a, b) => Number(b.id || 0) - Number(a.id || 0))
    const running = sorted.find((run) => run.status === 'running')
    const paused = sorted.find((run) => run.status === 'paused')
    const latestVisible = sorted.find((run) => run.status !== 'voided') || null
    currentRun.value = running || paused || latestVisible
    if (currentRun.value) {
      resetSnapshot()
      await loadRunDetail(currentRun.value.id, { full: true })
    } else {
      stopPolling()
      resetSnapshot()
    }
  } catch (error) {
    ElMessage.error(error.message || '加载模拟运行列表失败')
  }
}

async function refreshAll() {
  loading.value = true
  try {
    await Promise.all([loadRuns(), loadReadiness()])
  } finally {
    loading.value = false
  }
  emit('changed')
}

function openStartDialog() {
  if (startDisabledReason.value) return
  regenerateSeed()
  startForm.durationDays = 10
  startVisible.value = true
  nextTick(() => startFormRef.value?.clearValidate())
}

function regenerateSeed() {
  startForm.randomSeed = Math.floor(Math.random() * 900000) + 100000
}

async function startRun() {
  const valid = await startFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid || starting.value) return
  starting.value = true
  try {
    const payload = {
      randomSeed: startForm.randomSeed,
      durationDays: startForm.durationDays,
    }
    const data = await simulationRunsApi.createSimulationRun(farmId.value, payload)
    const run = normalizeRun(data)
    ElMessage.success('模拟运行已启动，后台将按模拟日自动推进')
    startVisible.value = false
    resetSnapshot()
    if (run?.id) {
      currentRun.value = run
      upsertRunListItem(run)
      if (run.status === 'running') ensurePolling()
    }
    await Promise.all([loadRuns(), loadReadiness()])
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '启动模拟失败')
  } finally {
    starting.value = false
  }
}

function pauseActiveRun({ silent = false } = {}) {
  const run = currentRun.value
  if (!run || run.status !== 'running' || !run.id) return Promise.resolve(false)
  if (pausePromise) return pausePromise
  pausePromise = (async () => {
    try {
      const data = await simulationRunsApi.pauseSimulationRun(run.id)
      const paused = normalizeRun(data) || {}
      if (currentRun.value?.id === run.id) {
        applyRunDetail({
          ...paused,
          id: paused.id || run.id,
          status: paused.status || 'paused',
        })
      } else {
        stopPolling()
      }
      if (!silent) ElMessage.success('模拟已暂停，进度已保留')
      return true
    } catch (error) {
      if (!silent) ElMessage.error(error.message || '暂停模拟失败')
      return false
    } finally {
      pausePromise = null
    }
  })()
  return pausePromise
}

async function pauseRun() {
  if (pausing.value) return
  pausing.value = true
  try {
    const ok = await pauseActiveRun()
    if (ok) {
      await loadReadiness()
      emit('changed')
    }
  } finally {
    pausing.value = false
  }
}

async function handleWarningReminder() {
  if (currentRun.value?.status !== 'running' || currentRun.value?.mode !== 'auto') return
  const paused = await pauseActiveRun({ silent: true })
  if (paused) {
    ElMessage.warning('D-1 自然灾害预警已触发自动暂停，处理后请继续模拟')
  }
}

async function resumeRun(target) {
  const run = target && target.id ? target : currentRun.value
  if (!run?.id || run.status !== 'paused' || resuming.value || !canControlRun.value) return
  resuming.value = true
  try {
    const data = await simulationRunsApi.resumeSimulationRun(run.id)
    const resumed = normalizeRun(data) || {}
    const nextRun = {
      ...resumed,
      id: resumed.id || run.id,
      status: resumed.status || 'running',
    }
    if (currentRun.value?.id === run.id) {
      applyRunDetail(nextRun)
      ensurePolling()
    } else {
      stopPolling()
      currentRun.value = { ...run, ...nextRun }
      upsertRunListItem(nextRun)
      resetSnapshot()
      await loadRunDetail(run.id, { full: true })
      ensurePolling()
    }
    ElMessage.success('模拟已继续')
    await loadReadiness()
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '继续模拟失败')
  } finally {
    resuming.value = false
  }
}

async function resetRun() {
  if (!currentRun.value?.id || resetting.value) return
  try {
    await ElMessageBox.confirm(
      '重置后会清除本次运行生成的环境观测、预警和自动填报记录，并回到基准状态；该操作不可撤销，确定继续吗？',
      '重置模拟',
      { type: 'warning', confirmButtonText: '重置模拟', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  resetting.value = true
  try {
    await simulationRunsApi.resetSimulationRun(currentRun.value.id)
    resetSnapshot()
    await loadRuns()
    await loadReadiness()
    ElMessage.success('模拟已重置，已回到基准状态')
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '重置模拟失败')
  } finally {
    resetting.value = false
  }
}

function openDurationDialog() {
  if (!isPaused.value) return
  const current = Number(currentRun.value?.durationDays)
  durationForm.durationDays = Number.isFinite(current) && current >= 1 ? current : 10
  durationVisible.value = true
  nextTick(() => durationFormRef.value?.clearValidate())
}

async function submitDuration() {
  if (!currentRun.value?.id || !isPaused.value || updatingDuration.value) return
  const valid = await durationFormRef.value
    ?.validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  updatingDuration.value = true
  try {
    await simulationRunsApi.updateSimulationRunDuration(currentRun.value.id, {
      durationDays: durationForm.durationDays,
    })
    ElMessage.success('生长周期已更新')
    durationVisible.value = false
    await loadRunDetail(currentRun.value.id)
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '修改生长周期失败')
  } finally {
    updatingDuration.value = false
  }
}

async function finishRun() {
  if (!currentRun.value?.id || finishing.value) return
  try {
    await ElMessageBox.confirm(
      '确定结束本次模拟运行吗？结束后将冻结结果并生成唯一报告草稿，剩余待处理预警按未处理计入，且不可恢复运行。',
      '结束模拟运行',
      { type: 'warning', confirmButtonText: '结束运行', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  finishing.value = true
  try {
    const data = await simulationRunsApi.finishSimulationRun(currentRun.value.id)
    const result = normalizeRun(data) || {}
    stopPolling()
    currentRun.value = { ...currentRun.value, ...result, status: 'completed' }
    if (data?.report || data?.reportId) {
      currentRun.value.report = data.report || { id: data.reportId }
      if (data.reportId) currentRun.value.reportId = data.reportId
    }
    upsertRunListItem({ ...result, id: result.id || currentRun.value.id, status: 'completed' })
    ElMessage.success('模拟运行已结束，报告草稿已生成')
    await loadRunDetail(currentRun.value.id, { full: true })
    await loadReadiness()
    emit('completed', currentRun.value)
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '结束运行失败')
  } finally {
    finishing.value = false
  }
}

async function replayRun() {
  if (!currentRun.value?.id) return
  replayVisible.value = true
  replaying.value = true
  replayResult.value = null
  try {
    const data = await simulationRunsApi.replaySimulationRun(currentRun.value.id)
    replayResult.value = data?.replay || data || {}
  } catch (error) {
    ElMessage.error(error.message || '复算失败')
    replayVisible.value = false
  } finally {
    replaying.value = false
  }
}

function openObservationDetail(group) {
  observationDetailGroup.value = group
  observationDetailVisible.value = true
}

async function handleWarningsChanged() {
  const id = currentRun.value?.id
  if (!id) return
  await loadSnapshot(id, { silent: true })
  emit('changed')
}

function goReport() {
  if (!reportId.value) return
  router.push({ path: `/${portal.value}/reports`, query: { reportId: reportId.value } })
}

function goWarnings() {
  router.push(`/${portal.value}/warnings`)
}

function handleBeforeUnload() {
  const run = currentRun.value
  if (!run || run.status !== 'running' || !run.id) return
  const token = getToken()
  try {
    fetch(`${API_BASE_URL}/simulation-runs/${run.id}/pause`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: '{}',
    }).catch(() => {})
  } catch {
    // 刷新或关闭页面时暂停请求失败，忽略即可。
  }
}

onMounted(async () => {
  window.addEventListener('beforeunload', handleBeforeUnload)
  await refreshAll()
})

watch(
  () => props.farm?.id,
  async (next, previous) => {
    if (previous === undefined || String(next) === String(previous)) return
    await pauseActiveRun({ silent: true })
    stopPolling()
    currentRun.value = null
    readiness.value = null
    readinessError.value = ''
    resetSnapshot()
    await Promise.all([loadRuns(), loadReadiness()])
  },
)

watch(
  () => props.farm,
  (value, previous) => {
    if (!previous || !value) return
    loadReadiness()
  },
)

onBeforeRouteLeave(async () => {
  await pauseActiveRun({ silent: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', handleBeforeUnload)
  stopPolling()
  if (currentRun.value?.status === 'running' && currentRun.value?.id) {
    pauseActiveRun({ silent: true })
  }
})
</script>

<style scoped>
.sim-card {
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

.hint-alert {
  margin-bottom: 12px;
}

.reason-list {
  margin: 4px 0 0;
  padding-left: 18px;
  line-height: 1.7;
}

.run-panel {
  display: grid;
  gap: 14px;
}

.run-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.eyebrow {
  color: #93a49a;
  font-size: 12px;
}

.run-head h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0;
  color: #214330;
  font-size: 18px;
}

.run-duration {
  color: #7a8d81;
  font-size: 12px;
  font-weight: 400;
}

.run-head p {
  margin: 0;
  color: #7a8d81;
  font-size: 12px;
  line-height: 1.6;
}

.run-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.progress-row {
  padding: 12px 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.progress-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
  margin-bottom: 10px;
  color: #5d7366;
  font-size: 12px;
}

.sim-progress :deep(.el-progress-bar__inner) {
  transition: width 0.8s ease;
}

.run-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack strong {
  color: #2b4c3a;
  font-size: 13px;
}

.cell-stack small {
  color: #91a197;
  font-size: 12px;
}

.muted-cell {
  color: #94a49b;
  font-size: 12px;
}

.tab-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.field-hint {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.seed-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.replay-body {
  min-height: 120px;
}

.replay-json {
  max-height: 260px;
  margin: 12px 0 0;
  padding: 12px;
  overflow: auto;
  border-radius: 8px;
  background: #f5f8f5;
  color: #405b4b;
  font-size: 12px;
  line-height: 1.6;
}

.obs-detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.obs-metric-card {
  padding: 12px 14px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f8fbf8;
}

.obs-metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.obs-metric-name {
  color: #2b4c3a;
  font-size: 13px;
  font-weight: 600;
}

.obs-metric-value {
  margin-top: 8px;
  color: #1f4b33;
  font-size: 20px;
  font-weight: 600;
}

.obs-metric-value small {
  margin-left: 4px;
  color: #7a8d81;
  font-size: 12px;
  font-weight: 400;
}

.obs-metric-threshold {
  margin-top: 6px;
  color: #7a8d81;
  font-size: 12px;
}

@media (max-width: 560px) {
  .obs-detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>

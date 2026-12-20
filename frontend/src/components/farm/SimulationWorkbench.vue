<template>
  <el-card shadow="never" class="sim-card">
    <template #header>
      <div class="card-head">
        <div>
          <strong>种植模拟 · 时间推进</strong>
          <small>
            按日推进模拟环境；自动运行由后台逐日推进并可轮询进度，手动运行每次推进 1—5 天。时间推进入口位于农场环境模拟与生长周期页。
          </small>
        </div>
        <div class="head-actions">
          <el-button size="small" :loading="loading" @click="refreshAll">刷新</el-button>
          <el-tooltip :disabled="!startDisabledReason" :content="startDisabledReason" placement="top">
            <span>
              <el-button
                v-if="canStart"
                size="small"
                type="primary"
                :disabled="Boolean(startDisabledReason)"
                @click="openStartDialog"
              >
                开始模拟
              </el-button>
            </span>
          </el-tooltip>
        </div>
      </div>
    </template>

    <el-alert
      v-if="startDisabledReason"
      type="info"
      :closable="false"
      show-icon
      :title="startDisabledReason"
      class="hint-alert"
    />

    <div v-if="currentRun" class="run-panel">
      <div class="run-head">
        <div>
          <span class="eyebrow">模拟运行 #{{ currentRun.id }}</span>
          <h3>
            {{ modeLabel(currentRun.mode) }} ·
            <el-tag :type="runStatusTag(currentRun.status)" size="small">
              {{ runStatusLabel(currentRun.status) }}
            </el-tag>
          </h3>
          <p>
            种子 {{ currentRun.randomSeed ?? '-' }} · 算法版本
            {{ currentRun.algorithmVersion || '-' }} · 配置版本
            #{{ currentRun.configVersionId ?? '-' }} · 发起端
            {{ currentRun.createdPortal === 'admin' ? '管理端' : '用户端' }}
          </p>
        </div>
        <div class="run-actions">
          <el-button
            v-if="isRunning && canAdvance && currentRun.mode === 'manual'"
            type="primary"
            size="small"
            @click="openAdvanceDialog"
          >
            手动推进
          </el-button>
          <el-button
            v-if="isRunning && canAdvance"
            size="small"
            @click="openModeDialog"
          >
            切换模式
          </el-button>
          <el-button
            v-if="isRunning && canFinish"
            size="small"
            type="warning"
            :disabled="Number(currentRun.progressDays || 0) <= 0"
            @click="finishRun"
          >
            结束并生成报告
          </el-button>
          <el-button v-if="canReplay && !isRunning" size="small" @click="replayRun">
            复算比对
          </el-button>
          <el-button v-if="reportId" size="small" type="success" plain @click="goReport">
            查看报告
          </el-button>
        </div>
      </div>

      <div class="progress-row">
        <div class="progress-meta">
          <span>基准日 {{ currentRun.baseDate || '-' }}</span>
          <span>当前模拟日 {{ currentRun.currentDate || '-' }}</span>
          <span>
            已推进 {{ currentRun.progressDays ?? 0 }} 天
            <template v-if="currentRun.durationDays">/ 总时长 {{ currentRun.durationDays }} 天</template>
          </span>
        </div>
        <el-progress
          v-if="currentRun.durationDays"
          :percentage="progressPercent"
          :stroke-width="10"
          :status="currentRun.status === 'completed' ? 'success' : undefined"
        />
        <el-progress
          v-else
          :percentage="manualProgressPercent"
          :stroke-width="10"
          :show-text="false"
          :status="currentRun.status === 'completed' ? 'success' : undefined"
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
            <el-table-column label="调整产量(kg)" width="120">
              <template #default="{ row }">{{ formatNumber(row.adjustedYield) }}</template>
            </el-table-column>
            <el-table-column label="未处理预警" width="100">
              <template #default="{ row }">{{ row.unhandledWarningCount ?? '-' }}</template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="环境观测（模拟）" name="observations">
          <el-table
            v-loading="snapshotLoading"
            :data="runObservations"
            size="small"
            stripe
            empty-text="暂无模拟环境观测"
          >
            <el-table-column prop="simDate" label="模拟日期" width="112" />
            <el-table-column label="区域" min-width="130">
              <template #default="{ row }">{{ row.regionName || row.regionDisplayName || '-' }}</template>
            </el-table-column>
            <el-table-column label="指标" width="95">
              <template #default="{ row }">{{ envMetricLabel(row.metricKey || row.metric) }}</template>
            </el-table-column>
            <el-table-column label="数值" width="120">
              <template #default="{ row }">
                {{ formatNumber(row.value) }} {{ row.unit || envMetricUnit(row.metricKey || row.metric) }}
              </template>
            </el-table-column>
            <el-table-column label="阈值 / 触发" min-width="160">
              <template #default="{ row }">
                {{ row.thresholdText || row.thresholdSnapshot || '-' }}
                <el-tag v-if="row.warningTriggered || row.alertTriggered" type="warning" size="small">
                  触发预警
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="来源" width="95">
              <template #default>
                <el-tag type="info" size="small" effect="plain">模拟</el-tag>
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
      description="该农场暂无模拟运行，满足条件后可开始模拟"
      :image-size="84"
    >
      <el-button
        v-if="canStart && !startDisabledReason"
        type="primary"
        @click="openStartDialog"
      >
        开始第一次模拟
      </el-button>
    </el-empty>

    <el-dialog v-model="startVisible" title="开始种植模拟" width="560px" destroy-on-close>
      <el-form ref="startFormRef" :model="startForm" :rules="startRules" label-position="top">
        <el-form-item label="推进模式" prop="mode">
          <el-radio-group v-model="startForm.mode">
            <el-radio-button value="auto">自动推进</el-radio-button>
            <el-radio-button value="manual">手动推进</el-radio-button>
          </el-radio-group>
          <p class="field-hint">
            自动模式由后台按日推进，达到时长自动结束并生成报告草稿；手动模式每次推进 1—5 天，可逐条处理预警，可随时切换模式或结束。
          </p>
        </el-form-item>
        <el-form-item v-if="startForm.mode === 'auto'" label="推进时长（天）" prop="durationDays">
          <el-input-number
            v-model="startForm.durationDays"
            :min="1"
            :max="3650"
            :precision="0"
            controls-position="right"
            style="width: 220px"
          />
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
          <p class="field-hint">
            相同种子、配置与输入可复现同一环境、灾害与预警序列；种子会随运行保存。
          </p>
        </el-form-item>
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="本次运行将固化配置版本、气候快照与批次快照"
        >
          <template #default>
            范围内批次：{{ activeBatchCount }} 个计划中/生长中批次。运行期间新建批次不纳入本次运行。
          </template>
        </el-alert>
      </el-form>
      <template #footer>
        <el-button @click="startVisible = false">取消</el-button>
        <el-button type="primary" :loading="starting" @click="startRun">开始模拟</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="advanceVisible" title="手动推进模拟" width="480px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="推进天数">
          <el-input-number
            v-model="advanceDialog.days"
            :min="1"
            :max="5"
            :precision="0"
            controls-position="right"
            style="width: 200px"
          />
          <p class="field-hint">
            单次最多推进 5 天；推进过程中如生成新预警，服务端可能提前停止并返回实际推进天数。
          </p>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="advanceVisible = false">取消</el-button>
        <el-button type="primary" :loading="advancing" @click="advanceRun">推进模拟</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="modeVisible" title="切换推进模式" width="500px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="目标模式">
          <el-radio-group v-model="modeForm.mode">
            <el-radio-button value="manual">手动推进</el-radio-button>
            <el-radio-button value="auto">自动推进</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="modeForm.mode === 'auto'" label="后续自动推进天数">
          <el-input-number
            v-model="modeForm.durationDays"
            :min="1"
            :max="3650"
            :precision="0"
            controls-position="right"
            style="width: 200px"
          />
        </el-form-item>
        <p class="field-hint">
          切换只影响之后的推进方式，已有预警与处理记录保持不变；切回自动模式时自动 Worker 从已完成的推进日期继续。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="modeVisible = false">取消</el-button>
        <el-button type="primary" :loading="switchingMode" @click="switchMode">确认切换</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="replayVisible" title="模拟复算比对" width="620px" destroy-on-close>
      <div v-loading="replaying" class="replay-body">
        <template v-if="replayResult">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="运行编号">{{ replayResult.runId ?? currentRun?.id ?? '-' }}</el-descriptions-item>
            <el-descriptions-item label="比对结果">
              {{ replayResult.matched === true || replayResult.consistent === true ? '一致' : replayResult.matched === false || replayResult.consistent === false ? '不一致' : '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="算法版本">{{ replayResult.algorithmVersion || currentRun?.algorithmVersion || '-' }}</el-descriptions-item>
            <el-descriptions-item label="随机种子">{{ replayResult.randomSeed ?? currentRun?.randomSeed ?? '-' }}</el-descriptions-item>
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
  </el-card>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import * as environmentObservationsApi from '@/api/environmentObservations'
import * as farmConfigVersionsApi from '@/api/farmConfigVersions'
import * as plantingBatchesApi from '@/api/plantingBatches'
import * as simulationRunsApi from '@/api/simulationRuns'
import * as warningsApi from '@/api/warnings'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf, pick } from '@/utils/list'
import {
  envMetricLabel,
  envMetricUnit,
  growthStatusLabel,
  growthStatusTag,
  hazardLabel,
  riskStatusLabel,
  riskStatusTag,
  simulationModeLabel,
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

const loading = ref(false)
const runs = ref([])
const currentRun = ref(null)
const activeTab = ref('batches')
const snapshotLoading = ref(false)
const runBatches = ref([])
const runObservations = ref([])
const runWarnings = ref([])
const batches = ref([])
const latestConfigVersion = ref(null)

const starting = ref(false)
const startVisible = ref(false)
const startFormRef = ref()
const startForm = reactive({ mode: 'auto', durationDays: 10, randomSeed: 123456 })
const advanceVisible = ref(false)
const advanceDialog = reactive({ days: 1 })
const advancing = ref(false)
const modeVisible = ref(false)
const modeForm = reactive({ mode: 'manual', durationDays: 10 })
const switchingMode = ref(false)
const replayVisible = ref(false)
const replaying = ref(false)
const replayResult = ref(null)

let pollTimer = null
let snapshotLoadedFor = null

const isRunning = computed(() => currentRun.value?.status === 'running')
const progressPercent = computed(() => {
  const total = Number(currentRun.value?.durationDays || 0)
  const done = Number(currentRun.value?.progressDays || 0)
  if (!total) return 0
  return Math.min(100, Math.round((done / total) * 100))
})
const manualProgressPercent = computed(() => {
  const done = Number(currentRun.value?.progressDays || 0)
  return Math.min(100, done * 2)
})
const activeBatchCount = computed(
  () =>
    batches.value.filter((batch) =>
      ['planned', 'growing'].includes(pick(batch, ['growthStatus', 'status'])),
    ).length,
)
const reportId = computed(() => {
  const run = currentRun.value
  if (!run) return null
  const direct = pick(run, ['reportId', 'simulationReportId', 'reportDraftId'])
  if (direct) return direct
  return run.report?.id || run.reportDraft?.id || null
})
const startDisabledReason = computed(() => {
  const farm = props.farm || {}
  if (farm.approvalStatus !== 'approved') return '农场审批通过后才能开始模拟。'
  if (farm.status && farm.status !== 'active') return '农场已停用，不可开始模拟。'
  if (!farm.activeConfigVersionId) return '农场尚无生效配置版本，请先提交并审批通过配置版本。'
  if (latestConfigVersion.value) {
    const status = latestConfigVersion.value.status
    if (status !== 'approved') return `最新配置版本状态为“${configLabel(status)}”，需审批通过且为当前生效版本后才能开始模拟。`
    if (String(latestConfigVersion.value.id) !== String(farm.activeConfigVersionId)) {
      return '最新配置版本与当前生效版本不一致，暂不可开始模拟。'
    }
  }
  const running = runs.value.find((run) => run.status === 'running')
  if (running) return `农场已有运行中的模拟（运行 #${running.id}），同一农场同时仅允许一个运行。`
  if (activeBatchCount.value === 0) return '农场至少需要一个计划中或生长中的批次才能开始模拟。'
  return ''
})

const startRules = {
  mode: [{ required: true, message: '请选择推进模式', trigger: 'change' }],
  durationDays: [
    {
      validator: (_rule, value, callback) => {
        if (startForm.mode === 'auto' && (!Number.isInteger(value) || value < 1)) {
          callback(new Error('自动模式需填写正整数推进时长'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  randomSeed: [{ required: true, message: '请填写随机种子', trigger: ['blur', 'change'] }],
}

const prettyReplay = computed(() => {
  try {
    return JSON.stringify(replayResult.value, null, 2)
  } catch {
    return String(replayResult.value)
  }
})

defineExpose({ refresh: refreshAll })

function modeLabel(value) {
  return simulationModeLabel(value) || '-'
}
function runStatusLabel(value) {
  return simulationRunStatusLabel(value) || '-'
}
function runStatusTag(value) {
  return simulationRunStatusTag(value)
}
function configLabel(status) {
  const map = { draft: '草稿', pending: '待审批', approved: '已生效', rejected: '已驳回' }
  return map[status] || status || '未知'
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function ensurePolling() {
  stopPolling()
  if (!isRunning.value || !currentRun.value?.id) return
  pollTimer = setInterval(async () => {
    if (!currentRun.value?.id) return
    try {
      const detail = await simulationRunsApi.getSimulationRun(currentRun.value.id)
      applyRunDetail(detail)
    } catch {
      // 轮询失败时保持上一次进度，下一轮继续尝试；用户也可手动刷新。
    }
  }, 2500)
}

function normalizeRun(data) {
  return data?.run || data?.simulationRun || data || {}
}

function applyRunDetail(data) {
  const run = normalizeRun(data)
  const wasRunning = currentRun.value?.status === 'running'
  currentRun.value = { ...currentRun.value, ...run }
  if (run.batches || data?.batches) {
    runBatches.value = listOf(run.batches || data.batches)
  } else if (run.runBatches || data?.runBatches) {
    runBatches.value = listOf(run.runBatches || data.runBatches)
  }
  if (data?.report || run.report) {
    currentRun.value.report = data.report || run.report
  }
  if (currentRun.value.status === 'completed' && wasRunning) {
    stopPolling()
    ElMessage.success('模拟运行已完成，报告草稿已生成')
    if (activeTab.value !== 'batches' && currentRun.value.id) {
      loadSnapshot(currentRun.value.id)
    }
    emit('completed', currentRun.value)
    emit('changed')
  }
  if (currentRun.value.status === 'running') ensurePolling()
  else stopPolling()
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

async function loadSnapshot(runId) {
  if (!runId) return
  snapshotLoading.value = true
  try {
    const [runDetail, observationData, warningData] = await Promise.all([
      simulationRunsApi.getSimulationRun(runId).catch(() => null),
      environmentObservationsApi
        .listEnvironmentObservations({ runId, page: 1, pageSize: 50 })
        .catch(() => null),
      warningsApi.listWarnings({ runId, page: 1, pageSize: 50 }).catch(() => null),
    ])
    if (runDetail) {
      const detail = normalizeRun(runDetail)
      if (listOf(detail.batches || runDetail.batches).length > 0) {
        runBatches.value = listOf(detail.batches || runDetail.batches)
      } else if (listOf(detail.runBatches || runDetail.runBatches).length > 0) {
        runBatches.value = listOf(detail.runBatches || runDetail.runBatches)
      }
    }
    runObservations.value = listOf(observationData)
    runWarnings.value = listOf(warningData)
    snapshotLoadedFor = runId
  } finally {
    snapshotLoading.value = false
  }
}

function handleTabChange(name) {
  if (!currentRun.value?.id) return
  if (name === 'observations' || name === 'warnings') {
    if (snapshotLoadedFor !== currentRun.value.id) loadSnapshot(currentRun.value.id)
  }
}

async function loadBatchesAndConfig() {
  try {
    const [batchData, versionData] = await Promise.all([
      plantingBatchesApi
        .listPlantingBatches({ farmId: farmId.value, page: 1, pageSize: 100 })
        .catch(() => null),
      farmConfigVersionsApi
        .listFarmConfigVersions({ farmId: farmId.value, page: 1, pageSize: 10 })
        .catch(() => null),
    ])
    batches.value = listOf(batchData)
    const versions = listOf(versionData)
    latestConfigVersion.value =
      versions.sort((a, b) => Number(b.versionNo || 0) - Number(a.versionNo || 0))[0] || null
  } catch {
    // 忽略选项加载失败，服务端仍会校验前置条件。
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
    currentRun.value = running || sorted[0] || null
    if (currentRun.value) {
      resetSnapshot()
      await loadRunDetail(currentRun.value.id, { full: true })
    } else {
      stopPolling()
    }
  } catch (error) {
    emit('changed')
    ElMessage.error(error.message || '加载模拟运行列表失败')
  }
}

async function refreshAll() {
  loading.value = true
  try {
    await Promise.all([loadRuns(), loadBatchesAndConfig()])
  } finally {
    loading.value = false
  }
  emit('changed')
}

function openStartDialog() {
  regenerateSeed()
  startForm.mode = 'auto'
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
  if (!valid) return
  starting.value = true
  try {
    const payload = { mode: startForm.mode, randomSeed: startForm.randomSeed }
    if (startForm.mode === 'auto') payload.durationDays = startForm.durationDays
    const data = await simulationRunsApi.createSimulationRun(farmId.value, payload)
    const run = normalizeRun(data)
    ElMessage.success('模拟运行已启动')
    startVisible.value = false
    resetSnapshot()
    currentRun.value = run
    await loadRuns()
    await loadRunDetail(run.id || currentRun.value?.id, { full: true })
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '启动模拟失败')
  } finally {
    starting.value = false
  }
}

function openAdvanceDialog() {
  advanceDialog.days = 1
  advanceVisible.value = true
}

async function advanceRun() {
  if (!currentRun.value?.id) return
  const days = Number(advanceDialog.days)
  if (!Number.isInteger(days) || days < 1 || days > 5) {
    ElMessage.warning('单次推进天数需为 1—5 的整数')
    return
  }
  advancing.value = true
  try {
    const payload = { days }
    if (currentRun.value.currentDate) payload.expectedCurrentDate = currentRun.value.currentDate
    const data = await simulationRunsApi.advanceSimulationRun(currentRun.value.id, payload)
    const result = data?.run || data || {}
    currentRun.value = { ...currentRun.value, ...result }
    if (result.stoppedForWarning) {
      ElMessage.warning(
        `推进 ${result.daysProcessed ?? days} 天时生成新预警，已提前停止，请前往预警管理处理。`,
      )
    } else {
      ElMessage.success(`已推进 ${result.daysProcessed ?? days} 天`)
    }
    advanceVisible.value = false
    await loadRunDetail(currentRun.value.id, { full: true })
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '推进模拟失败')
  } finally {
    advancing.value = false
  }
}

function openModeDialog() {
  modeForm.mode = currentRun.value?.mode === 'auto' ? 'manual' : 'auto'
  modeForm.durationDays = 10
  modeVisible.value = true
}

async function switchMode() {
  if (!currentRun.value?.id) return
  switchingMode.value = true
  try {
    const payload = { mode: modeForm.mode }
    if (modeForm.mode === 'auto') payload.days = modeForm.durationDays
    const data = await simulationRunsApi.switchSimulationRunMode(currentRun.value.id, payload)
    currentRun.value = { ...currentRun.value, ...normalizeRun(data) }
    ElMessage.success(`已切换为${modeForm.mode === 'auto' ? '自动' : '手动'}推进`)
    modeVisible.value = false
    await loadRunDetail(currentRun.value.id)
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '切换模式失败')
  } finally {
    switchingMode.value = false
  }
}

async function finishRun() {
  if (!currentRun.value?.id) return
  try {
    await ElMessageBox.confirm(
      '确定结束本次模拟运行吗？结束后将冻结结果并生成唯一报告草稿，剩余待处理预警按未处理计入，且不可恢复运行。',
      '结束模拟运行',
      { type: 'warning', confirmButtonText: '结束运行', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    const data = await simulationRunsApi.finishSimulationRun(currentRun.value.id)
    const result = data?.run || data || {}
    currentRun.value = { ...currentRun.value, ...result, status: 'completed' }
    if (data?.report || data?.reportId) {
      currentRun.value.report = data.report || { id: data.reportId }
      if (data.reportId) currentRun.value.reportId = data.reportId
    }
    ElMessage.success('模拟运行已结束，报告草稿已生成')
    await loadRunDetail(currentRun.value.id, { full: true })
    emit('completed', currentRun.value)
    emit('changed')
  } catch (error) {
    ElMessage.error(error.message || '结束运行失败')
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

function goReport() {
  if (!reportId.value) return
  router.push({ path: `/${portal.value}/reports`, query: { reportId: reportId.value } })
}

function goWarnings() {
  router.push(`/${portal.value}/warnings`)
}

const canStart = computed(
  () =>
    authStore.can('simulation:start') ||
    authStore.canAny([portal.value === 'admin' ? 'admin:sim-config' : 'user:sim-config']),
)
const canAdvance = computed(() => authStore.can('simulation:advance') || authStore.can('simulation:start'))
const canFinish = computed(() => authStore.can('simulation:finish') || authStore.can('simulation:start'))
const canReplay = computed(() => authStore.can('simulation:replay') || authStore.can('simulation:start'))

onMounted(async () => {
  await refreshAll()
})

watch(
  () => [
    props.farm?.id,
    props.farm?.activeConfigVersionId,
    props.farm?.latestVersionId,
    props.farm?.latestVersionStatus,
  ],
  (next, previous) => {
    if (!previous) return
    if (next[0] !== undefined && String(next[0]) !== String(previous[0])) {
      currentRun.value = null
      stopPolling()
      resetSnapshot()
      loadRuns()
      loadBatchesAndConfig()
      return
    }
    if (next.some((value, index) => index > 0 && value !== previous[index])) {
      loadBatchesAndConfig()
    }
  },
)

onBeforeUnmount(stopPolling)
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
</style>

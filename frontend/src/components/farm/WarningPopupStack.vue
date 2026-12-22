<template>
  <Teleport to="body">
    <div v-if="visibleWarnings.length" class="warning-popup-stack" aria-live="polite">
      <article
        v-for="warning in visibleWarnings"
        :key="warning.id"
        class="warning-popup-card"
        role="alert"
      >
        <div class="warning-popup-head">
          <span class="warning-popup-badge">自然灾害预警</span>
          <span v-if="warning.eventDate" class="warning-popup-date">
            预计 {{ warning.eventDate }} 发生
          </span>
        </div>
        <h4 class="warning-popup-title">{{ headlineOf(warning) }}{{ hazardLabel(warning.hazardType) }}</h4>
        <p v-if="locationOf(warning)" class="warning-popup-location">{{ locationOf(warning) }}</p>
        <p class="warning-popup-suggestion"><strong>建议：</strong>{{ suggestionOf(warning) }}</p>
        <div class="warning-popup-actions">
          <el-button
            type="primary"
            size="small"
            :loading="submittingId === warning.id"
            :disabled="Boolean(submittingId) && submittingId !== warning.id"
            @click="actOnWarning(warning, 'handle')"
          >
            处理预警
          </el-button>
          <el-button
            size="small"
            :disabled="Boolean(submittingId)"
            @click="actOnWarning(warning, 'unhandle')"
          >
            忽略
          </el-button>
        </div>
      </article>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as warningsApi from '@/api/warnings'
import { listOf } from '@/utils/list'
import { getSocket } from '@/utils/socket'
import { hazardLabel } from '@/utils/v2'

const props = defineProps({
  runId: { type: [Number, String], required: true },
  currentDate: { type: String, default: '' },
})
const emit = defineEmits(['changed', 'reminder'])

const SOCKET_EVENTS = ['warning:new', 'warning:repopup', 'warning:handled', 'warning:update']
const POLL_INTERVAL = 500
const HAZARD_SUGGESTIONS = {
  typhoon: '提前加固大棚与各类设施，抢收成熟作物并疏通排水，预警期间减少田间作业。',
  drought: '提前灌溉保墒，覆盖保水并关注作物需水情况，必要时调整灌溉计划。',
  heavy_rain: '疏通排水沟渠，加固棚体，抢收成熟作物并做好防涝准备。',
  heavy_snow: '加固大棚骨架，及时清除积雪，并做好保温防冻措施。',
  sandstorm: '关闭通风口、加固棚膜与覆盖物，减少田间作业并做好防风措施。',
  haze: '减少通风换气，必要时启用补光并加强环境监测。',
}
const FALLBACK_SUGGESTION = '请提前做好防灾准备，并结合实际情况采取相应措施。'

const warnings = ref([])
const dismissed = ref({})
const submittingId = ref(null)

let pollTimer = null
let fetching = false
let refreshQueued = false
let socket = null

function shiftDate(value, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''))
  if (!match) return ''
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// pending：提前 5 天首次提醒；unhandled：仅在事件前一天（eventDate - 1）再次提醒，
// 进入事件发生日及之后不再显示（后端此时也会拒绝再次处理）。
function stageOf(warning) {
  if (!warning) return ''
  if (warning.status === 'pending') {
    if (warning.eventDate && props.currentDate && props.currentDate >= warning.eventDate) return ''
    return 'pending'
  }
  if (warning.status !== 'unhandled') return ''
  if (!warning.eventDate || !props.currentDate) return ''
  const reminderDate = shiftDate(warning.eventDate, -1)
  if (!reminderDate || props.currentDate !== reminderDate) return ''
  return props.currentDate < warning.eventDate ? 'reminder' : ''
}

function headlineOf(warning) {
  return stageOf(warning) === 'reminder' ? '预警将在明天发生：' : '即将在5天后出现：'
}

// 按“预警 + 当前模拟日”记录本地忽略，避免同一天内轮询或状态流转导致卡片立即重弹。
function dismissKey(warning) {
  return `${warning.id}:${props.currentDate || ''}`
}

function suggestionOf(warning) {
  const suggestion = warning?.suggestion
  if (typeof suggestion === 'string' && suggestion.trim()) return suggestion.trim()
  if (suggestion && typeof suggestion === 'object') {
    const text = suggestion.text || suggestion.content || suggestion.description
    if (text) return String(text)
  }
  return HAZARD_SUGGESTIONS[warning?.hazardType] || FALLBACK_SUGGESTION
}

function locationOf(warning) {
  return [warning?.regionName, warning?.batchName].filter(Boolean).join(' · ')
}

const visibleWarnings = computed(() =>
  warnings.value.filter((warning) => {
    if (!warning || warning.warningType !== 'natural_hazard') return false
    if (!stageOf(warning)) return false
    return !dismissed.value[dismissKey(warning)]
  }),
)
const reminderWarnings = computed(() =>
  visibleWarnings.value.filter((warning) => stageOf(warning) === 'reminder'),
)
const reminderKey = computed(() =>
  reminderWarnings.value
    .map((warning) => Number(warning.id) || 0)
    .sort((a, b) => a - b)
    .join('|'),
)

async function fetchWarnings() {
  if (!props.runId) return
  if (fetching) {
    refreshQueued = true
    return
  }
  fetching = true
  const requestedRunId = props.runId
  try {
    const data = await warningsApi.listWarnings({
      runId: requestedRunId,
      warningType: 'natural_hazard',
      page: 1,
      pageSize: 200,
    })
    if (requestedRunId !== props.runId) return
    warnings.value = listOf(data).filter((warning) => warning?.warningType === 'natural_hazard')
  } catch {
    // 轮询或推送刷新失败时保留上一次列表，下一轮继续尝试。
  } finally {
    fetching = false
    if (refreshQueued) {
      refreshQueued = false
      fetchWarnings()
    }
  }
}

function handleSocketEvent() {
  fetchWarnings()
}

function bindSocket() {
  socket = getSocket()
  if (!socket) return
  SOCKET_EVENTS.forEach((event) => socket.on(event, handleSocketEvent))
}

function unbindSocket() {
  if (!socket) return
  SOCKET_EVENTS.forEach((event) => socket.off(event, handleSocketEvent))
  socket = null
}

async function actOnWarning(warning, decision) {
  if (!warning?.id || submittingId.value) return
  const key = dismissKey(warning)
  dismissed.value = { ...dismissed.value, [key]: true }
  submittingId.value = warning.id
  try {
    if (decision === 'handle') {
      await warningsApi.handleWarning(warning.id, {
        decision: 'handle',
        action: '已按预警建议处理',
      })
    } else {
      await warningsApi.handleWarning(warning.id, {
        decision: 'unhandle',
        reason: '用户选择忽略',
      })
    }
    ElMessage.success(decision === 'handle' ? '已处理预警' : '已忽略预警')
    await fetchWarnings()
    emit('changed')
  } catch (error) {
    // 操作失败时恢复卡片，避免用户误以为已经处理。
    if (key) {
      const next = { ...dismissed.value }
      delete next[key]
      dismissed.value = next
    }
    ElMessage.error(error.message || '预警处理失败')
  } finally {
    submittingId.value = null
  }
}

watch(
  () => props.runId,
  (next) => {
    dismissed.value = {}
    warnings.value = []
    if (next) fetchWarnings()
  },
)

watch(
  () => props.currentDate,
  () => {
    fetchWarnings()
  },
)
watch(
  reminderKey,
  (next, previous) => {
    if (next && next !== previous) emit('reminder', reminderWarnings.value)
  },
  { immediate: true },
)

onMounted(() => {
  fetchWarnings()
  pollTimer = setInterval(fetchWarnings, POLL_INTERVAL)
  bindSocket()
})

onBeforeUnmount(() => {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  unbindSocket()
})
</script>

<style scoped>
.warning-popup-stack {
  position: fixed;
  left: 20px;
  bottom: 20px;
  z-index: 1900;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(380px, calc(100vw - 32px));
  max-height: calc(100vh - 40px);
  overflow-y: auto;
}

.warning-popup-card {
  padding: 14px 16px;
  border: 1px solid #dce9df;
  border-left: 4px solid #d9822b;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 8px 24px rgba(32, 68, 52, 0.16);
}

.warning-popup-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.warning-popup-badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: #fff4e6;
  color: #b5651d;
  font-size: 12px;
  line-height: 1.7;
}

.warning-popup-date {
  color: #93a49a;
  font-size: 12px;
}

.warning-popup-title {
  margin: 10px 0 6px;
  color: #204434;
  font-size: 15px;
  line-height: 1.5;
}

.warning-popup-location {
  margin: 0 0 6px;
  color: #7a8d81;
  font-size: 12px;
  line-height: 1.6;
}

.warning-popup-suggestion {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f7faf7;
  color: #5d7366;
  font-size: 12px;
  line-height: 1.7;
}

.warning-popup-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

@media (max-width: 480px) {
  .warning-popup-stack {
    left: 12px;
    bottom: 12px;
    width: calc(100vw - 24px);
  }
}
</style>

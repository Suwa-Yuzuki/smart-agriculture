<template>
  <div class="page-stack">
    <div class="count-grid">
      <button
        v-for="card in countCards"
        :key="card.type"
        type="button"
        class="count-card"
        :class="{ active: pendingFilterActive(card.type) }"
        @click="focusPending(card.type)"
      >
        <span>{{ card.label }}</span>
        <strong>{{ productCounts[card.type] ?? 0 }}</strong>
        <small>待审批</small>
      </button>
    </div>

    <FilterPanel title="审批筛选" :filters="filters">
      <div class="toolbar-left">
        <el-select
          v-model="filters.requestType"
          clearable
          placeholder="审批类型"
          class="filter-select"
        >
          <el-option
            v-for="option in APPROVAL_TYPE_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select v-model="filters.status" clearable placeholder="审批状态" class="filter-select">
          <el-option
            v-for="option in APPROVAL_REVIEW_STATUS_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-select
          v-model="filters.farmId"
          clearable
          filterable
          placeholder="农场"
          class="filter-select wide"
        >
          <el-option v-for="farm in farmOptions" :key="farm.id" :label="farm.name" :value="farm.id" />
        </el-select>
        <el-select
          v-model="filters.submittedBy"
          clearable
          filterable
          placeholder="申请人"
          class="filter-select wide"
        >
          <el-option
            v-for="user in userOptions"
            :key="user.id"
            :label="`${user.name}（${user.username}）`"
            :value="user.id"
          />
        </el-select>
        <el-date-picker
          v-model="filters.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          format="YYYY-MM-DD"
          range-separator="至"
          start-placeholder="提交开始日期"
          end-placeholder="提交结束日期"
          unlink-panels
          class="date-range"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>
    </FilterPanel>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>审批记录</strong>
          <small>
            农场申请与模拟审批可直接通过/驳回；报告审核涉及采收冲突处理，请前往“模拟报告审核”页处理。驳回/作废必须填写原因。
          </small>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 条</el-tag>
      </div>

      <el-table scrollbar-always-on v-loading="loading" :data="approvals" stripe empty-text="暂无审批记录">
        <el-table-column label="审批类型" width="110">
          <template #default="{ row }">
            <el-tag :type="approvalTypeTag(row.requestType)" size="small">
              {{ approvalTypeLabel(row.requestType) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="目标对象" min-width="170">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ targetName(row) }}</strong>
              <small>#{{ row.targetId ?? '-' }} · {{ targetTypeLabel(row.targetType) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="农场" min-width="130">
          <template #default="{ row }">{{ farmNameOf(row) }}</template>
        </el-table-column>
        <el-table-column label="申请人 / 提交时间" min-width="155">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ submitterName(row) }}</span>
              <small>{{ formatDateTimeShort(row.submittedAt) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="92">
          <template #default="{ row }">
            <el-tag :type="approvalReviewStatusTag(row.status)" size="small">
              {{ approvalReviewStatusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="审核人 / 审核时间" min-width="155">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ reviewerName(row) }}</span>
              <small>{{ formatDateTimeShort(row.reviewedAt) }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="审核意见" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.comment || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" @click="openDetail(row)">详情</el-button>
              <template v-if="row.status === 'pending'">
                <el-button
                  v-if="row.requestType === 'report_review'"
                  link
                  type="primary"
                  @click="goReportReview(row)"
                >
                  报告审核
                </el-button>
                <el-button
                  v-else-if="canReview"
                  link
                  type="primary"
                  @click="openReview(row)"
                >
                  审核
                </el-button>
              </template>
            </div>
          </template>
        </el-table-column>
      </el-table>

      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[10, 20, 50]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="loadApprovals"
        />
      </div>
    </el-card>

    <el-drawer v-model="detailVisible" title="审批详情" size="620px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detail">
          <div class="detail-head">
            <div>
              <span class="eyebrow">审批记录 #{{ detail.id }}</span>
              <h3>{{ approvalTypeLabel(detail.requestType) }} · {{ targetName(detail) }}</h3>
              <p>
                农场：{{ farmNameOf(detail) }} · 申请人：{{ submitterName(detail) }}
              </p>
            </div>
            <el-tag :type="approvalReviewStatusTag(detail.status)" effect="plain">
              {{ approvalReviewStatusLabel(detail.status) }}
            </el-tag>
          </div>

          <el-descriptions :column="2" border size="small" class="detail-desc">
            <el-descriptions-item label="目标类型">
              {{ targetTypeLabel(detail.targetType) }}
            </el-descriptions-item>
            <el-descriptions-item label="目标ID">{{ detail.targetId ?? '-' }}</el-descriptions-item>
            <el-descriptions-item label="提交人">
              {{ submitterName(detail) }}
            </el-descriptions-item>
            <el-descriptions-item label="提交时间">
              {{ formatDateTimeShort(detail.submittedAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核人">
              {{ reviewerName(detail) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核时间">
              {{ formatDateTimeShort(detail.reviewedAt) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核意见" :span="2">
              {{ detail.comment || '-' }}
            </el-descriptions-item>
          </el-descriptions>

          <template v-if="detailTarget">
            <div class="section-title">目标对象摘要</div>
            <el-descriptions :column="2" border size="small">
              <el-descriptions-item
                v-for="entry in detailTargetRows"
                :key="entry.label"
                :label="entry.label"
                :span="entry.span || 1"
              >
                {{ entry.value }}
              </el-descriptions-item>
            </el-descriptions>
          </template>

          <template v-if="detail.requestType === 'simulation_approval' && simulationPlanRegions.length">
            <div class="section-title">区域与种植方式</div>
            <el-table :data="simulationPlanRegions" size="small" border>
              <el-table-column label="区域" min-width="130" prop="displayName" />
              <el-table-column label="作物" min-width="100">
                <template #default="{ row }">
                  {{ row.cropName || '-' }}
                </template>
              </el-table-column>
              <el-table-column label="面积（亩）" width="90">
                <template #default="{ row }">{{ formatNumber(row.area) }}</template>
              </el-table-column>
              <el-table-column label="种植方式" width="140">
                <template #default="{ row }">
                  {{ row.plantingMethodLabel || plantingMethodLabel(row.plantingMethod) }}
                </template>
              </el-table-column>
            </el-table>
          </template>

          <template v-if="detailHistory.length > 0">
            <div class="section-title">历史审核记录</div>
            <el-timeline>
              <el-timeline-item
                v-for="item in detailHistory"
                :key="item.id || `${item.createdAt}-${item.status}`"
                :timestamp="formatDateTimeShort(item.reviewedAt || item.submittedAt || item.createdAt)"
                placement="top"
              >
                <div class="cell-stack">
                  <span>
                    <el-tag :type="approvalReviewStatusTag(item.status)" size="small">
                      {{ approvalReviewStatusLabel(item.status) }}
                    </el-tag>
                    {{ reviewerName(item) }}
                  </span>
                  <small>{{ item.comment || '无意见' }}</small>
                </div>
              </el-timeline-item>
            </el-timeline>
          </template>

          <div v-if="detail.status === 'pending'" class="detail-actions">
            <el-button
              v-if="detail.requestType === 'report_review'"
              type="primary"
              @click="goReportReview(detail)"
            >
              前往报告审核页处理
            </el-button>
            <el-button v-else-if="canReview" type="primary" @click="openReview(detail)">
              审核
            </el-button>
          </div>
        </template>
      </div>
    </el-drawer>

    <el-dialog v-model="reviewVisible" title="审批处理" width="560px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="审批对象">
          <el-input :model-value="reviewTarget ? `${approvalTypeLabel(reviewTarget.requestType)} · ${targetName(reviewTarget)}` : ''" disabled />
        </el-form-item>
        <el-form-item label="审核结论">
          <el-radio-group v-model="reviewForm.decision">
            <el-radio-button value="approve">通过</el-radio-button>
            <el-radio-button value="reject">驳回</el-radio-button>
          </el-radio-group>
          <p class="field-hint">
            {{
              reviewTarget?.requestType === 'simulation_approval'
                ? '通过后该农场的模拟前置审批生效，可开始时间模拟；驳回后调整区域种植方式后可重新提交。'
                : '通过后农场可新增区域、批次并开始模拟；驳回后申请人修改后可重新提交。'
            }}
          </p>
        </el-form-item>
        <el-form-item :label="reviewForm.decision === 'reject' ? '驳回原因（必填）' : '审核意见（选填）'">
          <el-input
            v-model="reviewForm.comment"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit
            :placeholder="reviewForm.decision === 'reject' ? '请填写驳回原因，将通知申请人' : '选填'"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button type="primary" :loading="reviewing" @click="submitReview">提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import FilterPanel from '@/components/FilterPanel.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as approvalsApi from '@/api/approvals'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { formatNumber, listOf, pageOf, pick } from '@/utils/list'
import { loadFarmOptions, loadUserOptions } from '@/utils/options'
import {
  APPROVAL_REVIEW_STATUS_OPTIONS,
  APPROVAL_TYPE_OPTIONS,
  approvalReviewStatusLabel,
  approvalReviewStatusTag,
  approvalTypeLabel,
  approvalTypeTag,
  approvalStatusLabel,
  plantingMethodLabel,
  reportStatusLabel,
} from '@/utils/v2'
import { getSocket } from '@/utils/socket'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const loading = ref(false)
const approvals = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  requestType: '',
  status: '',
  farmId: null,
  submittedBy: null,
  dateRange: null,
})
const farmOptions = ref([])
const userOptions = ref([])
const productCounts = reactive({ farm_application: 0, simulation_approval: 0, report_review: 0 })
let countsFromList = false

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)
const reviewVisible = ref(false)
const reviewing = ref(false)
const reviewTarget = ref(null)
const reviewForm = reactive({ decision: 'approve', comment: '' })

let socket = null
let reloadTimer = null

const canReview = computed(
  () => authStore.can('approval:review') || authStore.can('admin:approvals'),
)

const countCards = [
  { type: 'farm_application', label: '农场申请' },
  { type: 'simulation_approval', label: '模拟审批' },
  { type: 'report_review', label: '报告审核' },
]

function applyPendingCounts(counts, data) {
  if (!counts || typeof counts !== 'object') return false
  const byType = counts.pendingRequestByType || counts.pendingByType || counts
  let applied = false
  countCards.forEach((card) => {
    let value =
      byType[card.type] ??
      counts[card.type] ??
      counts[`pending_${card.type}`] ??
      counts[`pending${card.type}`]
    if (
      (value === undefined || value === null) &&
      card.type === 'simulation_approval'
    ) {
      value =
        counts.pendingSimulationApprovalCount ??
        data?.pendingSimulationApprovalCount ??
        data?.approvals?.pendingSimulationApprovalCount
    }
    if (value !== undefined && value !== null) {
      productCounts[card.type] = Number(value) || 0
      applied = true
    }
  })
  return applied
}

const detailTarget = computed(() => {
  const raw = detail.value
  if (!raw) return null
  return raw.target || raw.targetSummary || raw.targetObject || raw.summary || null
})

const detailTargetRows = computed(() => {
  const target = detailTarget.value
  if (!target || typeof target !== 'object') return []
  const rows = []
  const push = (label, value, span = 1) => {
    if (value === undefined || value === null || value === '') return
    rows.push({ label, value, span })
  }
  if (detail.value?.requestType === 'farm_application') {
    push('农场名称', target.name || target.farmName)
    push('审批状态', approvalStatusLabel(target.approvalStatus), 1)
    push('总面积（亩）', target.totalArea !== undefined ? formatNumber(target.totalArea) : undefined)
    push('负责人', target.ownerName || target.ownerRealName || target.ownerUserId)
    push('气候场景', target.climateName || target.climateLocationName)
    push('状态', target.status === 'disabled' ? '停用' : target.status === 'active' ? '启用' : target.status)
    push('简介', target.description, 2)
  } else if (detail.value?.requestType === 'simulation_approval') {
    push('农场名称', target.farmName || target.name || farmNameOf(detail.value))
    push('农场状态', target.status === 'disabled' ? '停用' : target.status === 'active' ? '启用' : target.status)
    push('总面积（亩）', target.totalArea !== undefined ? formatNumber(target.totalArea) : undefined)
    push('负责人', target.ownerName || target.ownerRealName || target.ownerUserId)
    push('气候场景', target.climateName || target.climateLocationName)
    push('区域', target.regionDisplayName || target.regionName)
    push('种植方式', target.plantingMethod ? plantingMethodLabel(target.plantingMethod) : undefined)
    push('区域数', target.regionCount ?? target.regionsCount ?? target.regions?.length)
    push('提交时间', target.submittedAt ? formatDateTimeShort(target.submittedAt) : undefined)
    push('说明', target.description || target.reviewComment, 2)
  } else if (detail.value?.requestType === 'report_review') {
    push('报告编号', target.reportNo)
    push('报告状态', reportStatusLabel(target.status))
    push('农场', target.farmName || detail.value?.farmName)
    push('预计总产量（kg）', target.totalExpectedYield !== undefined ? formatNumber(target.totalExpectedYield) : undefined)
    push('调整总产量（kg）', target.totalAdjustedYield !== undefined ? formatNumber(target.totalAdjustedYield) : undefined)
    push('运行编号', target.runId)
    push('批次风险', pick(target, ['batchRiskSummary', 'riskSummary']))
    push('摘要', target.summary, 2)
  } else {
    Object.entries(target)
      .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
      .slice(0, 12)
      .forEach(([key, value]) => push(key, String(value)))
  }
  return rows
})

const simulationPlanRegions = computed(() => {
  const target = detailTarget.value
  return listOf(target?.regions || detail.value?.regions)
})

const detailHistory = computed(() => {
  const raw = detail.value
  if (!raw) return []
  return listOf(raw.history || raw.approvalHistory || raw.records || raw.approvals)
})

function targetTypeLabel(type) {
  if (type === 'farm') return '农场'
  if (type === 'farm_config_version') return '唯一配置'
  if (type === 'simulation_report') return '模拟报告'
  if (type === 'simulation' || type === 'simulation_run') return '模拟运行'
  return type || '-'
}

function farmNameOf(row) {
  return (
    row?.farm?.name ||
    row?.farmName ||
    row?.target?.farmName ||
    (['farm_application', 'simulation_approval'].includes(row?.requestType)
      ? row?.target?.name
      : '') ||
    '-'
  )
}

function submitterName(row) {
  const user = row?.submittedByUser
  return (
    row?.submittedByName ||
    user?.realName ||
    user?.username ||
    row?.submitterName ||
    (row?.submittedBy ? `用户#${row.submittedBy}` : '-')
  )
}

function reviewerName(row) {
  const user = row?.reviewedByUser
  return (
    row?.reviewedByName ||
    row?.reviewerName ||
    user?.realName ||
    user?.username ||
    (row?.reviewedBy ? `用户#${row.reviewedBy}` : '-')
  )
}

function targetName(row) {
  if (!row) return '-'
  const type = row.requestType
  const target = row.target || {}
  if (type === 'farm_application') {
    return target.name || row.targetName || farmNameOf(row) || `农场#${row.targetId ?? '-'}`
  }
  if (type === 'simulation_approval') {
    const farmName = target.farmName || target.name || farmNameOf(row)
    return farmName && farmName !== '-' ? farmName : `农场#${row.targetId ?? '-'}`
  }
  if (type === 'report_review') {
    return target.reportNo || row.targetName || row.reportNo || `报告#${row.targetId ?? '-'}`
  }
  return row.targetName || `${row.targetType || '对象'}#${row.targetId ?? '-'}`
}

function pendingFilterActive(type) {
  return filters.requestType === type && filters.status === 'pending'
}

async function loadApprovals() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.requestType) params.requestType = filters.requestType
    if (filters.status) params.status = filters.status
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.submittedBy) params.submittedBy = filters.submittedBy
    if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
      params.startDate = filters.dateRange[0]
      params.endDate = filters.dateRange[1]
    }
    const data = await approvalsApi.listApprovals(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    approvals.value = page.list
    total.value = page.total
    const counts = data?.counts || data?.pendingCounts || data?.stats
    countsFromList = applyPendingCounts(counts, data)
  } catch (error) {
    ElMessage.error(error.message || '加载审批列表失败')
  } finally {
    loading.value = false
  }
}

async function loadPendingCounts() {
  if (countsFromList) return
  try {
    const results = await Promise.all(
      countCards.map((card) =>
        approvalsApi
          .listApprovals({ requestType: card.type, status: 'pending', page: 1, pageSize: 1 })
          .then((data) => ({ type: card.type, total: Number(data?.total ?? listOf(data).length ?? 0) }))
          .catch(() => ({ type: card.type, total: 0 })),
      ),
    )
    results.forEach((item) => {
      productCounts[item.type] = item.total
    })
  } catch {
    // 统计失败不影响审批列表展示。
  }
}

async function refreshApprovalsAndCounts() {
  await loadApprovals()
  if (!countsFromList) await loadPendingCounts()
}

async function loadOptions() {
  const [farms, users] = await Promise.all([
    loadFarmOptions().catch(() => []),
    loadUserOptions({ includeAdmin: true }).catch(() => []),
  ])
  farmOptions.value = farms
  userOptions.value = users
}

function handleSearch() {
  pagination.page = 1
  loadApprovals()
}

function handleReset() {
  Object.assign(filters, {
    requestType: '',
    status: '',
    farmId: null,
    submittedBy: null,
    dateRange: null,
  })
  pagination.page = 1
  loadApprovals()
}

function handleSizeChange() {
  pagination.page = 1
  loadApprovals()
}

function focusPending(type) {
  if (pendingFilterActive(type)) {
    filters.requestType = ''
    filters.status = ''
  } else {
    filters.requestType = type
    filters.status = 'pending'
  }
  pagination.page = 1
  loadApprovals()
}

async function loadDetail(id) {
  detailLoading.value = true
  try {
    const data = await approvalsApi.getApproval(id)
    detail.value = data?.approval || data?.request || data || null
  } catch (error) {
    ElMessage.error(error.message || '加载审批详情失败')
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

async function openDetail(row) {
  detail.value = row
  detailVisible.value = true
  await loadDetail(row.id)
}

function openReview(row) {
  reviewTarget.value = row
  reviewForm.decision = 'approve'
  reviewForm.comment = ''
  reviewVisible.value = true
}

async function submitReview() {
  if (!reviewTarget.value) return
  if (reviewForm.decision === 'reject' && !reviewForm.comment.trim()) {
    ElMessage.warning('驳回必须填写原因')
    return
  }
  reviewing.value = true
  try {
    await approvalsApi.reviewApproval(reviewTarget.value.id, {
      decision: reviewForm.decision,
      comment: reviewForm.comment.trim(),
    })
    ElMessage.success(reviewForm.decision === 'approve' ? '审批已通过' : '审批已驳回')
    reviewVisible.value = false
    await refreshApprovalsAndCounts()
    if (detailVisible.value && detail.value?.id === reviewTarget.value.id) {
      await loadDetail(reviewTarget.value.id)
    }
  } catch (error) {
    ElMessage.error(error.message || '审核失败，请稍后重试')
  } finally {
    reviewing.value = false
  }
}

function goReportReview(row) {
  if (!row?.targetId) {
    ElMessage.warning('该审批未关联报告')
    return
  }
  router.push({ path: '/admin/reports', query: { reportId: row.targetId, action: 'review' } })
}

function scheduleRealtimeRefresh() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    refreshApprovalsAndCounts()
  }, 400)
}

onMounted(async () => {
  if (route.query.type) filters.requestType = String(route.query.type)
  if (route.query.status) filters.status = String(route.query.status)
  await Promise.all([refreshApprovalsAndCounts(), loadOptions()])
  socket = getSocket()
  if (socket) {
    socket.on('approval:update', scheduleRealtimeRefresh)
    socket.on('connect', scheduleRealtimeRefresh)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('approval:update', scheduleRealtimeRefresh)
    socket.off('connect', scheduleRealtimeRefresh)
  }
})
</script>

<style scoped>
.page-stack {
  display: grid;
  gap: 16px;
}

.count-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.count-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 16px 18px;
  border: 1px solid #e6eee8;
  border-radius: 14px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.count-card:hover,
.count-card.active {
  border-color: #9ec7ae;
  box-shadow: 0 6px 18px rgba(38, 79, 56, 0.08);
}

.count-card span {
  color: #6d8275;
  font-size: 13px;
}

.count-card strong {
  color: #284c39;
  font-size: 28px;
  line-height: 1.1;
}

.count-card small {
  color: #93a299;
  font-size: 12px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.filter-select {
  width: 125px;
}

.filter-select.wide {
  width: 170px;
}

.date-range {
  width: 250px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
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

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack strong,
.cell-stack span {
  color: #274836;
  font-size: 13px;
}

.cell-stack small {
  color: #91a197;
  font-size: 12px;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.detail-body {
  min-height: 220px;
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
  font-size: 19px;
}

.detail-head p {
  margin: 0;
  color: #6d8275;
  font-size: 13px;
}

.detail-desc {
  margin-top: 14px;
}

.section-title {
  margin: 18px 0 10px;
  color: #284b39;
  font-size: 14px;
  font-weight: 600;
}

.detail-actions {
  margin-top: 18px;
}

.field-hint {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 900px) {
  .count-grid {
    grid-template-columns: 1fr;
  }

  .filter-select,
  .filter-select.wide,
  .date-range {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }
}
</style>

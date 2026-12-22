<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="农事记录" name="farming">
          <details class="record-filters" open>
            <summary>筛选记录</summary>
            <div class="toolbar-left">
              <el-select
                v-model="farmingFilters.farmId"
                clearable
                filterable
                placeholder="农场"
                class="filter-select"
              >
                <el-option
                  v-for="farm in farmOptions"
                  :key="farm.id"
                  :label="farm.name"
                  :value="farm.id"
                />
              </el-select>
              <el-input
                v-model="farmingFilters.keyword"
                clearable
                placeholder="内容 / 物料关键字"
                class="keyword-input"
                @keyup.enter="searchFarming"
              >
                <template #prefix
                  ><el-icon><Search /></el-icon
                ></template>
              </el-input>
              <el-select
                v-model="farmingFilters.batchId"
                clearable
                filterable
                placeholder="种植批次"
                class="batch-select"
              >
                <el-option
                  v-for="batch in batchOptions"
                  :key="batch.id"
                  :label="batchLabel(batch)"
                  :value="batch.id"
                />
              </el-select>
              <el-select
                v-model="farmingFilters.operationType"
                clearable
                placeholder="农事类型"
                class="filter-select"
              >
                <el-option
                  v-for="option in FARMING_OPERATION_OPTIONS"
                  :key="option.value"
                  :label="option.label"
                  :value="option.value"
                />
              </el-select>
              <el-select
                v-model="farmingFilters.status"
                clearable
                placeholder="状态"
                class="filter-select"
              >
                <el-option
                  v-for="option in FARMING_STATUS_OPTIONS"
                  :key="option.value"
                  :label="option.label"
                  :value="option.value"
                />
              </el-select>
              <el-select
                v-model="farmingFilters.operatorUserId"
                clearable
                filterable
                placeholder="作业人"
                class="filter-select"
              >
                <el-option
                  v-for="user in userOptions"
                  :key="user.id"
                  :label="`${user.name}（${user.username}）`"
                  :value="user.id"
                />
              </el-select>
              <el-date-picker
                v-model="farmingFilters.dateRange"
                type="daterange"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                range-separator="至"
                start-placeholder="作业开始日期"
                end-placeholder="作业结束日期"
                unlink-panels
                class="date-range"
              />
              <el-button type="primary" @click="searchFarming">查询</el-button>
              <el-button @click="resetFarming">重置</el-button>
            </div>
          </details>

          <el-table
            scrollbar-always-on
            v-loading="farmingLoading"
            :data="farmingRecords"
            stripe
            empty-text="暂无农事记录"
          >
            <el-table-column label="作业日期" width="120">
              <template #default="{ row }">{{ farmingDate(row) }}</template>
            </el-table-column>
            <el-table-column label="种植批次" min-width="170">
              <template #default="{ row }">
                <div class="cell-stack">
                  <strong>{{ row.batchNo || row.batch?.batchNo || '-' }}</strong>
                  <small>{{ row.batchName || row.batch?.batchName || row.cropName || '' }}</small>
                  <el-tag
                    v-if="row.sourceType === 'simulation'"
                    type="success"
                    size="small"
                    effect="plain"
                    class="source-tag"
                  >
                    模拟自动填报
                  </el-tag>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="110" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="openFarmingDetail(row)">
                  查看详情
                </el-button>
              </template>
            </el-table-column>
          </el-table>

          <div class="pagination-bar">
            <el-pagination
              v-model:current-page="farmingPagination.page"
              v-model:page-size="farmingPagination.pageSize"
              :page-sizes="[10, 20, 50]"
              :total="farmingTotal"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleFarmingSizeChange"
              @current-change="loadFarming"
            />
          </div>
          <p class="page-tip">
            新增农事记录入口位于农场详情的区域卡片操作栏；列表按“作业日期 +
            种植批次”摘要展示，点击“查看详情”可查看并编辑完整记录。模拟推进到文档B作业日时自动填报的记录会标记为“模拟自动填报”。本页不提供新增按钮。
          </p>
        </el-tab-pane>

        <el-tab-pane label="采收记录" name="harvest">
          <details class="record-filters" open>
            <summary>筛选记录</summary>
            <div class="toolbar-left">
              <el-select
                v-model="harvestFilters.farmId"
                clearable
                filterable
                placeholder="农场"
                class="filter-select"
              >
                <el-option
                  v-for="farm in farmOptions"
                  :key="farm.id"
                  :label="farm.name"
                  :value="farm.id"
                />
              </el-select>
              <el-select
                v-model="harvestFilters.batchId"
                clearable
                filterable
                placeholder="种植批次"
                class="batch-select"
              >
                <el-option
                  v-for="batch in batchOptions"
                  :key="batch.id"
                  :label="batchLabel(batch)"
                  :value="batch.id"
                />
              </el-select>
              <el-select
                v-model="harvestFilters.source"
                clearable
                placeholder="采收来源"
                class="filter-select"
              >
                <el-option
                  v-for="option in HARVEST_SOURCE_OPTIONS"
                  :key="option.value"
                  :label="option.label"
                  :value="option.value"
                />
              </el-select>
              <el-date-picker
                v-model="harvestFilters.dateRange"
                type="daterange"
                value-format="YYYY-MM-DD"
                format="YYYY-MM-DD"
                range-separator="至"
                start-placeholder="采收开始日期"
                end-placeholder="采收结束日期"
                unlink-panels
                class="date-range"
              />
              <el-button type="primary" @click="searchHarvest">查询</el-button>
              <el-button @click="resetHarvest">重置</el-button>
            </div>
          </details>

          <el-table
            scrollbar-always-on
            v-loading="harvestLoading"
            :data="harvestRecords"
            stripe
            empty-text="暂无采收记录"
          >
            <el-table-column label="采收日期" width="108">
              <template #default="{ row }">{{ row.harvestDate || '-' }}</template>
            </el-table-column>
            <el-table-column label="种植批次" min-width="170">
              <template #default="{ row }">
                <div class="cell-stack">
                  <strong>{{ row.batchNo || row.batch?.batchNo || '-' }}</strong>
                  <small>{{ row.batchName || row.batch?.batchName || row.farmName || '' }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="采收面积（亩）" width="120">
              <template #default="{ row }">{{ formatNumber(row.harvestArea) }}</template>
            </el-table-column>
            <el-table-column label="产量（kg）" width="110">
              <template #default="{ row }">{{ formatNumber(row.yield) }}</template>
            </el-table-column>
            <el-table-column label="采收人" width="105">
              <template #default="{ row }">{{
                row.harvesterName || row.harvesterRealName || '-'
              }}</template>
            </el-table-column>
            <el-table-column label="来源" width="105">
              <template #default="{ row }">
                <el-tag :type="harvestSourceTag(row.source)" size="small">
                  {{ harvestSourceLabel(row.source) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="关联报告 / 运行" min-width="140">
              <template #default="{ row }">
                <div class="cell-stack">
                  <span>{{ row.reportNo || '-' }}</span>
                  <small v-if="row.simulationRunId">运行 #{{ row.simulationRunId }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="备注" min-width="130" show-overflow-tooltip>
              <template #default="{ row }">{{ row.remark || '-' }}</template>
            </el-table-column>
            <el-table-column label="操作" width="130" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <template v-if="row.source !== 'simulation'">
                    <el-button
                      v-if="canManageHarvest"
                      link
                      type="primary"
                      @click="editHarvest(row)"
                    >
                      编辑
                    </el-button>
                    <el-button
                      v-if="canManageHarvest"
                      link
                      type="danger"
                      @click="deleteHarvest(row)"
                    >
                      删除
                    </el-button>
                  </template>
                  <el-tooltip
                    v-else
                    content="自动采收记录由报告审核通过时生成/更新，不允许直接编辑或删除"
                    placement="top"
                  >
                    <span class="muted">只读</span>
                  </el-tooltip>
                </div>
              </template>
            </el-table-column>
          </el-table>

          <div class="pagination-bar">
            <el-pagination
              v-model:current-page="harvestPagination.page"
              v-model:page-size="harvestPagination.pageSize"
              :page-sizes="[10, 20, 50]"
              :total="harvestTotal"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleHarvestSizeChange"
              @current-change="loadHarvest"
            />
          </div>
          <p class="page-tip">
            登记人工采收入口位于农场详情的区域卡片操作栏；模拟自动采收记录仅由报告审核通过时生成，本页只读展示，不提供新增按钮。
          </p>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <FarmingRecordDialog
      v-model="farmingDialogVisible"
      :record="editingFarming"
      :portal="portal"
      @saved="handleFarmingSaved"
    />
    <HarvestRecordDialog
      v-model="harvestDialogVisible"
      :record="editingHarvest"
      @saved="loadHarvest"
    />

    <el-dialog v-model="farmingDetailVisible" title="农事记录详情" width="720px" destroy-on-close>
      <template v-if="farmingDetail">
        <div class="record-head">
          <div class="cell-stack">
            <strong>
              {{ farmingDate(farmingDetail) }} ·
              {{ farmingDetail.batchNo || farmingDetail.batch?.batchNo || '-' }}
            </strong>
            <small>
              {{ farmingDetail.batchName || farmingDetail.batch?.batchName || '未命名批次' }}
              <template v-if="farmingDetail.farmName"> · {{ farmingDetail.farmName }}</template>
              <template v-if="farmingDetail.regionDisplayName || farmingDetail.regionName">
                / {{ farmingDetail.regionDisplayName || farmingDetail.regionName }}
              </template>
            </small>
          </div>
          <div class="record-tags">
            <el-tag :type="farmingStatusTag(farmingDetail.status)" size="small">
              {{ farmingStatusLabel(farmingDetail.status) }}
            </el-tag>
            <el-tag :type="farmingSourceTag(farmingDetail)" size="small" effect="plain">
              {{ farmingSourceLabel(farmingDetail) }}
            </el-tag>
          </div>
        </div>
        <div class="record-grid">
          <div>
            <span>农事类型</span>
            <strong>
              {{ farmingOperationLabel(farmingDetail.operationType || farmingDetail.type) }}
            </strong>
          </div>
          <div>
            <span>作业人</span>
            <strong>{{ operatorNames(farmingDetail) }}</strong>
          </div>
          <div class="span-2">
            <span>作业内容</span>
            <strong>{{ farmingDetail.content || '-' }}</strong>
          </div>
          <div>
            <span>物料</span>
            <strong>{{ farmingDetail.material || '未填物料' }}</strong>
          </div>
          <div>
            <span>物料用量</span>
            <strong>{{ amountText(farmingDetail) }}</strong>
          </div>
          <div class="span-2">
            <span>备注</span>
            <strong>{{ farmingDetail.remark || '-' }}</strong>
          </div>
        </div>
        <p class="detail-tip">
          来源为“模拟自动填报”的记录由时间模拟按文档B作业日自动生成；编辑或删除会同步影响批次追溯。
        </p>
      </template>
      <template #footer>
        <div class="dialog-footer">
          <div>
            <el-button
              v-if="canManageFarming"
              type="primary"
              plain
              @click="editFarming(farmingDetail)"
            >
              编辑
            </el-button>
            <el-button
              v-if="canManageFarming"
              type="danger"
              plain
              @click="deleteFarming(farmingDetail)"
            >
              删除
            </el-button>
          </div>
          <el-button @click="farmingDetailVisible = false">关闭</el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import * as farmingRecordsApi from '@/api/farmingRecords'
import * as harvestRecordsApi from '@/api/harvestRecords'
import FarmingRecordDialog from '@/components/farming/FarmingRecordDialog.vue'
import HarvestRecordDialog from '@/components/farming/HarvestRecordDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, pageOf } from '@/utils/list'
import { loadBatchOptions, loadFarmOptions, loadUserOptions } from '@/utils/options'
import {
  FARMING_OPERATION_OPTIONS,
  FARMING_STATUS_OPTIONS,
  HARVEST_SOURCE_OPTIONS,
  farmingOperationLabel,
  farmingSourceLabel,
  farmingSourceTag,
  farmingStatusLabel,
  farmingStatusTag,
  harvestSourceLabel,
  harvestSourceTag,
} from '@/utils/v2'

const route = useRoute()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() => (isAdmin.value ? 'admin:farming' : 'user:farming'))

const activeTab = ref('farming')
const batchOptions = ref([])
const userOptions = ref([])
const farmOptions = ref([])

const farmingLoading = ref(false)
const farmingRecords = ref([])
const farmingTotal = ref(0)
const farmingPagination = reactive({ page: 1, pageSize: 10 })
const farmingFilters = reactive({
  keyword: '',
  farmId: null,
  batchId: null,
  operationType: '',
  status: '',
  operatorUserId: null,
  dateRange: null,
})
const farmingDialogVisible = ref(false)
const editingFarming = ref(null)
const farmingDetailVisible = ref(false)
const farmingDetail = ref(null)

const harvestLoading = ref(false)
const harvestRecords = ref([])
const harvestTotal = ref(0)
const harvestPagination = reactive({ page: 1, pageSize: 10 })
const harvestFilters = reactive({ farmId: null, batchId: null, source: '', dateRange: null })
const harvestDialogVisible = ref(false)
const editingHarvest = ref(null)

const canManageFarming = computed(
  () =>
    authStore.can('farming:manage') ||
    authStore.can('farming:create') ||
    authStore.can('farming:update') ||
    authStore.canAny([menuPermission.value]),
)
const canManageHarvest = computed(
  () =>
    authStore.can('harvest:manage') ||
    authStore.can('harvest:create') ||
    authStore.can('harvest:update') ||
    authStore.canAny([menuPermission.value]),
)

function batchLabel(batch) {
  return `${batch.batchNo || '批次#' + batch.id} · ${batch.batchName || batch.name || ''}`
}

function operatorNames(row) {
  if (Array.isArray(row.operatorNames)) return row.operatorNames.join('、') || '-'
  if (row.operatorNames) return row.operatorNames
  if (row.operatorName) return row.operatorName
  if (Array.isArray(row.operators)) {
    return (
      row.operators
        .map((item) => item.realName || item.name || item.userName || item.username || '')
        .filter(Boolean)
        .join('、') || '-'
    )
  }
  return '-'
}

function farmingDate(row) {
  if (!row) return '-'
  if (row.operationDate) return row.operationDate
  return row.operationTime ? String(row.operationTime).slice(0, 10) : '-'
}

function amountText(row) {
  if (!row) return '-'
  if (row.amountPerMu === null || row.amountPerMu === undefined) return '未填用量'
  return `${formatNumber(row.amountPerMu)} ${row.amountUnit || 'kg/亩'}`
}

function openFarmingDetail(row) {
  farmingDetail.value = row
  farmingDetailVisible.value = true
}

async function loadFarming() {
  farmingLoading.value = true
  try {
    const params = { page: farmingPagination.page, pageSize: farmingPagination.pageSize }
    if (farmingFilters.keyword.trim()) params.keyword = farmingFilters.keyword.trim()
    if (farmingFilters.farmId) params.farmId = farmingFilters.farmId
    if (farmingFilters.batchId) params.batchId = farmingFilters.batchId
    if (farmingFilters.operationType) params.operationType = farmingFilters.operationType
    if (farmingFilters.status) params.status = farmingFilters.status
    if (farmingFilters.operatorUserId) params.operatorUserId = farmingFilters.operatorUserId
    if (Array.isArray(farmingFilters.dateRange) && farmingFilters.dateRange.length === 2) {
      params.startDate = farmingFilters.dateRange[0]
      params.endDate = farmingFilters.dateRange[1]
    }
    const data = await farmingRecordsApi.listFarmingRecords(params)
    const page = pageOf(data, farmingPagination.page, farmingPagination.pageSize)
    farmingRecords.value = page.list
    farmingTotal.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载农事记录失败')
  } finally {
    farmingLoading.value = false
  }
}

async function handleFarmingSaved(data) {
  const recordId = data?.id ?? farmingDetail.value?.id
  await loadFarming()
  if (!farmingDetail.value || String(farmingDetail.value.id) !== String(recordId)) return
  const fresh = farmingRecords.value.find((item) => String(item.id) === String(recordId))
  if (fresh) {
    farmingDetail.value = fresh
  } else {
    farmingDetail.value = null
    farmingDetailVisible.value = false
  }
}

async function loadHarvest() {
  harvestLoading.value = true
  try {
    const params = { page: harvestPagination.page, pageSize: harvestPagination.pageSize }
    if (harvestFilters.farmId) params.farmId = harvestFilters.farmId
    if (harvestFilters.batchId) params.batchId = harvestFilters.batchId
    if (harvestFilters.source) params.source = harvestFilters.source
    if (Array.isArray(harvestFilters.dateRange) && harvestFilters.dateRange.length === 2) {
      params.startDate = harvestFilters.dateRange[0]
      params.endDate = harvestFilters.dateRange[1]
    }
    const data = await harvestRecordsApi.listHarvestRecords(params)
    const page = pageOf(data, harvestPagination.page, harvestPagination.pageSize)
    harvestRecords.value = page.list
    harvestTotal.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载采收记录失败')
  } finally {
    harvestLoading.value = false
  }
}

function searchFarming() {
  farmingPagination.page = 1
  loadFarming()
}

function resetFarming() {
  Object.assign(farmingFilters, {
    keyword: '',
    farmId: null,
    batchId: null,
    operationType: '',
    status: '',
    operatorUserId: null,
    dateRange: null,
  })
  farmingPagination.page = 1
  loadFarming()
}

function handleFarmingSizeChange() {
  farmingPagination.page = 1
  loadFarming()
}

function searchHarvest() {
  harvestPagination.page = 1
  loadHarvest()
}

function resetHarvest() {
  Object.assign(harvestFilters, { farmId: null, batchId: null, source: '', dateRange: null })
  harvestPagination.page = 1
  loadHarvest()
}

function handleHarvestSizeChange() {
  harvestPagination.page = 1
  loadHarvest()
}

function editFarming(row) {
  editingFarming.value = row
  farmingDialogVisible.value = true
}

async function deleteFarming(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除这条${farmingOperationLabel(row.operationType || row.type)}农事记录吗？删除后批次追溯同步减少。`,
      '删除农事记录',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await farmingRecordsApi.deleteFarmingRecord(row.id)
    ElMessage.success('农事记录已删除')
    if (farmingDetail.value && String(farmingDetail.value.id) === String(row.id)) {
      farmingDetail.value = null
      farmingDetailVisible.value = false
    }
    await loadFarming()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

function editHarvest(row) {
  if (row.source === 'simulation') {
    ElMessage.warning('模拟自动采收记录不可编辑')
    return
  }
  editingHarvest.value = row
  harvestDialogVisible.value = true
}

async function deleteHarvest(row) {
  if (row.source === 'simulation') {
    ElMessage.warning('模拟自动采收记录不可删除')
    return
  }
  try {
    await ElMessageBox.confirm(
      '确定删除这条人工采收记录吗？删除后批次状态与统计将随之重算。',
      '删除采收记录',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await harvestRecordsApi.deleteHarvestRecord(row.id)
    ElMessage.success('采收记录已删除')
    await loadHarvest()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  if (route.query.tab === 'harvest') activeTab.value = 'harvest'
  if (route.query.batchId) {
    farmingFilters.batchId = Number(route.query.batchId)
    harvestFilters.batchId = Number(route.query.batchId)
  }
  const [batches, users, farms] = await Promise.all([
    loadBatchOptions().catch(() => []),
    loadUserOptions().catch(() => []),
    loadFarmOptions().catch(() => []),
  ])
  batchOptions.value = batches
  userOptions.value = users
  farmOptions.value = farms
  await Promise.all([loadFarming(), loadHarvest()])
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

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.keyword-input {
  width: 180px;
}

.batch-select {
  width: 210px;
}

.filter-select {
  width: 125px;
}

.date-range {
  width: 250px;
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

.source-tag {
  align-self: flex-start;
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

.page-tip {
  margin: 12px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
}

.record-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf2ee;
}

.record-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.record-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 14px;
}

.record-grid > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border: 1px solid #e7efe9;
  border-radius: 9px;
  background: #f7faf7;
}

.record-grid .span-2 {
  grid-column: 1 / -1;
}

.record-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.record-grid strong {
  color: #2b5a3e;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.detail-tip {
  margin: 12px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.muted {
  color: #9aa9a0;
  font-size: 12px;
}

.tag-text {
  color: #4c6756;
  font-size: 12px;
}

@media (max-width: 900px) {
  .keyword-input,
  .batch-select,
  .filter-select,
  .date-range {
    width: 100%;
  }

  .record-grid {
    grid-template-columns: 1fr;
  }
}
</style>

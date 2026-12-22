<template>
  <div class="page-stack">
    <FilterPanel title="批次筛选" :filters="filters">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="批次编号 / 名称"
            class="keyword-input"
            @keyup.enter="handleSearch"
          >
            <template #prefix
              ><el-icon><Search /></el-icon
            ></template>
          </el-input>
          <el-select
            v-model="filters.farmId"
            clearable
            filterable
            placeholder="农场"
            class="filter-select"
            @change="handleFarmChange"
          >
            <el-option
              v-for="farm in farmOptions"
              :key="farm.id"
              :label="farm.name"
              :value="farm.id"
            />
          </el-select>
          <el-select
            v-model="filters.regionId"
            clearable
            filterable
            :disabled="!filters.farmId"
            placeholder="区域"
            class="filter-select"
          >
            <el-option
              v-for="region in regionOptions"
              :key="region.id"
              :label="region.displayName || region.name"
              :value="region.id"
            />
          </el-select>
          <el-select
            v-model="filters.cropId"
            clearable
            filterable
            placeholder="作物"
            class="filter-select"
          >
            <el-option
              v-for="crop in cropOptions"
              :key="crop.id"
              :label="crop.name"
              :value="crop.id"
            />
          </el-select>
          <el-select
            v-model="filters.ownerUserId"
            clearable
            filterable
            placeholder="负责人"
            class="filter-select"
          >
            <el-option
              v-for="user in userOptions"
              :key="user.id"
              :label="`${user.name}（${user.username}）`"
              :value="user.id"
            />
          </el-select>
          <el-select
            v-model="filters.growthStatus"
            clearable
            placeholder="生长状态"
            class="filter-select"
          >
            <el-option
              v-for="option in GROWTH_STATUS_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="filters.riskStatus"
            clearable
            placeholder="风险状态"
            class="filter-select"
          >
            <el-option
              v-for="option in RISK_STATUS_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-date-picker
            v-model="filters.dateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="种植开始日期"
            end-placeholder="种植结束日期"
            unlink-panels
            class="date-range"
          />
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>
      </div>
    </FilterPanel>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>{{ isAdmin ? '全部种植批次' : '我的种植批次' }}</strong>
          <small> 在农场详情的「生长周期与采收」中创建批次。 </small>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 条</el-tag>
      </div>

      <el-table
        scrollbar-always-on
        v-loading="loading"
        :data="batches"
        stripe
        empty-text="暂无种植批次"
      >
        <el-table-column label="批次" min-width="148">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ row.batchNo || `批次#${row.id}` }}</strong>
              <small>{{ row.batchName || row.name || '-' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="农场 / 区域 / 作物" min-width="144">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ row.farmName || '-' }}</span>
              <small
                >{{ row.regionDisplayName || row.regionName || '-' }} ·
                {{ row.cropName || '-' }}</small
              >
            </div>
          </template>
        </el-table-column>
        <el-table-column label="种植信息" width="106">
          <template #default="{ row }">
            <div class="cell-stack">
              <span>{{ row.plantingDate || '-' }}</span>
              <small>面积 {{ formatNumber(row.area) }} 亩</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="预计采收" width="112">
          <template #default="{ row }">{{ row.expectedHarvestDate || '-' }}</template>
        </el-table-column>
        <el-table-column label="负责人" min-width="84">
          <template #default="{ row }">{{ ownerName(row) }}</template>
        </el-table-column>
        <el-table-column label="生长 / 风险" width="115">
          <template #default="{ row }">
            <el-tag :type="growthStatusTag(row.growthStatus || row.status)" size="small">
              {{ growthStatusLabel(row.growthStatus || row.status) }}
            </el-tag>
            <br />
            <el-tag :type="riskStatusTag(row.riskStatus)" size="small">
              {{ riskStatusLabel(row.riskStatus) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="168" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" @click="openTrace(row)">追溯</el-button>
              <el-button v-if="canManage" link type="primary" @click="openEdit(row)"
                >编辑</el-button
              >
              <el-button
                v-if="canPlan"
                link
                type="primary"
                :disabled="!isActiveBatchGrowthStatus(row.growthStatus || row.status)"
                @click="generatePlan(row)"
              >
                生成计划日程
              </el-button>
              <el-button v-if="canManage" link type="danger" @click="deleteRow(row)"
                >删除</el-button
              >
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
          @current-change="loadBatches"
        />
      </div>
    </el-card>

    <el-dialog v-model="editVisible" title="编辑种植批次" width="680px" destroy-on-close>
      <el-form ref="editFormRef" :model="editForm" :rules="editRules" label-position="top">
        <div class="readonly-grid">
          <div>
            <span>农场 / 区域</span>
            <strong
              >{{ editRow?.farmName || '-' }} /
              {{ editRow?.regionDisplayName || editRow?.regionName || '-' }}</strong
            >
          </div>
          <div>
            <span>作物 / 面积</span>
            <strong>{{ editRow?.cropName || '-' }} / {{ formatNumber(editRow?.area) }} 亩</strong>
          </div>
          <div>
            <span>生长周期</span>
            <strong>{{ editRow?.growthCycleDays ? `${editRow.growthCycleDays} 天` : '-' }}</strong>
          </div>
          <div>
            <span>预计亩产</span>
            <strong>{{ formatNumber(editRow?.expectedYieldPerMu) }} kg</strong>
          </div>
        </div>
        <div class="form-grid">
          <el-form-item label="批次编号" prop="batchNo">
            <el-input v-model="editForm.batchNo" maxlength="64" />
          </el-form-item>
          <el-form-item label="批次名称" prop="batchName">
            <el-input v-model="editForm.batchName" maxlength="150" />
          </el-form-item>
          <el-form-item label="种植日期" prop="plantingDate">
            <el-date-picker
              v-model="editForm.plantingDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="负责人" prop="ownerUserId">
            <el-select v-model="editForm.ownerUserId" filterable style="width: 100%">
              <el-option
                v-for="user in userOptions"
                :key="user.id"
                :label="`${user.name}（${user.username}）`"
                :value="user.id"
              />
            </el-select>
          </el-form-item>
        </div>
        <p class="form-tip">
          作物、农场、区域、面积、生长周期与预计亩产来自创建时快照；预计采收日期由种植日期 +
          生长周期计算，状态由模拟与采收流程更新。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="traceVisible" title="批次全过程追溯" size="680px" destroy-on-close>
      <div v-loading="traceLoading" class="trace-body">
        <template v-if="trace">
          <div class="trace-head">
            <div>
              <span class="eyebrow">种植批次</span>
              <h3>{{ traceBatch.batchNo || `批次#${traceBatch.id}` }}</h3>
              <p>{{ traceBatch.batchName || traceBatch.name || '-' }}</p>
            </div>
            <div class="trace-tags">
              <el-tag
                :type="growthStatusTag(traceBatch.growthStatus || traceBatch.status)"
                effect="plain"
              >
                {{ growthStatusLabel(traceBatch.growthStatus || traceBatch.status) }}
              </el-tag>
              <el-tag :type="riskStatusTag(traceBatch.riskStatus)" effect="plain">
                风险：{{ riskStatusLabel(traceBatch.riskStatus) }}
              </el-tag>
            </div>
          </div>

          <div class="summary-grid">
            <div>
              <span>农事记录</span>
              <strong>{{ traceFarming.length }}</strong>
            </div>
            <div>
              <span>采收记录</span>
              <strong>{{ traceHarvest.length }}</strong>
            </div>
            <div>
              <span>预警记录</span>
              <strong>{{ traceWarnings.length }}</strong>
            </div>
            <div>
              <span>模拟报告</span>
              <strong>{{ traceReports.length }}</strong>
            </div>
          </div>

          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="农场 / 区域">
              {{ traceBatch.farmName || '-' }} /
              {{ traceBatch.regionDisplayName || traceBatch.regionName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="作物">{{
              traceBatch.cropName || '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="种植日期">{{
              traceBatch.plantingDate || '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="预计采收日期">{{
              traceBatch.expectedHarvestDate || '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="面积"
              >{{ formatNumber(traceBatch.area) }} 亩</el-descriptions-item
            >
            <el-descriptions-item label="负责人">{{ ownerName(traceBatch) }}</el-descriptions-item>
            <el-descriptions-item label="生长周期">
              {{ traceBatch.growthCycleDays ? `${traceBatch.growthCycleDays} 天` : '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="预计亩产">
              {{ formatNumber(traceBatch.expectedYieldPerMu) }} kg
            </el-descriptions-item>
          </el-descriptions>

          <div class="trace-section-title">农事记录</div>
          <el-table :data="traceFarming" size="small" border empty-text="暂无农事记录">
            <el-table-column label="日期" width="100" prop="operationDate" />
            <el-table-column label="类型" width="90">
              <template #default="{ row }">
                <el-tag :type="farmingOperationTag(row.operationType || row.type)" size="small">
                  {{ farmingOperationLabel(row.operationType || row.type) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="内容 / 物料用量" min-width="180">
              <template #default="{ row }">
                <div class="cell-stack">
                  <span>{{ row.content || '-' }}</span>
                  <small>
                    {{ row.material || '未填物料' }}
                    <template v-if="row.amountPerMu !== null && row.amountPerMu !== undefined">
                      · {{ formatNumber(row.amountPerMu) }} {{ row.amountUnit || 'kg/亩' }}
                    </template>
                  </small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="作业人" min-width="100">
              <template #default="{ row }">{{ operatorNames(row) }}</template>
            </el-table-column>
            <el-table-column label="来源" width="115">
              <template #default="{ row }">
                <el-tag :type="farmingSourceTag(row)" size="small" effect="plain">
                  {{ farmingSourceLabel(row) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="80">
              <template #default="{ row }">
                <el-tag :type="farmingStatusTag(row.status)" size="small">
                  {{ farmingStatusLabel(row.status) }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>

          <div class="trace-section-title">采收记录</div>
          <el-table :data="traceHarvest" size="small" border empty-text="暂无采收记录">
            <el-table-column label="采收日期" width="105" prop="harvestDate" />
            <el-table-column label="面积（亩）" width="95">
              <template #default="{ row }">{{ formatNumber(row.harvestArea) }}</template>
            </el-table-column>
            <el-table-column label="产量（kg）" width="105">
              <template #default="{ row }">{{ formatNumber(row.yield) }}</template>
            </el-table-column>
            <el-table-column label="来源" width="95">
              <template #default="{ row }">
                <el-tag :type="harvestSourceTag(row.source)" size="small">
                  {{ harvestSourceLabel(row.source) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="采收人 / 备注" min-width="150">
              <template #default="{ row }">
                <div class="cell-stack">
                  <span>{{ row.harvesterName || row.harvester || '-' }}</span>
                  <small>{{ row.remark || '-' }}</small>
                </div>
              </template>
            </el-table-column>
          </el-table>

          <div class="trace-section-title">预警记录</div>
          <el-table :data="traceWarnings" size="small" border empty-text="暂无预警记录">
            <el-table-column label="预警日期" width="100" prop="warningDate" />
            <el-table-column label="类型" width="100">
              <template #default="{ row }">
                <el-tag :type="warningTypeTag(row.warningType)" size="small">
                  {{ warningTypeLabel(row.warningType) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="事件 / 指标" min-width="120">
              <template #default="{ row }">
                {{
                  row.warningType === 'natural_hazard'
                    ? hazardLabel(row.hazardType)
                    : envMetricLabel(row.metric || row.metricKey)
                }}
              </template>
            </el-table-column>
            <el-table-column label="状态" width="85">
              <template #default="{ row }">
                <el-tag :type="warningStatusTag(row.status)" size="small">
                  {{ warningStatusLabel(row.status) }}
                </el-tag>
              </template>
            </el-table-column>
          </el-table>

          <div class="trace-section-title">模拟报告</div>
          <el-table :data="traceReports" size="small" border empty-text="暂无关联报告">
            <el-table-column label="报告编号" min-width="140">
              <template #default="{ row }">{{ row.reportNo || `报告#${row.id}` }}</template>
            </el-table-column>
            <el-table-column label="状态" width="95">
              <template #default="{ row }">
                <el-tag :type="reportStatusTag(row.status)" size="small">
                  {{ reportStatusLabel(row.status) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="调整产量（kg）" width="120">
              <template #default="{ row }">{{
                formatNumber(row.totalAdjustedYield ?? row.adjustedYield)
              }}</template>
            </el-table-column>
          </el-table>
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import FilterPanel from '@/components/FilterPanel.vue'
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import * as plantingBatchesApi from '@/api/plantingBatches'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf, pageOf } from '@/utils/list'
import {
  loadCropOptions,
  loadFarmOptions,
  loadRegionOptions,
  loadUserOptions,
} from '@/utils/options'
import {
  GROWTH_STATUS_OPTIONS,
  RISK_STATUS_OPTIONS,
  envMetricLabel,
  farmingOperationLabel,
  farmingOperationTag,
  farmingSourceLabel,
  farmingSourceTag,
  farmingStatusLabel,
  farmingStatusTag,
  growthStatusLabel,
  growthStatusTag,
  harvestSourceLabel,
  harvestSourceTag,
  hazardLabel,
  isActiveBatchGrowthStatus,
  reportStatusLabel,
  reportStatusTag,
  riskStatusLabel,
  riskStatusTag,
  warningStatusLabel,
  warningStatusTag,
  warningTypeLabel,
  warningTypeTag,
} from '@/utils/v2'

const route = useRoute()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() => (isAdmin.value ? 'admin:batches' : 'user:batches'))

const loading = ref(false)
const batches = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  keyword: '',
  farmId: null,
  regionId: null,
  cropId: null,
  ownerUserId: null,
  growthStatus: '',
  riskStatus: '',
  dateRange: null,
})
const farmOptions = ref([])
const regionOptions = ref([])
const cropOptions = ref([])
const userOptions = ref([])

const editVisible = ref(false)
const saving = ref(false)
const editRow = ref(null)
const editFormRef = ref()
const editForm = reactive({
  batchNo: '',
  batchName: '',
  plantingDate: null,
  ownerUserId: null,
})

const traceVisible = ref(false)
const traceLoading = ref(false)
const trace = ref(null)
const traceBatch = computed(() => trace.value?.batch || trace.value || {})
const traceFarming = computed(() =>
  listOf(trace.value?.farmingRecords || trace.value?.farming || trace.value?.data?.farmingRecords),
)
const traceHarvest = computed(() =>
  listOf(trace.value?.harvestRecords || trace.value?.harvest || trace.value?.data?.harvestRecords),
)
const traceWarnings = computed(() => listOf(trace.value?.warnings || trace.value?.data?.warnings))
const traceReports = computed(() => listOf(trace.value?.reports || trace.value?.data?.reports))

const canManage = computed(
  () => authStore.can('batch:manage') || authStore.can('batch:update') || authStore.canAny([menuPermission.value]),
)
const canPlan = computed(() => authStore.can('farming:manage') || authStore.can('farming:create') || canManage.value)

const editRules = {
  batchNo: [
    { required: true, message: '请输入批次编号', trigger: 'blur' },
    { max: 64, message: '批次编号不能超过 64 个字符', trigger: 'blur' },
  ],
  batchName: [
    { required: true, message: '请输入批次名称', trigger: 'blur' },
    { max: 150, message: '批次名称不能超过 150 个字符', trigger: 'blur' },
  ],
  plantingDate: [{ required: true, message: '请选择种植日期', trigger: 'change' }],
  ownerUserId: [{ required: true, message: '请选择负责人', trigger: 'change' }],
}

function ownerName(row) {
  return row.ownerName || row.ownerRealName || row.managerName || `用户#${row.ownerUserId ?? '-'}`
}

function operatorNames(row) {
  if (row.operatorNames && Array.isArray(row.operatorNames)) return row.operatorNames.join('、')
  if (row.operatorNames) return row.operatorNames
  if (row.operatorName) return row.operatorName
  if (Array.isArray(row.operators)) {
    return row.operators
      .map((item) => item.realName || item.name || item.userName || item.username || '')
      .filter(Boolean)
      .join('、')
  }
  return '-'
}

async function loadBatches() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.farmId) params.farmId = filters.farmId
    if (filters.regionId) params.regionId = filters.regionId
    if (filters.cropId) params.cropId = filters.cropId
    if (filters.ownerUserId) params.ownerUserId = filters.ownerUserId
    if (filters.growthStatus) params.growthStatus = filters.growthStatus
    if (filters.riskStatus) params.riskStatus = filters.riskStatus
    if (Array.isArray(filters.dateRange) && filters.dateRange.length === 2) {
      params.startDate = filters.dateRange[0]
      params.endDate = filters.dateRange[1]
    }
    const data = await plantingBatchesApi.listPlantingBatches(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    batches.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载种植批次失败')
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  const [farms, crops, users] = await Promise.all([
    loadFarmOptions().catch(() => []),
    loadCropOptions().catch(() => []),
    loadUserOptions().catch(() => []),
  ])
  farmOptions.value = farms
  cropOptions.value = crops
  userOptions.value = users
}

async function loadRegionsForFarm(farmId) {
  regionOptions.value = []
  if (!farmId) return
  regionOptions.value = await loadRegionOptions(farmId).catch(() => [])
}

function handleFarmChange(farmId) {
  filters.regionId = null
  loadRegionsForFarm(farmId)
}

function handleSearch() {
  pagination.page = 1
  loadBatches()
}

function handleReset() {
  Object.assign(filters, {
    keyword: '',
    farmId: null,
    regionId: null,
    cropId: null,
    ownerUserId: null,
    growthStatus: '',
    riskStatus: '',
    dateRange: null,
  })
  regionOptions.value = []
  pagination.page = 1
  loadBatches()
}

function handleSizeChange() {
  pagination.page = 1
  loadBatches()
}

function openEdit(row) {
  editRow.value = row
  Object.assign(editForm, {
    batchNo: row.batchNo || '',
    batchName: row.batchName || row.name || '',
    plantingDate: row.plantingDate || null,
    ownerUserId: row.ownerUserId ?? null,
  })
  editVisible.value = true
  nextTick(() => editFormRef.value?.clearValidate())
}

async function saveEdit() {
  const valid = await editFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  saving.value = true
  try {
    await plantingBatchesApi.updatePlantingBatch(editRow.value.id, {
      batchNo: editForm.batchNo.trim(),
      batchName: editForm.batchName.trim(),
      plantingDate: editForm.plantingDate,
      ownerUserId: editForm.ownerUserId,
    })
    ElMessage.success('种植批次已更新')
    editVisible.value = false
    await loadBatches()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除种植批次“${row.batchNo || row.id}”吗？存在农事、采收、预警或报告关联的批次不可删除。`,
      '删除种植批次',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await plantingBatchesApi.deletePlantingBatch(row.id)
    ElMessage.success('种植批次已删除')
    await loadBatches()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

async function generatePlan(row) {
  try {
    await ElMessageBox.confirm(
      '将按文档B模板为该批次生成“计划中”的农事日程，同批次同模板不会重复生成。是否继续？',
      '生成计划日程',
      { type: 'info', confirmButtonText: '生成', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    const data = await plantingBatchesApi.createBatchPlanRecords(row.id)
    const count = data?.createdCount ?? data?.count ?? listOf(data).length
    ElMessage.success(`计划日程已生成${count ? `（${count} 条）` : ''}`)
  } catch (error) {
    ElMessage.error(error.message || '生成计划日程失败')
  }
}

async function openTrace(row) {
  traceVisible.value = true
  trace.value = { batch: row, farmingRecords: [], harvestRecords: [], warnings: [], reports: [] }
  traceLoading.value = true
  try {
    const data = await plantingBatchesApi.getPlantingBatchTrace(row.id)
    const base = data?.trace || data?.data || data || {}
    trace.value = { ...base, batch: base.batch || row }
  } catch (error) {
    ElMessage.error(error.message || '加载批次追溯失败')
  } finally {
    traceLoading.value = false
  }
}

onMounted(async () => {
  if (route.query.farmId) filters.farmId = Number(route.query.farmId)
  if (route.query.regionId) filters.regionId = Number(route.query.regionId)
  if (route.query.cropId) filters.cropId = Number(route.query.cropId)
  if (route.query.growthStatus) filters.growthStatus = String(route.query.growthStatus)
  await Promise.all([loadOptions(), filters.farmId ? loadRegionsForFarm(filters.farmId) : Promise.resolve()])
  await loadBatches()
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
}

.keyword-input {
  width: 190px;
}

.filter-select {
  width: 125px;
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
  max-width: 720px;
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

.readonly-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}

.readonly-grid > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  border: 1px solid #e7efe9;
  border-radius: 9px;
  background: #f7faf7;
}

.readonly-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.readonly-grid strong {
  color: #2b5a3e;
  font-size: 13px;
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

.trace-body {
  min-height: 220px;
  padding: 0 4px 16px;
}

.trace-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px solid #edf2ee;
}

.eyebrow {
  color: #93a49a;
  font-size: 12px;
}

.trace-head h3 {
  margin: 6px 0 4px;
  color: #214330;
  font-size: 20px;
}

.trace-head p {
  margin: 0;
  color: #6d8275;
  font-size: 13px;
}

.trace-tags {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0;
}

.summary-grid > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 13px;
  border: 1px solid #e7efe9;
  border-radius: 10px;
  background: #f7faf7;
}

.summary-grid span {
  color: #8a9c91;
  font-size: 12px;
}

.summary-grid strong {
  color: #2b5a3e;
  font-size: 18px;
}

.trace-section-title {
  margin: 20px 0 10px;
  color: #284b39;
  font-size: 14px;
  font-weight: 600;
}

@media (max-width: 900px) {
  .keyword-input,
  .filter-select,
  .date-range {
    width: 100%;
  }

  .readonly-grid,
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>

<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="搜索农场名称"
            class="keyword-input"
            @keyup.enter="handleSearch"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select
            v-model="filters.approvalStatus"
            clearable
            placeholder="审批状态"
            class="filter-select"
          >
            <el-option
              v-for="option in APPROVAL_STATUS_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select v-model="filters.status" clearable placeholder="农场状态" class="filter-select">
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-select
            v-model="filters.climateLocationId"
            clearable
            filterable
            placeholder="气候场景"
            class="filter-select wide"
          >
            <el-option
              v-for="climate in climateOptions"
              :key="climate.id"
              :label="climate.name"
              :value="climate.id"
            />
          </el-select>
          <el-select
            v-if="isAdmin"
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
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>
        <div class="toolbar-right">
          <el-button v-if="canCreate" type="primary" @click="openCreate">
            <el-icon><Plus /></el-icon>
            {{ isAdmin ? '新建农场' : '农场申请' }}
          </el-button>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>{{ isAdmin ? '全部农场' : '我的农场' }}</strong>
          <small>
            {{
              isAdmin
                ? '管理员可查看全部农场，审核后农场才能新增区域、批次和开始模拟。'
                : '农场提交审批通过后可新增区域、批次并开始模拟；修改配置将生成新的配置版本。'
            }}
          </small>
        </div>
        <el-tag type="info" effect="plain">共 {{ total }} 个</el-tag>
      </div>

      <el-table v-loading="loading" :data="farms" stripe empty-text="暂无农场数据">
        <el-table-column label="农场" min-width="190">
          <template #default="{ row }">
            <div class="name-cell">
              <strong>{{ row.name }}</strong>
              <small>{{ row.description || '暂无简介' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="负责人" min-width="125">
          <template #default="{ row }">
            <div class="name-cell">
              <span>{{ ownerName(row) }}</span>
              <small>{{ row.contact || '-' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="气候场景" min-width="130">
          <template #default="{ row }">{{ climateName(row) }}</template>
        </el-table-column>
        <el-table-column label="面积（亩）" width="135">
          <template #default="{ row }">
            <div class="name-cell">
              <span>{{ formatNumber(row.totalArea ?? row.area) }}</span>
              <small v-if="row.usedArea !== undefined && row.usedArea !== null">
                已用 {{ formatNumber(row.usedArea) }}
              </small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="审批状态" width="100">
          <template #default="{ row }">
            <el-tag :type="approvalStatusTag(row.approvalStatus)" size="small">
              {{ approvalStatusLabel(row.approvalStatus) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="配置版本" width="115">
          <template #default="{ row }">
            <div class="name-cell">
              <span v-if="row.activeConfigVersionId">#{{ row.activeConfigVersionId }}</span>
              <span v-else class="muted">未生效</span>
              <small v-if="latestConfigStatus(row)">
                最新：{{ configStatusLabel(latestConfigStatus(row)) }}
              </small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="模拟日期" width="112">
          <template #default="{ row }">{{ row.simulationCurrentDate || '未开始' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="82">
          <template #default="{ row }">
            <el-tag :type="farmStatusTag(row.status)" size="small">
              {{ farmStatusLabel(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="230" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" @click="openDetail(row)">查看</el-button>
              <el-button v-if="canSubmit && canSubmitFarm(row)" link type="primary" @click="submitFarm(row)">
                提交审批
              </el-button>
              <el-button v-if="canUpdate" link type="primary" @click="openEdit(row)">编辑</el-button>
              <el-button
                v-if="isAdmin && canUpdate"
                link
                :type="row.status === 'active' ? 'warning' : 'success'"
                @click="toggleStatus(row)"
              >
                {{ row.status === 'active' ? '停用' : '启用' }}
              </el-button>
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
          @current-change="loadFarms"
        />
      </div>
    </el-card>

    <FarmFormDialog
      v-model="dialogVisible"
      :portal="portal"
      :farm="editingFarm"
      @saved="handleSaved"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as farmsApi from '@/api/farms'
import FarmFormDialog from '@/components/farm/FarmFormDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, pageOf } from '@/utils/list'
import { loadClimateOptions, loadUserOptions } from '@/utils/options'
import {
  APPROVAL_STATUS_OPTIONS,
  approvalStatusLabel,
  approvalStatusTag,
  configStatusLabel,
  farmStatusLabel,
  farmStatusTag,
} from '@/utils/v2'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() => (isAdmin.value ? 'admin:farms' : 'user:farms'))

const loading = ref(false)
const farms = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({
  keyword: '',
  approvalStatus: '',
  status: '',
  climateLocationId: null,
  ownerUserId: null,
})
const climateOptions = ref([])
const userOptions = ref([])
const dialogVisible = ref(false)
const editingFarm = ref(null)

const canCreate = computed(
  () => authStore.can('farm:create') || authStore.canAny([menuPermission.value]),
)
const canUpdate = computed(
  () => authStore.can('farm:update') || authStore.canAny([menuPermission.value]),
)
const canSubmit = computed(
  () => authStore.can('farm:submit') || authStore.canAny([menuPermission.value]),
)

function ownerName(row) {
  return row.ownerName || row.ownerRealName || row.managerName || `用户#${row.ownerUserId ?? '-'}`
}

function climateName(row) {
  return row.climateName || row.climateLocationName || row.climateLocation?.name || '-'
}

function latestConfigStatus(row) {
  return row.latestVersionStatus || row.latestConfigStatus || row.latestConfigVersion?.status || ''
}

function canSubmitFarm(row) {
  return row.approvalStatus === 'draft' || row.approvalStatus === 'rejected'
}

async function loadFarms() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.approvalStatus) params.approvalStatus = filters.approvalStatus
    if (filters.status) params.status = filters.status
    if (filters.climateLocationId) params.climateLocationId = filters.climateLocationId
    if (filters.ownerUserId) params.ownerUserId = filters.ownerUserId
    const data = await farmsApi.listFarms(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    farms.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载农场列表失败')
  } finally {
    loading.value = false
  }
}

async function loadOptions() {
  const [climates, users] = await Promise.all([
    loadClimateOptions().catch(() => []),
    isAdmin.value ? loadUserOptions().catch(() => []) : Promise.resolve([]),
  ])
  climateOptions.value = climates
  userOptions.value = users
}

function handleSearch() {
  pagination.page = 1
  loadFarms()
}

function handleReset() {
  filters.keyword = ''
  filters.approvalStatus = ''
  filters.status = ''
  filters.climateLocationId = null
  filters.ownerUserId = null
  pagination.page = 1
  loadFarms()
}

function handleSizeChange() {
  pagination.page = 1
  loadFarms()
}

function openCreate() {
  if (!isAdmin.value) {
    router.push('/user/farms/apply')
    return
  }
  editingFarm.value = null
  dialogVisible.value = true
}

function openEdit(row) {
  editingFarm.value = row
  dialogVisible.value = true
}

function openDetail(row) {
  router.push(`/${portal.value}/farms/${row.id}`)
}

function handleSaved() {
  loadFarms()
}

async function submitFarm(row) {
  try {
    await ElMessageBox.confirm(
      `确定提交农场“${row.name}”的审批申请吗？提交后配置将锁定，审批期间不可修改。`,
      '提交农场审批',
      { type: 'warning', confirmButtonText: '提交审批', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await farmsApi.submitFarm(row.id)
    ElMessage.success('农场申请已提交审批')
    await loadFarms()
  } catch (error) {
    ElMessage.error(error.message || '提交失败，请稍后重试')
  }
}

async function toggleStatus(row) {
  const nextStatus = row.status === 'active' ? 'disabled' : 'active'
  const label = nextStatus === 'active' ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `确定${label}农场“${row.name}”吗？停用后不可新增区域、批次或开始模拟，历史数据保留。`,
      `${label}农场`,
      { type: 'warning', confirmButtonText: label, cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await farmsApi.updateFarmStatus(row.id, nextStatus)
    ElMessage.success(`农场已${label}`)
    await loadFarms()
  } catch (error) {
    ElMessage.error(error.message || '操作失败，请稍后重试')
  }
}

onMounted(async () => {
  await Promise.all([loadFarms(), loadOptions()])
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

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.toolbar-right {
  margin-left: auto;
}

.keyword-input {
  width: 210px;
}

.filter-select {
  width: 132px;
}

.filter-select.wide {
  width: 170px;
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
  color: #91a197;
  font-size: 12px;
}

.name-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.name-cell strong,
.name-cell span {
  color: #274836;
  font-size: 14px;
}

.name-cell small {
  color: #91a197;
  font-size: 12px;
}

.muted {
  color: #9aa9a0 !important;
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

@media (max-width: 960px) {
  .keyword-input,
  .filter-select,
  .filter-select.wide {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }

  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }
}
</style>

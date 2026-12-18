<template>
  <div class="management-page">
    <el-card shadow="never" class="page-card">
      <div class="page-toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="搜索农场名称"
            class="keyword-input"
            @keyup.enter="handleSearch"
          >
            <template #prefix>
              <el-icon><Search /></el-icon>
            </template>
          </el-input>
          <el-select
            v-model="filters.status"
            clearable
            placeholder="农场状态"
            class="filter-select"
          >
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>
        <div class="toolbar-right">
          <el-button v-if="canCreateFarm" type="primary" @click="openCreateFarm">
            <el-icon><Plus /></el-icon>
            新增农场
          </el-button>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="page-card">
      <el-table v-loading="loading" :data="farms" stripe empty-text="暂无农场数据">
        <el-table-column prop="name" label="农场名称" min-width="160" />
        <el-table-column prop="location" label="位置" min-width="200" show-overflow-tooltip />
        <el-table-column label="面积（亩）" width="110">
          <template #default="{ row }">{{ row.area }}</template>
        </el-table-column>
        <el-table-column label="负责人" min-width="100">
          <template #default="{ row }">{{ row.managerName || '-' }}</template>
        </el-table-column>
        <el-table-column label="联系方式" min-width="140">
          <template #default="{ row }">{{ row.contact || '-' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="86">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button v-if="canUpdateFarm" link type="primary" @click="openEditFarm(row)">
                编辑
              </el-button>
              <el-button v-if="canViewAreas" link type="primary" @click="openAreaDrawer(row)">
                区域管理
              </el-button>
              <el-button v-if="canDeleteFarm" link type="danger" @click="deleteFarmRow(row)">
                删除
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

    <el-dialog
      v-model="farmDialogVisible"
      :title="farmDialogMode === 'create' ? '新增农场' : '编辑农场'"
      width="620px"
      destroy-on-close
    >
      <el-form ref="farmFormRef" :model="farmForm" :rules="farmRules" label-position="top">
        <div class="form-grid">
          <el-form-item label="农场名称" prop="name" class="span-2">
            <el-input v-model="farmForm.name" placeholder="请输入农场名称" />
          </el-form-item>
          <el-form-item label="位置" prop="location" class="span-2">
            <el-input v-model="farmForm.location" placeholder="请输入农场位置" />
          </el-form-item>
          <el-form-item label="面积（亩）" prop="area">
            <el-input-number
              v-model="farmForm.area"
              :min="0.01"
              :max="9999999999.99"
              :precision="2"
              :step="1"
              controls-position="right"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="负责人" prop="managerName">
            <el-input v-model="farmForm.managerName" placeholder="选填" />
          </el-form-item>
          <el-form-item label="联系方式" prop="contact">
            <el-input v-model="farmForm.contact" placeholder="选填" />
          </el-form-item>
          <el-form-item label="状态" prop="status">
            <el-select v-model="farmForm.status" style="width: 100%">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </el-form-item>
          <el-form-item label="农场简介" prop="description" class="span-2">
            <el-input
              v-model="farmForm.description"
              type="textarea"
              :rows="3"
              maxlength="2000"
              show-word-limit
              placeholder="选填，农场规模、主要种植方向等"
            />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="farmDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="farmSaving" @click="saveFarm">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="areaDrawerVisible" size="780px">
      <template #header>
        <div class="drawer-heading">
          <div>
            <span class="drawer-kicker">农场与区域管理</span>
            <h3>{{ currentFarm?.name || '区域管理' }}</h3>
          </div>
        </div>
      </template>

      <div v-loading="areaDrawerLoading" class="area-drawer">
        <template v-if="currentFarmDetail">
          <el-alert
            v-if="currentFarm?.status === 'disabled'"
            type="warning"
            :closable="false"
            show-icon
            title="当前农场已停用"
            description="停用农场不会自动停用其下区域。请确认是否仍需要在此农场下维护区域。"
            class="drawer-alert"
          />

          <div class="farm-brief">
            <div>
              <span>位置</span>
              <strong>{{ currentFarm.location || '-' }}</strong>
            </div>
            <div>
              <span>面积（亩）</span>
              <strong>{{ currentFarm.area }}</strong>
            </div>
            <div>
              <span>负责人</span>
              <strong>{{ currentFarm.managerName || '-' }}</strong>
            </div>
            <div>
              <span>联系方式</span>
              <strong>{{ currentFarm.contact || '-' }}</strong>
            </div>
          </div>

          <div class="summary-grid">
            <div>
              <span>区域总数</span>
              <strong>{{ currentAreaSummary.totalAreas }}</strong>
            </div>
            <div>
              <span>启用区域</span>
              <strong>{{ currentAreaSummary.activeAreas }}</strong>
            </div>
            <div>
              <span>停用区域</span>
              <strong>{{ currentAreaSummary.disabledAreas }}</strong>
            </div>
            <div>
              <span>区域面积合计（亩）</span>
              <strong>{{ currentAreaSummary.totalArea }}</strong>
            </div>
          </div>

          <div class="area-toolbar">
            <span class="area-section-title">区域 / 地块列表</span>
            <el-button v-if="canCreateArea" type="primary" @click="openCreateArea">
              <el-icon><Plus /></el-icon>
              新增区域
            </el-button>
          </div>

          <el-table :data="currentAreas" stripe empty-text="该农场暂无区域">
            <el-table-column prop="name" label="区域名称" min-width="120" />
            <el-table-column label="面积（亩）" width="100">
              <template #default="{ row }">{{ row.area }}</template>
            </el-table-column>
            <el-table-column label="位置/方位" min-width="140">
              <template #default="{ row }">{{ row.location || '-' }}</template>
            </el-table-column>
            <el-table-column label="说明" min-width="160" show-overflow-tooltip>
              <template #default="{ row }">{{ row.description || '-' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="80">
              <template #default="{ row }">
                <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
                  {{ row.status === 'active' ? '启用' : '停用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="150" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-button v-if="canUpdateArea" link type="primary" @click="openEditArea(row)">
                    编辑
                  </el-button>
                  <el-button v-if="canDeleteArea" link type="danger" @click="deleteAreaRow(row)">
                    删除
                  </el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>
        </template>
        <el-empty v-else-if="!areaDrawerLoading" description="未找到农场信息" />
      </div>
    </el-drawer>

    <el-dialog
      v-model="areaDialogVisible"
      :title="areaDialogMode === 'create' ? '新增区域' : '编辑区域'"
      width="540px"
      destroy-on-close
    >
      <el-alert
        v-if="currentFarm?.status === 'disabled'"
        type="warning"
        :closable="false"
        show-icon
        title="所属农场已停用，请确认是否仍要保存该区域。"
        class="drawer-alert"
      />
      <el-form ref="areaFormRef" :model="areaForm" :rules="areaRules" label-position="top">
        <el-form-item label="所属农场">
          <el-input :model-value="currentFarm?.name" disabled />
        </el-form-item>
        <el-form-item label="区域名称" prop="name">
          <el-input v-model="areaForm.name" placeholder="请输入区域名称" />
        </el-form-item>
        <el-form-item label="面积（亩）" prop="area">
          <el-input-number
            v-model="areaForm.area"
            :min="0.01"
            :max="9999999999.99"
            :precision="2"
            :step="1"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="位置或方位" prop="location">
          <el-input v-model="areaForm.location" placeholder="选填" />
        </el-form-item>
        <el-form-item label="区域说明" prop="description">
          <el-input
            v-model="areaForm.description"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="选填"
          />
        </el-form-item>
        <el-form-item label="状态" prop="status">
          <el-select v-model="areaForm.status" style="width: 100%">
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="areaDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="areaSaving" @click="saveArea">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as farmAreasApi from '@/api/farmAreas'
import * as farmsApi from '@/api/farms'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const loading = ref(false)
const farms = ref([])
const total = ref(0)
const filters = reactive({ keyword: '', status: '' })
const pagination = reactive({ page: 1, pageSize: 10 })

const farmDialogVisible = ref(false)
const farmDialogMode = ref('create')
const farmFormRef = ref()
const farmSaving = ref(false)
const farmForm = reactive({
  id: null,
  name: '',
  location: '',
  area: null,
  managerName: '',
  contact: '',
  description: '',
  status: 'active',
})

const areaDrawerVisible = ref(false)
const areaDrawerLoading = ref(false)
const currentFarmId = ref(null)
const currentFarmDetail = ref(null)

const areaDialogVisible = ref(false)
const areaDialogMode = ref('create')
const areaFormRef = ref()
const areaSaving = ref(false)
const areaForm = reactive({
  id: null,
  name: '',
  area: null,
  location: '',
  description: '',
  status: 'active',
})

const canCreateFarm = computed(() => authStore.can('farm:create'))
const canUpdateFarm = computed(() => authStore.can('farm:update'))
const canDeleteFarm = computed(() => authStore.can('farm:delete'))
const canViewAreas = computed(() => authStore.can('farm-area:view'))
const canCreateArea = computed(() => authStore.can('farm-area:create'))
const canUpdateArea = computed(() => authStore.can('farm-area:update'))
const canDeleteArea = computed(() => authStore.can('farm-area:delete'))

const currentFarm = computed(() => currentFarmDetail.value?.farm || null)
const currentAreas = computed(() => currentFarmDetail.value?.areas || [])
const currentAreaSummary = computed(
  () =>
    currentFarmDetail.value?.areaSummary || {
      totalAreas: 0,
      activeAreas: 0,
      disabledAreas: 0,
      totalArea: 0,
    },
)

const farmRules = {
  name: [
    { required: true, message: '请输入农场名称', trigger: 'blur' },
    { max: 100, message: '农场名称不能超过 100 个字符', trigger: 'blur' },
  ],
  location: [
    { required: true, message: '请输入农场位置', trigger: 'blur' },
    { max: 200, message: '农场位置不能超过 200 个字符', trigger: 'blur' },
  ],
  area: [
    { required: true, message: '请输入农场面积', trigger: ['blur', 'change'] },
    {
      type: 'number',
      min: 0.01,
      max: 9999999999.99,
      message: '农场面积必须大于 0',
      trigger: ['blur', 'change'],
    },
  ],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
  managerName: [{ max: 50, message: '负责人不能超过 50 个字符', trigger: 'blur' }],
  contact: [{ max: 50, message: '联系方式不能超过 50 个字符', trigger: 'blur' }],
  description: [{ max: 2000, message: '农场简介不能超过 2000 个字符', trigger: 'blur' }],
}

const areaRules = {
  name: [
    { required: true, message: '请输入区域名称', trigger: 'blur' },
    { max: 100, message: '区域名称不能超过 100 个字符', trigger: 'blur' },
  ],
  area: [
    { required: true, message: '请输入区域面积', trigger: ['blur', 'change'] },
    {
      type: 'number',
      min: 0.01,
      max: 9999999999.99,
      message: '区域面积必须大于 0',
      trigger: ['blur', 'change'],
    },
  ],
  location: [{ max: 200, message: '位置不能超过 200 个字符', trigger: 'blur' }],
  description: [{ max: 500, message: '区域说明不能超过 500 个字符', trigger: 'blur' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
}

async function loadFarms() {
  loading.value = true
  try {
    const params = {
      page: pagination.page,
      pageSize: pagination.pageSize,
    }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.status) params.status = filters.status
    const data = await farmsApi.listFarms(params)
    farms.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载农场列表失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadFarms()
}

function handleReset() {
  filters.keyword = ''
  filters.status = ''
  pagination.page = 1
  loadFarms()
}

function handleSizeChange() {
  pagination.page = 1
  loadFarms()
}

function openCreateFarm() {
  farmDialogMode.value = 'create'
  Object.assign(farmForm, {
    id: null,
    name: '',
    location: '',
    area: null,
    managerName: '',
    contact: '',
    description: '',
    status: 'active',
  })
  farmDialogVisible.value = true
  nextTick(() => farmFormRef.value?.clearValidate())
}

function openEditFarm(row) {
  farmDialogMode.value = 'edit'
  Object.assign(farmForm, {
    id: row.id,
    name: row.name,
    location: row.location,
    area: row.area,
    managerName: row.managerName || '',
    contact: row.contact || '',
    description: row.description || '',
    status: row.status,
  })
  farmDialogVisible.value = true
  nextTick(() => farmFormRef.value?.clearValidate())
}

async function saveFarm() {
  const valid = await farmFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  farmSaving.value = true
  try {
    const payload = {
      name: farmForm.name.trim(),
      location: farmForm.location.trim(),
      area: farmForm.area,
      managerName: farmForm.managerName.trim(),
      contact: farmForm.contact.trim(),
      description: farmForm.description.trim(),
      status: farmForm.status,
    }
    if (farmDialogMode.value === 'create') {
      await farmsApi.createFarm(payload)
      ElMessage.success('农场创建成功')
      pagination.page = 1
    } else {
      await farmsApi.updateFarm(farmForm.id, payload)
      ElMessage.success('农场信息已更新')
    }
    const savedId = farmForm.id
    farmDialogVisible.value = false
    await loadFarms()
    if (areaDrawerVisible.value && String(currentFarmId.value) === String(savedId)) {
      await loadFarmDetail()
    }
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    farmSaving.value = false
  }
}

async function deleteFarmRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除农场“${row.name}”吗？存在区域、设备、种植计划等引用的农场不能删除。`,
      '删除农场',
      {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }

  try {
    await farmsApi.deleteFarm(row.id)
    ElMessage.success('农场已删除')
    if (areaDrawerVisible.value && String(currentFarmId.value) === String(row.id)) {
      areaDrawerVisible.value = false
      currentFarmId.value = null
      currentFarmDetail.value = null
    }
    if (farms.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadFarms()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

async function loadFarmDetail() {
  if (!currentFarmId.value) return
  areaDrawerLoading.value = true
  try {
    currentFarmDetail.value = await farmsApi.getFarm(currentFarmId.value)
  } catch (error) {
    ElMessage.error(error.message || '加载农场详情失败')
    currentFarmDetail.value = null
  } finally {
    areaDrawerLoading.value = false
  }
}

function openAreaDrawer(row) {
  currentFarmId.value = row.id
  currentFarmDetail.value = null
  areaDrawerVisible.value = true
  loadFarmDetail()
}

function openCreateArea() {
  if (!currentFarm.value) return
  areaDialogMode.value = 'create'
  Object.assign(areaForm, {
    id: null,
    name: '',
    area: null,
    location: '',
    description: '',
    status: 'active',
  })
  areaDialogVisible.value = true
  nextTick(() => areaFormRef.value?.clearValidate())
}

function openEditArea(row) {
  areaDialogMode.value = 'edit'
  Object.assign(areaForm, {
    id: row.id,
    name: row.name,
    area: row.area,
    location: row.location || '',
    description: row.description || '',
    status: row.status,
  })
  areaDialogVisible.value = true
  nextTick(() => areaFormRef.value?.clearValidate())
}

async function saveArea() {
  const valid = await areaFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  areaSaving.value = true
  try {
    const payload = {
      farmId: currentFarmId.value,
      name: areaForm.name.trim(),
      area: areaForm.area,
      location: areaForm.location.trim(),
      description: areaForm.description.trim(),
      status: areaForm.status,
    }
    if (areaDialogMode.value === 'create') {
      await farmAreasApi.createFarmArea(payload)
      ElMessage.success('区域创建成功')
    } else {
      await farmAreasApi.updateFarmArea(areaForm.id, payload)
      ElMessage.success('区域信息已更新')
    }
    areaDialogVisible.value = false
    await loadFarmDetail()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    areaSaving.value = false
  }
}

async function deleteAreaRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除区域“${row.name}”吗？已在设备、种植计划等业务中使用的区域不能删除。`,
      '删除区域',
      {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }

  try {
    await farmAreasApi.deleteFarmArea(row.id)
    ElMessage.success('区域已删除')
    await loadFarmDetail()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(loadFarms)
</script>

<style scoped>
.management-page {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.page-toolbar {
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

.keyword-input {
  width: 240px;
}

.filter-select {
  width: 140px;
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

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.span-2 {
  grid-column: 1 / -1;
}

.drawer-heading {
  padding-right: 16px;
}

.drawer-kicker {
  display: block;
  margin-bottom: 5px;
  color: #8fa297;
  font-size: 12px;
  letter-spacing: 1px;
}

.drawer-heading h3 {
  margin: 0;
  color: #203d2e;
  font-size: 20px;
}

.area-drawer {
  min-height: 260px;
}

.drawer-alert {
  margin-bottom: 16px;
  border-radius: 10px;
}

.farm-brief,
.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.farm-brief > div,
.summary-grid > div {
  padding: 12px 14px;
  border-radius: 10px;
  background: #f5f9f6;
}

.farm-brief span,
.summary-grid span {
  display: block;
  margin-bottom: 6px;
  color: #8a9d92;
  font-size: 12px;
}

.farm-brief strong,
.summary-grid strong {
  color: #254736;
  font-size: 14px;
  word-break: break-word;
}

.area-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.area-section-title {
  color: #294b39;
  font-size: 14px;
  font-weight: 600;
}

@media (max-width: 860px) {
  .keyword-input,
  .filter-select {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }

  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: auto;
  }

  .farm-brief,
  .summary-grid {
    grid-template-columns: 1fr 1fr;
  }
}
</style>

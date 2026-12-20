<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="搜索气候场景名称"
            class="keyword-input"
            @keyup.enter="handleSearch"
          >
            <template #prefix><el-icon><Search /></el-icon></template>
          </el-input>
          <el-select v-model="filters.isBuiltin" clearable placeholder="场景类型" class="filter-select">
            <el-option label="内置城市" :value="true" />
            <el-option label="自定义场景" :value="false" />
          </el-select>
          <el-select v-model="filters.status" clearable placeholder="状态" class="filter-select">
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>
        <div class="toolbar-right">
          <el-button v-if="canManage" type="primary" @click="openCreate">
            <el-icon><Plus /></el-icon>
            新增自定义场景
          </el-button>
        </div>
      </div>
      <p class="page-tip">
        内置 29 个代表城市气候与六类灾害概率来自文档A，仅供查询、不可修改删除；任何可浏览气候场景的用户均可按相同字段新增自定义场景，自定义场景仅创建者与管理员可编辑、停用或删除，被农场引用后不可删除。
      </p>
    </el-card>

    <el-card shadow="never" class="page-card">
      <div class="card-head">
        <div>
          <strong>气候场景列表</strong>
          <small>共 {{ total }} 个场景</small>
        </div>
      </div>
      <el-table v-loading="loading" :data="climates" stripe empty-text="暂无气候场景">
        <el-table-column label="场景名称" min-width="170">
          <template #default="{ row }">
            <div class="cell-stack">
              <strong>{{ row.name }}</strong>
              <small>{{ row.description || '-' }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="100">
          <template #default="{ row }">
            <el-tag :type="row.isBuiltin ? 'success' : 'warning'" size="small" effect="plain">
              {{ row.isBuiltin ? '内置城市' : '自定义' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="创建人" min-width="110">
          <template #default="{ row }">{{ row.isBuiltin ? '文档A' : row.ownerName || row.ownerUserName || row.ownerUserId || '-' }}</template>
        </el-table-column>
        <el-table-column label="来源" min-width="100">
          <template #default="{ row }">{{ row.source || (row.isBuiltin ? '文档A' : '自定义') }}</template>
        </el-table-column>
        <el-table-column label="状态" width="82">
          <template #default="{ row }">
            <el-tag :type="row.status === 'disabled' ? 'info' : 'success'" size="small">
              {{ row.status === 'disabled' ? '停用' : '启用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="被农场引用" width="105">
          <template #default="{ row }">{{ row.farmCount ?? row.referencedFarmCount ?? '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="215" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button link type="primary" @click="openDetail(row)">详情</el-button>
              <template v-if="canEditRow(row)">
                <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
                <el-button link :type="row.status === 'active' ? 'warning' : 'success'" @click="toggleStatus(row)">
                  {{ row.status === 'active' ? '停用' : '启用' }}
                </el-button>
                <el-button link type="danger" @click="deleteRow(row)">删除</el-button>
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
          @current-change="loadClimates"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="editVisible"
      :title="form.id ? '编辑自定义气候场景' : '新增自定义气候场景'"
      width="880px"
      destroy-on-close
      top="6vh"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <div class="form-grid">
          <el-form-item label="场景名称" prop="name">
            <el-input v-model="form.name" maxlength="100" placeholder="请输入自定义气候场景名称" />
          </el-form-item>
          <el-form-item v-if="form.id" label="状态" prop="status">
            <el-select v-model="form.status" style="width: 100%">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </el-form-item>
          <el-form-item label="场景说明" prop="description" class="span-2">
            <el-input v-model="form.description" maxlength="255" placeholder="选填，说明模拟环境来源或特点" />
          </el-form-item>
        </div>

        <el-tabs v-model="seasonTab" class="season-tabs">
          <el-tab-pane v-for="season in SEASON_OPTIONS" :key="season.value" :label="season.label" :name="season.value">
            <div class="season-title">四季气候指标（7项）</div>
            <div class="season-grid">
              <el-form-item
                v-for="field in CLIMATE_SEASON_FIELDS"
                :key="field.key"
                :label="`${field.label}${field.unit ? '（' + field.unit + '）' : ''}`"
              >
                <el-input-number
                  v-model="form.seasons[season.value][field.key]"
                  :precision="2"
                  :value-on-clear="null"
                  :min="field.key === 'ph' ? 0 : undefined"
                  :max="field.key === 'ph' ? 14 : undefined"
                  controls-position="right"
                  style="width: 100%"
                />
              </el-form-item>
            </div>
            <div class="season-title">灾害季节概率（%，0—100）</div>
            <div class="season-grid">
              <el-form-item
                v-for="field in CLIMATE_HAZARD_FIELDS"
                :key="field.key"
                :label="`${field.label}概率（%）`"
              >
                <el-input-number
                  v-model="form.hazards[season.value][field.key]"
                  :precision="2"
                  :min="0"
                  :max="100"
                  :value-on-clear="null"
                  controls-position="right"
                  style="width: 100%"
                />
              </el-form-item>
            </div>
          </el-tab-pane>
        </el-tabs>
        <p class="form-tip">
          四季 7 项指标与六类灾害概率均需完整填写；数值范围：概率 0—100，pH 0—14，其余指标需为有限数值。保存后只影响之后的运行，历史运行通过运行快照复现。
        </p>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailVisible" title="气候场景详情" size="760px" destroy-on-close>
      <div v-loading="detailLoading" class="detail-body">
        <ExternalEnvironmentPanel v-if="detail" :climate="detail" />
        <el-empty v-else-if="!detailLoading" description="暂无气候场景信息" :image-size="80" />
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as climateLocationsApi from '@/api/climateLocations'
import ExternalEnvironmentPanel from '@/components/farm/ExternalEnvironmentPanel.vue'
import { useAuthStore } from '@/stores/auth'
import { pageOf } from '@/utils/list'
import {
  CLIMATE_HAZARD_FIELDS,
  CLIMATE_SEASON_FIELDS,
  SEASON_OPTIONS,
} from '@/utils/v2'

const authStore = useAuthStore()

const loading = ref(false)
const climates = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ keyword: '', isBuiltin: null, status: '' })

const editVisible = ref(false)
const saving = ref(false)
const formRef = ref()
const seasonTab = ref('spring')
const form = reactive({ id: null, name: '', description: '', status: 'active', seasons: {}, hazards: {} })

const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref(null)

const canManage = computed(
  () =>
    authStore.can('climate:view') ||
    authStore.can('climate:manage') ||
    authStore.can('climate:create') ||
    authStore.can('climate:update') ||
    authStore.can('admin:climates'),
)

function canEditRow(row) {
  if (!row || row.isBuiltin) return false
  if (row.canEdit === true) return true
  if (
    authStore.can('climate:manage') ||
    authStore.can('climate:update') ||
    authStore.can('admin:climates')
  ) {
    return true
  }
  if (row.isOwner === true || row.isOwner === 1) return true
  return Boolean(
    authStore.user?.id &&
      row.ownerUserId !== null &&
      row.ownerUserId !== undefined &&
      String(row.ownerUserId) === String(authStore.user.id),
  )
}

const rules = {
  name: [
    { required: true, whitespace: true, message: '请输入场景名称', trigger: 'blur' },
    { max: 100, message: '名称不能超过 100 个字符', trigger: 'blur' },
  ],
  description: [{ max: 255, message: '说明不能超过 255 个字符', trigger: 'blur' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
}

function createEmptySeasonMap() {
  const map = {}
  SEASON_OPTIONS.forEach((season) => {
    map[season.value] = {}
    CLIMATE_SEASON_FIELDS.forEach((field) => {
      map[season.value][field.key] = null
    })
  })
  return map
}

function createEmptyHazardMap() {
  const map = {}
  SEASON_OPTIONS.forEach((season) => {
    map[season.value] = {}
    CLIMATE_HAZARD_FIELDS.forEach((field) => {
      map[season.value][field.key] = 0
    })
  })
  return map
}

function numOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

function normalizeSeasonMap(source) {
  const map = createEmptySeasonMap()
  if (!source) return map
  let rows = []
  if (Array.isArray(source)) rows = source
  else if (typeof source === 'object') {
    rows = Object.entries(source).map(([season, value]) => ({
      season,
      ...(typeof value === 'object' && value ? value : {}),
    }))
  }
  rows.forEach((row) => {
    const key = row.season || row.seasonCode
    if (!map[key]) return
    CLIMATE_SEASON_FIELDS.forEach((field) => {
      map[key][field.key] = numOrNull(row[field.key] ?? row[toSnake(field.key)])
    })
  })
  return map
}

function normalizeHazardMap(source) {
  const map = createEmptyHazardMap()
  if (!source) return map
  let rows = []
  if (Array.isArray(source)) rows = source
  else if (typeof source === 'object') {
    rows = Object.entries(source).map(([season, value]) => ({
      season,
      ...(typeof value === 'object' && value ? value : {}),
    }))
  }
  rows.forEach((row) => {
    const key = row.season || row.seasonCode
    if (!map[key]) return
    CLIMATE_HAZARD_FIELDS.forEach((field) => {
      const value = row[field.key] ?? row[toSnake(field.key)]
      map[key][field.key] = value === null || value === undefined || value === '' ? null : Number(value)
    })
  })
  return map
}

function toSnake(key) {
  return key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)
}

async function loadClimates() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.isBuiltin !== null && filters.isBuiltin !== '') params.isBuiltin = filters.isBuiltin
    if (filters.status) params.status = filters.status
    const data = await climateLocationsApi.listClimateLocations(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    climates.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载气候场景失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadClimates()
}

function handleReset() {
  Object.assign(filters, { keyword: '', isBuiltin: null, status: '' })
  pagination.page = 1
  loadClimates()
}

function handleSizeChange() {
  pagination.page = 1
  loadClimates()
}

function resetForm() {
  Object.assign(form, {
    id: null,
    name: '',
    description: '',
    status: 'active',
    seasons: createEmptySeasonMap(),
    hazards: createEmptyHazardMap(),
  })
  seasonTab.value = 'spring'
}

function openCreate() {
  resetForm()
  editVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

async function openEdit(row) {
  resetForm()
  try {
    const data = await climateLocationsApi.getClimateLocation(row.id)
    const item = data?.climateLocation || data?.climate || data || row
    Object.assign(form, {
      id: row.id,
      name: item.name || row.name || '',
      description: item.description || row.description || '',
      status: item.status || row.status || 'active',
      seasons: normalizeSeasonMap(
        item.seasons || item.seasonProfiles || item.climateSeasons || item.season_profiles,
      ),
      hazards: normalizeHazardMap(
        item.hazards || item.hazardProfiles || item.climateHazards || item.hazard_profiles,
      ),
    })
  } catch (error) {
    ElMessage.error(error.message || '加载气候场景详情失败')
    return
  }
  editVisible.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function validateSeasonForms() {
  for (const season of SEASON_OPTIONS) {
    const seasonData = form.seasons[season.value] || {}
    for (const field of CLIMATE_SEASON_FIELDS) {
      const value = seasonData[field.key]
      if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
        return `${season.label}的${field.label}未填写或不是有效数值`
      }
      if (field.key === 'ph' && (Number(value) < 0 || Number(value) > 14)) {
        return `${season.label}的pH需在 0—14 之间`
      }
    }
    const hazardData = form.hazards[season.value] || {}
    for (const field of CLIMATE_HAZARD_FIELDS) {
      const value = hazardData[field.key]
      if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
        return `${season.label}的${field.label}概率未填写或不是有效数值`
      }
      if (Number(value) < 0 || Number(value) > 100) {
        return `${season.label}的${field.label}概率需在 0—100 之间`
      }
    }
  }
  return ''
}

async function save() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  const validationError = validateSeasonForms()
  if (validationError) {
    ElMessage.warning(validationError)
    return
  }
  saving.value = true
  try {
    const seasons = SEASON_OPTIONS.map((season) => ({
      season: season.value,
      ...CLIMATE_SEASON_FIELDS.reduce((acc, field) => {
        acc[field.key] = Number(form.seasons[season.value][field.key])
        return acc
      }, {}),
    }))
    const hazards = SEASON_OPTIONS.map((season) => ({
      season: season.value,
      ...CLIMATE_HAZARD_FIELDS.reduce((acc, field) => {
        acc[field.key] = Number(form.hazards[season.value][field.key])
        return acc
      }, {}),
    }))
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      seasons,
      hazards,
    }
    if (form.id) {
      payload.status = form.status
      await climateLocationsApi.updateClimateLocation(form.id, payload)
      ElMessage.success('自定义气候场景已更新')
    } else {
      await climateLocationsApi.createClimateLocation(payload)
      ElMessage.success('自定义气候场景已创建')
    }
    editVisible.value = false
    await loadClimates()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

async function toggleStatus(row) {
  const next = row.status === 'active' ? 'disabled' : 'active'
  const label = next === 'active' ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `确定${label}气候场景“${row.name}”吗？停用后不再允许新农场/新配置版本选用，已有历史数据保留。`,
      `${label}气候场景`,
      { type: 'warning', confirmButtonText: label, cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await climateLocationsApi.updateClimateLocationStatus(row.id, next)
    ElMessage.success(`气候场景已${label}`)
    await loadClimates()
  } catch (error) {
    ElMessage.error(error.message || '操作失败，请稍后重试')
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除自定义气候场景“${row.name}”吗？被农场引用时不可删除，可改为停用。`,
      '删除气候场景',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await climateLocationsApi.deleteClimateLocation(row.id)
    ElMessage.success('气候场景已删除')
    await loadClimates()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

async function openDetail(row) {
  detail.value = row
  detailVisible.value = true
  detailLoading.value = true
  try {
    const data = await climateLocationsApi.getClimateLocation(row.id)
    detail.value = data?.climateLocation || data?.climate || data || row
  } catch (error) {
    ElMessage.error(error.message || '加载气候场景详情失败')
  } finally {
    detailLoading.value = false
  }
}

onMounted(loadClimates)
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
  width: 130px;
}

.page-tip {
  margin: 12px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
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

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cell-stack strong {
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

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.span-2 {
  grid-column: 1 / -1;
}

.season-tabs {
  margin-top: 4px;
}

.season-title {
  margin: 8px 0 10px;
  color: #355543;
  font-size: 13px;
  font-weight: 600;
}

.season-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 14px;
}

.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.detail-body {
  min-height: 220px;
  padding: 0 4px 16px;
}

@media (max-width: 860px) {
  .keyword-input,
  .filter-select {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }

  .form-grid,
  .season-grid {
    grid-template-columns: 1fr;
  }
}
</style>

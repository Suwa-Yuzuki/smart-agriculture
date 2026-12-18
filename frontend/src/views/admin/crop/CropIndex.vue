<template>
  <div class="management-page">
    <el-card shadow="never" class="page-card">
      <el-tabs v-model="activeTab" class="crop-tabs">
        <el-tab-pane label="作物档案" name="crops">
          <div class="tab-toolbar">
            <div class="toolbar-left">
              <el-input
                v-model="cropFilters.keyword"
                clearable
                placeholder="搜索作物名称或品种"
                class="keyword-input"
                @keyup.enter="handleCropSearch"
              >
                <template #prefix>
                  <el-icon><Search /></el-icon>
                </template>
              </el-input>
              <el-select
                v-model="cropFilters.categoryId"
                clearable
                placeholder="作物分类"
                class="filter-select"
              >
                <el-option
                  v-for="category in categories"
                  :key="category.id"
                  :label="category.name"
                  :value="category.id"
                />
              </el-select>
              <el-select
                v-model="cropFilters.status"
                clearable
                placeholder="状态"
                class="filter-select"
              >
                <el-option label="启用" value="active" />
                <el-option label="停用" value="disabled" />
              </el-select>
              <el-button type="primary" @click="handleCropSearch">查询</el-button>
              <el-button @click="handleCropReset">重置</el-button>
            </div>
            <div class="toolbar-right">
              <el-tooltip
                :disabled="canCreateCrop && categories.length > 0"
                content="需要作物新增权限，并先创建至少一个作物分类"
                placement="top"
              >
                <span>
                  <el-button
                    v-if="canCreateCrop"
                    type="primary"
                    :disabled="categories.length === 0"
                    @click="openCreateCrop"
                  >
                    <el-icon><Plus /></el-icon>
                    新增作物
                  </el-button>
                </span>
              </el-tooltip>
            </div>
          </div>

          <el-table v-loading="cropLoading" :data="crops" stripe empty-text="暂无作物档案">
            <el-table-column label="作物" min-width="180">
              <template #default="{ row }">
                <div class="crop-name-cell">
                  <strong>{{ row.name }}</strong>
                  <small>{{ row.variety || '未填写品种' }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="所属分类" min-width="140">
              <template #default="{ row }">{{ row.categoryName || '-' }}</template>
            </el-table-column>
            <el-table-column label="生长周期" width="110">
              <template #default="{ row }">
                {{ row.growthCycleDays ? `${row.growthCycleDays} 天` : '-' }}
              </template>
            </el-table-column>
            <el-table-column label="状态" width="86">
              <template #default="{ row }">
                <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
                  {{ row.status === 'active' ? '启用' : '停用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="200" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-button link type="primary" @click="openCropDetail(row)">查看</el-button>
                  <el-button v-if="canUpdateCrop" link type="primary" @click="openEditCrop(row)">
                    编辑
                  </el-button>
                  <el-button v-if="canDeleteCrop" link type="danger" @click="deleteCropRow(row)">
                    删除
                  </el-button>
                </div>
              </template>
            </el-table-column>
          </el-table>

          <div class="pagination-bar">
            <el-pagination
              v-model:current-page="cropPagination.page"
              v-model:page-size="cropPagination.pageSize"
              :page-sizes="[10, 20, 50]"
              :total="cropTotal"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleCropSizeChange"
              @current-change="loadCrops"
            />
          </div>
        </el-tab-pane>

        <el-tab-pane label="作物分类" name="categories">
          <div class="tab-toolbar">
            <div class="tb-hint">分类按排序号升序、名称升序展示；已有作物引用的分类不能删除。</div>
            <div class="toolbar-right">
              <el-button v-if="canCreateCategory" type="primary" @click="openCreateCategory">
                <el-icon><Plus /></el-icon>
                新增分类
              </el-button>
            </div>
          </div>

          <el-table
            v-loading="categoriesLoading"
            :data="categories"
            stripe
            empty-text="暂无作物分类"
          >
            <el-table-column prop="sort" label="排序号" width="90" />
            <el-table-column prop="name" label="分类名称" min-width="160" />
            <el-table-column label="分类说明" min-width="280" show-overflow-tooltip>
              <template #default="{ row }">{{ row.description || '-' }}</template>
            </el-table-column>
            <el-table-column prop="cropCount" label="作物数" width="90" />
            <el-table-column label="操作" width="170" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-button
                    v-if="canUpdateCategory"
                    link
                    type="primary"
                    @click="openEditCategory(row)"
                  >
                    编辑
                  </el-button>
                  <el-tooltip
                    v-if="canDeleteCategory"
                    :disabled="row.cropCount === 0"
                    content="该分类下存在作物档案，不能删除"
                    placement="top"
                  >
                    <span>
                      <el-button
                        link
                        type="danger"
                        :disabled="row.cropCount > 0"
                        @click="deleteCategoryRow(row)"
                      >
                        删除
                      </el-button>
                    </span>
                  </el-tooltip>
                </div>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </el-card>

    <el-dialog
      v-model="cropDialogVisible"
      :title="cropDialogMode === 'create' ? '新增作物' : '编辑作物'"
      width="800px"
      destroy-on-close
    >
      <el-form ref="cropFormRef" :model="cropForm" :rules="cropRules" label-position="top">
        <div class="crop-form-grid">
          <el-form-item label="所属分类" prop="categoryId">
            <el-select
              v-model="cropForm.categoryId"
              filterable
              placeholder="请选择作物分类"
              style="width: 100%"
            >
              <el-option
                v-for="category in categories"
                :key="category.id"
                :label="category.name"
                :value="category.id"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="作物名称" prop="name">
            <el-input v-model="cropForm.name" maxlength="100" placeholder="请输入作物名称" />
          </el-form-item>
          <el-form-item label="品种" prop="variety">
            <el-input
              v-model="cropForm.variety"
              maxlength="100"
              placeholder="选填，例如：粉果、青皮"
            />
          </el-form-item>
          <el-form-item label="生长周期（天）">
            <el-input-number
              v-model="cropForm.growthCycleDays"
              :min="1"
              :max="36500"
              :precision="0"
              :step="1"
              :value-on-clear="null"
              controls-position="right"
              placeholder="选填"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="状态" prop="status">
            <el-select v-model="cropForm.status" style="width: 100%">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </el-form-item>
        </div>

        <div class="form-section-title">
          适种条件
          <small>可只填写一侧；两侧都填写时，下限必须小于上限</small>
        </div>
        <div class="crop-form-grid">
          <el-form-item label="适宜温度下限（℃）">
            <el-input-number
              v-model="cropForm.suitableTempMin"
              :min="-999.99"
              :max="999.99"
              :precision="2"
              :step="0.5"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="适宜温度上限（℃）" prop="suitableTempMax">
            <el-input-number
              v-model="cropForm.suitableTempMax"
              :min="-999.99"
              :max="999.99"
              :precision="2"
              :step="0.5"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="适宜湿度下限（%）">
            <el-input-number
              v-model="cropForm.suitableHumidityMin"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="适宜湿度上限（%）" prop="suitableHumidityMax">
            <el-input-number
              v-model="cropForm.suitableHumidityMax"
              :min="0"
              :max="100"
              :precision="2"
              :step="1"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="适宜光照下限（lx）">
            <el-input-number
              v-model="cropForm.suitableLightMin"
              :min="0"
              :max="99999999.99"
              :precision="2"
              :step="100"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="适宜光照上限（lx）" prop="suitableLightMax">
            <el-input-number
              v-model="cropForm.suitableLightMax"
              :min="0"
              :max="99999999.99"
              :precision="2"
              :step="100"
              :value-on-clear="null"
              controls-position="right"
              placeholder="不限"
              style="width: 100%"
            />
          </el-form-item>
        </div>

        <el-form-item label="种植要求" prop="requirements">
          <el-input
            v-model="cropForm.requirements"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            placeholder="选填，填写田间管理、水肥或环境建议"
          />
        </el-form-item>
        <p class="form-tip">种植要求仅供参考，不参与预警判断；环境预警只使用环境阈值配置。</p>
      </el-form>
      <template #footer>
        <el-button @click="cropDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="cropSaving" @click="saveCrop">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="categoryDialogVisible"
      :title="categoryDialogMode === 'create' ? '新增作物分类' : '编辑作物分类'"
      width="520px"
      destroy-on-close
    >
      <el-form
        ref="categoryFormRef"
        :model="categoryForm"
        :rules="categoryRules"
        label-position="top"
      >
        <el-form-item label="分类名称" prop="name">
          <el-input v-model="categoryForm.name" maxlength="50" placeholder="请输入分类名称" />
        </el-form-item>
        <el-form-item label="排序号" prop="sort">
          <el-input-number
            v-model="categoryForm.sort"
            :min="0"
            :max="999999999"
            :precision="0"
            :step="1"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="分类说明" prop="description">
          <el-input
            v-model="categoryForm.description"
            type="textarea"
            :rows="3"
            maxlength="255"
            show-word-limit
            placeholder="选填"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="categoryDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="categorySaving" @click="saveCategory"> 保存 </el-button>
      </template>
    </el-dialog>

    <CropDetailDrawer v-model="detailVisible" :crop="detailCrop" />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as cropCategoriesApi from '@/api/cropCategories'
import * as cropsApi from '@/api/crops'
import CropDetailDrawer from '@/components/CropDetailDrawer.vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
const activeTab = ref('crops')

const cropLoading = ref(false)
const crops = ref([])
const cropTotal = ref(0)
const cropPagination = reactive({ page: 1, pageSize: 10 })
const cropFilters = reactive({ keyword: '', categoryId: null, status: '' })

const categoriesLoading = ref(false)
const categories = ref([])

const cropDialogVisible = ref(false)
const cropDialogMode = ref('create')
const cropFormRef = ref()
const cropSaving = ref(false)
const cropForm = reactive({
  id: null,
  categoryId: null,
  name: '',
  variety: '',
  growthCycleDays: null,
  suitableTempMin: null,
  suitableTempMax: null,
  suitableHumidityMin: null,
  suitableHumidityMax: null,
  suitableLightMin: null,
  suitableLightMax: null,
  requirements: '',
  status: 'active',
})

const categoryDialogVisible = ref(false)
const categoryDialogMode = ref('create')
const categoryFormRef = ref()
const categorySaving = ref(false)
const categoryForm = reactive({
  id: null,
  name: '',
  description: '',
  sort: 0,
})

const detailVisible = ref(false)
const detailCrop = ref(null)

const canCreateCrop = computed(() => authStore.can('crop:create'))
const canUpdateCrop = computed(() => authStore.can('crop:update'))
const canDeleteCrop = computed(() => authStore.can('crop:delete'))
const canCreateCategory = computed(() => authStore.can('crop-category:create'))
const canUpdateCategory = computed(() => authStore.can('crop-category:update'))
const canDeleteCategory = computed(() => authStore.can('crop-category:delete'))

function rangeMaxValidator(minField, label) {
  return (_rule, value, callback) => {
    const min = cropForm[minField]
    if (
      value !== null &&
      value !== undefined &&
      min !== null &&
      min !== undefined &&
      !(Number(min) < Number(value))
    ) {
      callback(new Error(`${label}上限必须大于下限`))
      return
    }
    callback()
  }
}

const cropRules = {
  categoryId: [{ required: true, message: '请选择作物分类', trigger: 'change' }],
  name: [
    { required: true, message: '请输入作物名称', trigger: 'blur' },
    { max: 100, message: '作物名称不能超过 100 个字符', trigger: 'blur' },
  ],
  variety: [{ max: 100, message: '品种不能超过 100 个字符', trigger: 'blur' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
  suitableTempMax: [
    { validator: rangeMaxValidator('suitableTempMin', '适宜温度'), trigger: ['blur', 'change'] },
  ],
  suitableHumidityMax: [
    {
      validator: rangeMaxValidator('suitableHumidityMin', '适宜湿度'),
      trigger: ['blur', 'change'],
    },
  ],
  suitableLightMax: [
    { validator: rangeMaxValidator('suitableLightMin', '适宜光照'), trigger: ['blur', 'change'] },
  ],
}

const categoryRules = {
  name: [
    { required: true, message: '请输入分类名称', trigger: 'blur' },
    { max: 50, message: '分类名称不能超过 50 个字符', trigger: 'blur' },
  ],
  description: [{ max: 255, message: '分类说明不能超过 255 个字符', trigger: 'blur' }],
}

async function loadCategories() {
  categoriesLoading.value = true
  try {
    const data = await cropCategoriesApi.listCropCategories()
    categories.value = data.list || []
  } catch (error) {
    ElMessage.error(error.message || '加载作物分类失败')
  } finally {
    categoriesLoading.value = false
  }
}

async function loadCrops() {
  cropLoading.value = true
  try {
    const params = {
      page: cropPagination.page,
      pageSize: cropPagination.pageSize,
    }
    if (cropFilters.keyword.trim()) params.keyword = cropFilters.keyword.trim()
    if (cropFilters.categoryId) params.categoryId = cropFilters.categoryId
    if (cropFilters.status) params.status = cropFilters.status
    const data = await cropsApi.listCrops(params)
    crops.value = data.list || []
    cropTotal.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载作物档案失败')
  } finally {
    cropLoading.value = false
  }
}

function handleCropSearch() {
  cropPagination.page = 1
  loadCrops()
}

function handleCropReset() {
  cropFilters.keyword = ''
  cropFilters.categoryId = null
  cropFilters.status = ''
  cropPagination.page = 1
  loadCrops()
}

function handleCropSizeChange() {
  cropPagination.page = 1
  loadCrops()
}

function openCreateCrop() {
  if (categories.value.length === 0) {
    ElMessage.warning('请先创建至少一个作物分类')
    return
  }
  cropDialogMode.value = 'create'
  Object.assign(cropForm, {
    id: null,
    categoryId: null,
    name: '',
    variety: '',
    growthCycleDays: null,
    suitableTempMin: null,
    suitableTempMax: null,
    suitableHumidityMin: null,
    suitableHumidityMax: null,
    suitableLightMin: null,
    suitableLightMax: null,
    requirements: '',
    status: 'active',
  })
  cropDialogVisible.value = true
  nextTick(() => cropFormRef.value?.clearValidate())
}

function openEditCrop(row) {
  cropDialogMode.value = 'edit'
  Object.assign(cropForm, {
    id: row.id,
    categoryId: row.categoryId,
    name: row.name,
    variety: row.variety || '',
    growthCycleDays: row.growthCycleDays,
    suitableTempMin: row.suitableTempMin,
    suitableTempMax: row.suitableTempMax,
    suitableHumidityMin: row.suitableHumidityMin,
    suitableHumidityMax: row.suitableHumidityMax,
    suitableLightMin: row.suitableLightMin,
    suitableLightMax: row.suitableLightMax,
    requirements: row.requirements || '',
    status: row.status,
  })
  cropDialogVisible.value = true
  nextTick(() => cropFormRef.value?.clearValidate())
}

async function saveCrop() {
  const valid = await cropFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  cropSaving.value = true
  try {
    const payload = {
      categoryId: cropForm.categoryId,
      name: cropForm.name.trim(),
      variety: cropForm.variety.trim(),
      growthCycleDays: cropForm.growthCycleDays ?? null,
      suitableTempMin: cropForm.suitableTempMin ?? null,
      suitableTempMax: cropForm.suitableTempMax ?? null,
      suitableHumidityMin: cropForm.suitableHumidityMin ?? null,
      suitableHumidityMax: cropForm.suitableHumidityMax ?? null,
      suitableLightMin: cropForm.suitableLightMin ?? null,
      suitableLightMax: cropForm.suitableLightMax ?? null,
      requirements: cropForm.requirements.trim(),
      status: cropForm.status,
    }
    if (cropDialogMode.value === 'create') {
      await cropsApi.createCrop(payload)
      ElMessage.success('作物创建成功')
      cropPagination.page = 1
    } else {
      await cropsApi.updateCrop(cropForm.id, payload)
      ElMessage.success('作物信息已更新')
    }
    cropDialogVisible.value = false
    await Promise.all([loadCrops(), loadCategories()])
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    cropSaving.value = false
  }
}

async function deleteCropRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除作物“${row.name}”吗？被种植计划或种植批次引用的作物不能删除。`,
      '删除作物',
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
    await cropsApi.deleteCrop(row.id)
    ElMessage.success('作物已删除')
    if (crops.value.length === 1 && cropPagination.page > 1) {
      cropPagination.page -= 1
    }
    await Promise.all([loadCrops(), loadCategories()])
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

async function openCropDetail(row) {
  detailCrop.value = row
  detailVisible.value = true
  try {
    const data = await cropsApi.getCrop(row.id)
    detailCrop.value = data.crop
  } catch (error) {
    ElMessage.error(error.message || '加载作物详情失败')
  }
}

function openCreateCategory() {
  categoryDialogMode.value = 'create'
  Object.assign(categoryForm, {
    id: null,
    name: '',
    description: '',
    sort: 0,
  })
  categoryDialogVisible.value = true
  nextTick(() => categoryFormRef.value?.clearValidate())
}

function openEditCategory(row) {
  categoryDialogMode.value = 'edit'
  Object.assign(categoryForm, {
    id: row.id,
    name: row.name,
    description: row.description || '',
    sort: row.sort,
  })
  categoryDialogVisible.value = true
  nextTick(() => categoryFormRef.value?.clearValidate())
}

async function saveCategory() {
  const valid = await categoryFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  categorySaving.value = true
  try {
    const payload = {
      name: categoryForm.name.trim(),
      description: categoryForm.description.trim(),
      sort: categoryForm.sort ?? 0,
    }
    if (categoryDialogMode.value === 'create') {
      await cropCategoriesApi.createCropCategory(payload)
      ElMessage.success('作物分类创建成功')
    } else {
      await cropCategoriesApi.updateCropCategory(categoryForm.id, payload)
      ElMessage.success('作物分类已更新')
    }
    categoryDialogVisible.value = false
    await Promise.all([loadCategories(), loadCrops()])
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    categorySaving.value = false
  }
}

async function deleteCategoryRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除作物分类“${row.name}”吗？分类下存在作物档案时不能删除。`,
      '删除作物分类',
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
    await cropCategoriesApi.deleteCropCategory(row.id)
    ElMessage.success('作物分类已删除')
    if (String(cropFilters.categoryId) === String(row.id)) {
      cropFilters.categoryId = null
      cropPagination.page = 1
    }
    await Promise.all([loadCategories(), loadCrops()])
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  await Promise.all([loadCategories(), loadCrops()])
})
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

.crop-tabs :deep(.el-tabs__header) {
  margin-bottom: 18px;
}

.tab-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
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

.tb-hint {
  color: #8b9e93;
  font-size: 13px;
}

.crop-name-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.crop-name-cell strong {
  color: #274836;
  font-size: 14px;
}

.crop-name-cell small {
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

.crop-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.form-section-title {
  margin: 6px 0 14px;
  padding-top: 14px;
  border-top: 1px solid #edf2ee;
  color: #284b39;
  font-size: 14px;
  font-weight: 600;
}

.form-section-title small {
  margin-left: 10px;
  color: #94a49b;
  font-size: 12px;
  font-weight: 400;
}

.form-tip {
  margin: 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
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

  .crop-form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

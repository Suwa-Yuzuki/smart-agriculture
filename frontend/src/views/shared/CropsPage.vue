<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="作物档案" name="crops">
          <div class="toolbar">
            <div class="toolbar-left">
              <el-input
                v-model="cropFilters.keyword"
                clearable
                placeholder="搜索作物名称或品种"
                class="keyword-input"
                @keyup.enter="searchCrops"
              >
                <template #prefix><el-icon><Search /></el-icon></template>
              </el-input>
              <el-select
                v-model="cropFilters.categoryId"
                clearable
                filterable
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
              <el-select v-model="cropFilters.status" clearable placeholder="状态" class="filter-select">
                <el-option label="启用" value="active" />
                <el-option label="停用" value="disabled" />
              </el-select>
              <el-button type="primary" @click="searchCrops">查询</el-button>
              <el-button @click="resetCrops">重置</el-button>
            </div>
            <div class="toolbar-right">
              <el-button v-if="canManage" type="primary" @click="openCreateCrop">
                <el-icon><Plus /></el-icon>
                新增作物
              </el-button>
            </div>
          </div>

          <el-table v-loading="cropLoading" :data="crops" stripe empty-text="暂无作物档案">
            <el-table-column label="作物" min-width="180">
              <template #default="{ row }">
                <div class="cell-stack">
                  <strong>{{ row.name }}</strong>
                  <small>{{ row.variety || '未填写品种/类型' }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="所属分类" min-width="130">
              <template #default="{ row }">{{ row.categoryName || '-' }}</template>
            </el-table-column>
            <el-table-column label="生长周期" width="100">
              <template #default="{ row }">{{ row.growthCycleDays ? `${row.growthCycleDays} 天` : '-' }}</template>
            </el-table-column>
            <el-table-column label="预计亩产（均值 / 区间）" min-width="165">
              <template #default="{ row }">{{ yieldText(row) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="82">
              <template #default="{ row }">
                <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
                  {{ row.status === 'active' ? '启用' : '停用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="参考版本" width="105">
              <template #default="{ row }">{{ row.referenceVersion || '-' }}</template>
            </el-table-column>
            <el-table-column label="操作" width="190" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-button link type="primary" @click="openCropDetail(row)">详情</el-button>
                  <el-button v-if="canManage" link type="primary" @click="openEditCrop(row)">编辑</el-button>
                  <el-button v-if="canManage" link type="danger" @click="deleteCrop(row)">删除</el-button>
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
          <p class="page-tip">
            作物档案以文档A/B导入为主、人工维护为补充；被区域、配置或批次引用的作物不可删除，可停用。保存后写入 reference_version。
          </p>
        </el-tab-pane>

        <el-tab-pane label="作物分类" name="categories">
          <div class="toolbar">
            <div class="toolbar-left">
              <span class="page-tip">分类按排序号升序展示；已有作物引用的分类不可删除。</span>
            </div>
            <div class="toolbar-right">
              <el-button v-if="canManage" type="primary" @click="openCreateCategory">
                <el-icon><Plus /></el-icon>
                新增分类
              </el-button>
            </div>
          </div>

          <el-table v-loading="categoryLoading" :data="categories" stripe empty-text="暂无作物分类">
            <el-table-column label="排序号" width="85">
              <template #default="{ row }">{{ row.sortNo ?? row.sort ?? '-' }}</template>
            </el-table-column>
            <el-table-column label="分类名称" min-width="160">
              <template #default="{ row }">{{ row.name }}</template>
            </el-table-column>
            <el-table-column label="分类说明" min-width="260" show-overflow-tooltip>
              <template #default="{ row }">{{ row.description || '-' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="82">
              <template #default="{ row }">
                <el-tag :type="row.status === 'disabled' ? 'info' : 'success'" size="small">
                  {{ row.status === 'disabled' ? '停用' : '启用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="作物数" width="85">
              <template #default="{ row }">{{ row.cropCount ?? '-' }}</template>
            </el-table-column>
            <el-table-column label="操作" width="130" fixed="right">
              <template #default="{ row }">
                <div class="row-actions">
                  <el-button v-if="canManage" link type="primary" @click="openEditCategory(row)">编辑</el-button>
                  <el-button v-if="canManage" link type="danger" @click="deleteCategory(row)">删除</el-button>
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
      width="860px"
      destroy-on-close
    >
      <el-form ref="cropFormRef" :model="cropForm" :rules="cropRules" label-position="top">
        <div class="form-grid">
          <el-form-item label="所属分类" prop="categoryId">
            <el-select v-model="cropForm.categoryId" filterable placeholder="请选择作物分类" style="width: 100%">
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
          <el-form-item label="品种 / 类型" prop="variety">
            <el-input v-model="cropForm.variety" maxlength="100" placeholder="选填，如南粳9108" />
          </el-form-item>
          <el-form-item label="生长周期（天）" prop="growthCycleDays">
            <el-input-number
              v-model="cropForm.growthCycleDays"
              :min="1"
              :max="36500"
              :precision="0"
              :value-on-clear="null"
              controls-position="right"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="预计亩产均值（kg/亩）" prop="yieldMean">
            <el-input-number
              v-model="cropForm.yieldMean"
              :min="0"
              :max="9999999999.99"
              :precision="2"
              :value-on-clear="null"
              controls-position="right"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="预计亩产最低（kg/亩）" prop="yieldMin">
            <el-input-number
              v-model="cropForm.yieldMin"
              :min="0"
              :max="9999999999.99"
              :precision="2"
              :value-on-clear="null"
              controls-position="right"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="预计亩产最高（kg/亩）" prop="yieldMax">
            <el-input-number
              v-model="cropForm.yieldMax"
              :min="0"
              :max="9999999999.99"
              :precision="2"
              :value-on-clear="null"
              controls-position="right"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="状态" prop="status">
            <el-select v-model="cropForm.status" style="width: 100%">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </el-form-item>
          <el-form-item label="参考版本">
            <el-input :model-value="cropForm.referenceVersion || '保存后由服务端写入'" disabled />
          </el-form-item>
        </div>

        <el-form-item label="种植要求" prop="requirements">
          <el-input
            v-model="cropForm.requirements"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            placeholder="种植要求，将默认带入区域的种植注意事项"
          />
        </el-form-item>

        <div class="form-section-title">
          适种条件（12项）
          <small>数值型填写上下限，水分/土壤/养分填写文字说明；留空表示该条件缺失。</small>
        </div>
        <el-table :data="conditionRows" size="small" border class="condition-edit-table">
          <el-table-column label="条件" width="90">
            <template #default="{ row }">{{ row.label }}</template>
          </el-table-column>
          <el-table-column label="下限 / 上限 或 文字说明" min-width="280">
            <template #default="{ row }">
              <div v-if="row.numeric" class="bound-row">
                <el-input-number
                  v-model="row.minValue"
                  :precision="2"
                  :value-on-clear="null"
                  :disabled="!canManage"
                  controls-position="right"
                  size="small"
                  placeholder="下限"
                  style="width: 118px"
                />
                <span>~</span>
                <el-input-number
                  v-model="row.maxValue"
                  :precision="2"
                  :value-on-clear="null"
                  :disabled="!canManage"
                  controls-position="right"
                  size="small"
                  placeholder="上限"
                  style="width: 118px"
                />
              </div>
              <el-input
                v-else
                v-model="row.rawValue"
                size="small"
                maxlength="255"
                :disabled="!canManage"
                placeholder="文字说明"
              />
            </template>
          </el-table-column>
          <el-table-column label="单位" width="72">
            <template #default="{ row }">{{ row.unit || '-' }}</template>
          </el-table-column>
        </el-table>

        <div class="form-section-title">
          适用种植方式（通用推荐）
          <small>城市推荐由文档A导入，保存时保持不变。</small>
        </div>
        <el-checkbox-group v-model="cropForm.methodCodes" :disabled="!canManage">
          <el-checkbox
            v-for="method in PLANTING_METHOD_OPTIONS"
            :key="method.value"
            :value="method.value"
          >
            {{ method.label }}（{{ method.group }}）
          </el-checkbox>
        </el-checkbox-group>
        <p class="form-tip">
          保存后写入 reference_version。被区域、配置版本或批次引用的作物不可删除，可停用；历史批次与配置不受主数据更新影响。
        </p>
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
      <el-form ref="categoryFormRef" :model="categoryForm" :rules="categoryRules" label-position="top">
        <el-form-item label="分类名称" prop="name">
          <el-input v-model="categoryForm.name" maxlength="50" placeholder="请输入分类名称" />
        </el-form-item>
        <el-form-item label="排序号" prop="sortNo">
          <el-input-number
            v-model="categoryForm.sortNo"
            :min="0"
            :max="999999999"
            :precision="0"
            controls-position="right"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="状态" prop="status">
          <el-select v-model="categoryForm.status" style="width: 100%">
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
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
        <el-button type="primary" :loading="categorySaving" @click="saveCategory">保存</el-button>
      </template>
    </el-dialog>

    <CropDetailV2 v-model="detailVisible" :crop-source="detailCrop" />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as cropCategoriesApi from '@/api/cropCategories'
import * as cropsApi from '@/api/crops'
import CropDetailV2 from '@/components/reference/CropDetailV2.vue'
import { useAuthStore } from '@/stores/auth'
import { formatNumber, listOf, pageOf } from '@/utils/list'
import { CONDITION_KEYS, PLANTING_METHOD_OPTIONS } from '@/utils/v2'

const authStore = useAuthStore()
const activeTab = ref('crops')

const cropLoading = ref(false)
const crops = ref([])
const cropTotal = ref(0)
const cropPagination = reactive({ page: 1, pageSize: 10 })
const cropFilters = reactive({ keyword: '', categoryId: null, status: '' })

const categoryLoading = ref(false)
const categories = ref([])

const cropDialogVisible = ref(false)
const cropDialogMode = ref('create')
const cropFormRef = ref()
const cropSaving = ref(false)
const existingPlantingMethods = ref([])
const conditionRows = ref([])
const cropForm = reactive({
  id: null,
  categoryId: null,
  name: '',
  variety: '',
  growthCycleDays: null,
  yieldMean: null,
  yieldMin: null,
  yieldMax: null,
  requirements: '',
  status: 'active',
  referenceVersion: '',
  methodCodes: [],
})

const categoryDialogVisible = ref(false)
const categoryDialogMode = ref('create')
const categoryFormRef = ref()
const categorySaving = ref(false)
const categoryForm = reactive({ id: null, name: '', sortNo: 0, status: 'active', description: '' })

const detailVisible = ref(false)
const detailCrop = ref(null)

const canManage = computed(
  () =>
    authStore.can('crop:manage') ||
    authStore.can('crop:create') ||
    authStore.can('crop:update') ||
    authStore.can('admin:crops'),
)

function yieldText(row) {
  if (row.yieldMean === null || row.yieldMean === undefined || row.yieldMean === '') return '-'
  const min = row.yieldMin
  const max = row.yieldMax
  if (min === null || min === undefined || min === '' || max === null || max === undefined || max === '') {
    return `${formatNumber(row.yieldMean)} kg/亩`
  }
  return `${formatNumber(row.yieldMean)}（${formatNumber(min)}—${formatNumber(max)}）`
}

const cropRules = {
  categoryId: [{ required: true, message: '请选择作物分类', trigger: 'change' }],
  name: [
    { required: true, whitespace: true, message: '请输入作物名称', trigger: 'blur' },
    { max: 100, message: '作物名称不能超过 100 个字符', trigger: 'blur' },
  ],
  variety: [{ max: 100, message: '品种/类型不能超过 100 个字符', trigger: 'blur' }],
  growthCycleDays: [{ required: true, message: '请输入生长周期', trigger: ['blur', 'change'] }],
  yieldMean: [{ required: true, message: '请输入预计亩产均值', trigger: ['blur', 'change'] }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
  yieldMax: [
    {
      validator: (_rule, value, callback) => {
        if (
          value !== null &&
          value !== undefined &&
          cropForm.yieldMin !== null &&
          cropForm.yieldMin !== undefined &&
          Number(value) < Number(cropForm.yieldMin)
        ) {
          callback(new Error('预计亩产最高值不能小于最低值'))
        } else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
  requirements: [{ max: 2000, message: '种植要求不能超过 2000 个字符', trigger: 'blur' }],
}

const categoryRules = {
  name: [
    { required: true, whitespace: true, message: '请输入分类名称', trigger: 'blur' },
    { max: 50, message: '分类名称不能超过 50 个字符', trigger: 'blur' },
  ],
  description: [{ max: 255, message: '分类说明不能超过 255 个字符', trigger: 'blur' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
}

async function loadCategories() {
  categoryLoading.value = true
  try {
    const data = await cropCategoriesApi.listCropCategories()
    categories.value = listOf(data)
  } catch (error) {
    ElMessage.error(error.message || '加载作物分类失败')
  } finally {
    categoryLoading.value = false
  }
}

async function loadCrops() {
  cropLoading.value = true
  try {
    const params = { page: cropPagination.page, pageSize: cropPagination.pageSize }
    if (cropFilters.keyword.trim()) params.keyword = cropFilters.keyword.trim()
    if (cropFilters.categoryId) params.categoryId = cropFilters.categoryId
    if (cropFilters.status) params.status = cropFilters.status
    const data = await cropsApi.listCrops(params)
    const page = pageOf(data, cropPagination.page, cropPagination.pageSize)
    crops.value = page.list
    cropTotal.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载作物档案失败')
  } finally {
    cropLoading.value = false
  }
}

function searchCrops() {
  cropPagination.page = 1
  loadCrops()
}

function resetCrops() {
  Object.assign(cropFilters, { keyword: '', categoryId: null, status: '' })
  cropPagination.page = 1
  loadCrops()
}

function handleCropSizeChange() {
  cropPagination.page = 1
  loadCrops()
}

function buildConditionRows(conditions) {
  const source = listOf(conditions)
  return CONDITION_KEYS.map((item) => {
    const found = source.find(
      (condition) =>
        (condition.conditionKey || condition.condition_key || condition.key) === item.key,
    )
    return {
      conditionKey: item.key,
      label: item.label,
      unit: found?.unit || item.unit,
      numeric: item.numeric,
      minValue: found?.minValue ?? found?.min_value ?? found?.lowerValue ?? found?.lower_value ?? null,
      maxValue: found?.maxValue ?? found?.max_value ?? found?.upperValue ?? found?.upper_value ?? null,
      rawValue: found?.rawValue ?? found?.raw_value ?? '',
    }
  })
}

function resetCropForm() {
  Object.assign(cropForm, {
    id: null,
    categoryId: null,
    name: '',
    variety: '',
    growthCycleDays: null,
    yieldMean: null,
    yieldMin: null,
    yieldMax: null,
    requirements: '',
    status: 'active',
    referenceVersion: '',
    methodCodes: [],
  })
  conditionRows.value = buildConditionRows([])
  existingPlantingMethods.value = []
}

function openCreateCrop() {
  cropDialogMode.value = 'create'
  resetCropForm()
  cropDialogVisible.value = true
  nextTick(() => cropFormRef.value?.clearValidate())
}

async function openEditCrop(row) {
  cropDialogMode.value = 'edit'
  resetCropForm()
  let source = row
  try {
    const data = await cropsApi.getCrop(row.id)
    if (data?.crop) {
      source = {
        ...data.crop,
        conditions: data.conditions || data.crop.conditions || data.crop.conditionsList,
        plantingMethods: data.plantingMethods || data.crop.plantingMethods,
      }
    } else {
      source = data || row
    }
  } catch {
    source = row
  }
  const methods = listOf(source.plantingMethods || source.planting_methods)
  existingPlantingMethods.value = methods.filter((item) => item.scope === 'city')
  const generalCodes = methods
    .filter((item) => item.scope !== 'city' && item.isRecommended !== false && item.is_recommended !== 0)
    .map((item) => item.methodCode || item.method)
    .filter(Boolean)
  Object.assign(cropForm, {
    id: source.id,
    categoryId: source.categoryId ?? null,
    name: source.name || '',
    variety: source.variety || '',
    growthCycleDays: source.growthCycleDays ?? null,
    yieldMean: source.yieldMean ?? null,
    yieldMin: source.yieldMin ?? null,
    yieldMax: source.yieldMax ?? null,
    requirements: source.requirements || '',
    status: source.status || 'active',
    referenceVersion: source.referenceVersion || '',
    methodCodes: [...new Set(generalCodes)],
  })
  conditionRows.value = buildConditionRows(source.conditions || source.cropConditions)
  cropDialogVisible.value = true
  nextTick(() => cropFormRef.value?.clearValidate())
}

async function saveCrop() {
  const valid = await cropFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  for (const row of conditionRows.value) {
    if (
      row.numeric &&
      row.minValue !== null &&
      row.minValue !== undefined &&
      row.maxValue !== null &&
      row.maxValue !== undefined &&
      Number(row.minValue) > Number(row.maxValue)
    ) {
      ElMessage.warning(`${row.label}下限不能大于上限`)
      return
    }
  }
  cropSaving.value = true
  try {
    const conditions = conditionRows.value.map((row) => ({
      conditionKey: row.conditionKey,
      unit: row.unit || '',
      minValue: row.numeric ? row.minValue ?? null : null,
      maxValue: row.numeric ? row.maxValue ?? null : null,
      rawValue: row.numeric ? null : String(row.rawValue || ''),
    }))
    const generalMethods = cropForm.methodCodes.map((methodCode) => ({
      methodCode,
      scope: 'general',
      isRecommended: true,
    }))
    const plantingMethods = [...existingPlantingMethods.value, ...generalMethods].map((item) => ({
      methodCode: item.methodCode || item.method,
      scope: item.scope || 'general',
      climateLocationId: item.climateLocationId ?? null,
      isRecommended: item.isRecommended !== false && item.is_recommended !== 0,
      rank: item.rank,
    }))
    const payload = {
      categoryId: cropForm.categoryId,
      name: cropForm.name.trim(),
      variety: cropForm.variety.trim(),
      growthCycleDays: cropForm.growthCycleDays,
      yieldMean: cropForm.yieldMean,
      yieldMin: cropForm.yieldMin ?? null,
      yieldMax: cropForm.yieldMax ?? null,
      requirements: cropForm.requirements.trim(),
      status: cropForm.status,
      conditions,
      plantingMethods,
    }
    if (cropDialogMode.value === 'create') {
      await cropsApi.createCrop(payload)
      ElMessage.success('作物已创建')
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

async function deleteCrop(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除作物“${row.name}”吗？被区域、配置版本或批次引用的作物不可删除，可改为停用。`,
      '删除作物',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await cropsApi.deleteCrop(row.id)
    ElMessage.success('作物已删除')
    await Promise.all([loadCrops(), loadCategories()])
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

function openCropDetail(row) {
  detailCrop.value = row
  detailVisible.value = true
}

function openCreateCategory() {
  categoryDialogMode.value = 'create'
  Object.assign(categoryForm, { id: null, name: '', sortNo: 0, status: 'active', description: '' })
  categoryDialogVisible.value = true
  nextTick(() => categoryFormRef.value?.clearValidate())
}

function openEditCategory(row) {
  categoryDialogMode.value = 'edit'
  Object.assign(categoryForm, {
    id: row.id,
    name: row.name || '',
    sortNo: row.sortNo ?? row.sort ?? 0,
    status: row.status || 'active',
    description: row.description || '',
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
      sortNo: categoryForm.sortNo ?? 0,
      status: categoryForm.status,
      description: categoryForm.description.trim(),
    }
    if (categoryDialogMode.value === 'create') {
      await cropCategoriesApi.createCropCategory(payload)
      ElMessage.success('作物分类已创建')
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

async function deleteCategory(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除作物分类“${row.name}”吗？分类下存在作物档案时不可删除。`,
      '删除作物分类',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await cropCategoriesApi.deleteCropCategory(row.id)
    ElMessage.success('作物分类已删除')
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
  margin-bottom: 14px;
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

.page-tip {
  margin: 10px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.form-section-title {
  margin: 14px 0 10px;
  padding-top: 12px;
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

.condition-edit-table {
  margin-bottom: 12px;
}

.bound-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.form-tip {
  margin: 10px 0 0;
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

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

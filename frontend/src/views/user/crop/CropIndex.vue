<template>
  <div class="crop-page">
    <el-row :gutter="16">
      <el-col :xs="24" :md="7" :lg="6">
        <el-card v-loading="categoriesLoading" shadow="never" class="category-card">
          <template #header>
            <div class="card-title">作物分类</div>
          </template>
          <div class="category-list">
            <button
              type="button"
              class="category-item"
              :class="{ active: selectedCategoryId === '' }"
              @click="selectCategory('')"
            >
              <span>全部作物</span>
              <small>{{ allCropCount }}</small>
            </button>
            <button
              v-for="category in categories"
              :key="category.id"
              type="button"
              class="category-item"
              :class="{ active: selectedCategoryId === String(category.id) }"
              @click="selectCategory(String(category.id))"
            >
              <span>{{ category.name }}</span>
              <small>{{ category.cropCount || 0 }}</small>
            </button>
          </div>
        </el-card>
      </el-col>

      <el-col :xs="24" :md="17" :lg="18">
        <el-card shadow="never" class="crop-list-card">
          <template #header>
            <div class="list-header">
              <div class="list-title">
                <span class="card-title">作物档案</span>
                <small>{{ selectedCategoryName }} · 共 {{ total }} 条</small>
              </div>
              <div class="list-filters">
                <el-input
                  v-model="filters.keyword"
                  clearable
                  placeholder="搜索作物名称或品种"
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
                  placeholder="状态"
                  class="status-select"
                >
                  <el-option label="启用" value="active" />
                  <el-option label="停用" value="disabled" />
                </el-select>
                <el-button type="primary" @click="handleSearch">查询</el-button>
                <el-button @click="handleReset">重置</el-button>
              </div>
            </div>
          </template>

          <div v-loading="loading" class="crop-content">
            <div v-if="crops.length > 0" class="crop-grid">
              <article v-for="crop in crops" :key="crop.id" class="crop-card">
                <div class="crop-card-head">
                  <div>
                    <h3>{{ crop.name }}</h3>
                    <p>{{ crop.variety || '品种未填写' }}</p>
                  </div>
                  <el-tag :type="crop.status === 'active' ? 'success' : 'info'" size="small">
                    {{ crop.status === 'active' ? '启用' : '停用' }}
                  </el-tag>
                </div>
                <div class="crop-meta">
                  <el-tag type="info" effect="plain" size="small">
                    {{ crop.categoryName || '未分类' }}
                  </el-tag>
                  <span>
                    {{
                      crop.growthCycleDays ? `生长周期 ${crop.growthCycleDays} 天` : '周期未填写'
                    }}
                  </span>
                </div>
                <div class="condition-list">
                  <div>
                    <span>温度</span>
                    <strong>
                      {{ formatRange(crop.suitableTempMin, crop.suitableTempMax, '℃') }}
                    </strong>
                  </div>
                  <div>
                    <span>湿度</span>
                    <strong>
                      {{ formatRange(crop.suitableHumidityMin, crop.suitableHumidityMax, '%') }}
                    </strong>
                  </div>
                  <div>
                    <span>光照</span>
                    <strong>
                      {{ formatRange(crop.suitableLightMin, crop.suitableLightMax, ' lx') }}
                    </strong>
                  </div>
                </div>
                <el-button type="primary" link @click="openCropDetail(crop)">
                  查看种植要求
                  <el-icon><ArrowRight /></el-icon>
                </el-button>
              </article>
            </div>
            <el-empty v-else description="暂无符合条件的作物" />
          </div>

          <div class="pagination-bar">
            <el-pagination
              v-model:current-page="pagination.page"
              v-model:page-size="pagination.pageSize"
              :page-sizes="[9, 12, 24]"
              :total="total"
              layout="total, sizes, prev, pager, next, jumper"
              @size-change="handleSizeChange"
              @current-change="loadCrops"
            />
          </div>
        </el-card>
      </el-col>
    </el-row>

    <CropDetailDrawer v-model="detailVisible" :crop="detailCrop" />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowRight, Search } from '@element-plus/icons-vue'
import * as cropCategoriesApi from '@/api/cropCategories'
import * as cropsApi from '@/api/crops'
import CropDetailDrawer from '@/components/CropDetailDrawer.vue'
import { formatRange } from '@/utils/format'

const loading = ref(false)
const categoriesLoading = ref(false)
const crops = ref([])
const categories = ref([])
const total = ref(0)
const selectedCategoryId = ref('')
const pagination = reactive({ page: 1, pageSize: 9 })
const filters = reactive({ keyword: '', status: '' })
const detailVisible = ref(false)
const detailCrop = ref(null)

const allCropCount = computed(() =>
  categories.value.reduce((sum, category) => sum + Number(category.cropCount || 0), 0),
)
const selectedCategoryName = computed(() => {
  if (!selectedCategoryId.value) return '全部作物'
  const category = categories.value.find((item) => String(item.id) === selectedCategoryId.value)
  return category?.name || '全部作物'
})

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
  loading.value = true
  try {
    const params = {
      page: pagination.page,
      pageSize: pagination.pageSize,
    }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.status) params.status = filters.status
    if (selectedCategoryId.value) params.categoryId = selectedCategoryId.value
    const data = await cropsApi.listCrops(params)
    crops.value = data.list || []
    total.value = data.total || 0
  } catch (error) {
    ElMessage.error(error.message || '加载作物档案失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadCrops()
}

function handleReset() {
  filters.keyword = ''
  filters.status = ''
  selectedCategoryId.value = ''
  pagination.page = 1
  loadCrops()
}

function handleSizeChange() {
  pagination.page = 1
  loadCrops()
}

function selectCategory(categoryId) {
  selectedCategoryId.value = categoryId
  pagination.page = 1
  loadCrops()
}

async function openCropDetail(crop) {
  detailCrop.value = crop
  detailVisible.value = true
  try {
    const data = await cropsApi.getCrop(crop.id)
    detailCrop.value = data.crop
  } catch (error) {
    ElMessage.error(error.message || '加载作物详情失败')
  }
}

onMounted(async () => {
  await Promise.all([loadCategories(), loadCrops()])
})
</script>

<style scoped>
.crop-page {
  display: grid;
  gap: 16px;
}

.el-row {
  margin-bottom: 0;
}

.category-card,
.crop-list-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.category-card {
  min-height: 100%;
}

.card-title {
  color: #204434;
  font-size: 15px;
  font-weight: 600;
}

.category-list {
  display: grid;
  gap: 6px;
}

.category-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-radius: 9px;
  color: #4c6256;
  background: transparent;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    color 0.2s ease;
}

.category-item:hover {
  color: #215f41;
  background: #f1f8f3;
}

.category-item.active {
  color: #1f5b3d;
  background: #e8f4ec;
  font-weight: 600;
}

.category-item small {
  color: #91a297;
  font-size: 12px;
  font-weight: 400;
}

.list-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.list-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.list-title small {
  color: #8fa097;
  font-size: 12px;
}

.list-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.keyword-input {
  width: 240px;
}

.status-select {
  width: 120px;
}

.crop-content {
  min-height: 180px;
}

.crop-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 16px;
}

.crop-card {
  display: flex;
  flex-direction: column;
  padding: 18px;
  border: 1px solid #e8efeb;
  border-radius: 14px;
  background: #fbfdfb;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.crop-card:hover {
  border-color: #b9d8c5;
  box-shadow: 0 8px 22px rgba(38, 79, 56, 0.08);
}

.crop-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.crop-card-head h3 {
  margin: 0 0 6px;
  color: #213f30;
  font-size: 17px;
}

.crop-card-head p {
  margin: 0;
  color: #81948a;
  font-size: 12px;
}

.crop-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin: 16px 0 14px;
  color: #6d8175;
  font-size: 12px;
}

.condition-list {
  display: grid;
  gap: 8px;
  margin-bottom: 16px;
  padding: 12px;
  border-radius: 10px;
  background: #f1f7f3;
}

.condition-list > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.condition-list span {
  color: #8a9e92;
  font-size: 12px;
}

.condition-list strong {
  color: #2e6447;
  font-size: 12px;
  font-weight: 600;
  text-align: right;
}

.crop-card :deep(.el-button) {
  align-self: flex-start;
  padding-left: 0;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 20px;
}

@media (max-width: 860px) {
  .keyword-input,
  .status-select {
    width: 100%;
  }

  .list-filters {
    width: 100%;
  }

  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }
}
</style>

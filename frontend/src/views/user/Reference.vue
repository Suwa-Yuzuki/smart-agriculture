<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="head-row">
        <div>
          <strong>作物档案与气候场景</strong>
          <small>
            浏览文档A作物档案（12项适种条件、种植要求、预计亩产、4类6种种植方式与B农事模板）；气候场景包含29个内置城市与自定义场景，用户可新增并维护本人创建的自定义场景。
          </small>
        </div>
        <el-tag type="info" effect="plain">文档A/B参考数据</el-tag>
      </div>
      <el-tabs v-model="activeTab" class="ref-tabs">
        <el-tab-pane label="作物档案" name="crops" />
        <el-tab-pane label="气候场景" name="climates" />
      </el-tabs>
    </el-card>

    <template v-if="activeTab === 'crops'">
      <el-row :gutter="16">
        <el-col :xs="24" :md="6">
          <el-card v-loading="categoryLoading" shadow="never" class="side-card">
            <template #header><div class="card-title">作物分类</div></template>
            <div class="category-list">
              <button
                type="button"
                class="category-item"
                :class="{ active: selectedCategoryId === '' }"
                @click="selectCategory('')"
              >
                <span>全部作物</span>
                <small>{{ cropTotal }}</small>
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
                <small>{{ category.cropCount ?? '' }}</small>
              </button>
            </div>
          </el-card>
        </el-col>

        <el-col :xs="24" :md="18">
          <el-card shadow="never" class="list-card">
            <template #header>
              <div class="list-header">
                <div class="list-title">
                  <span class="card-title">作物档案</span>
                  <small>{{ selectedCategoryName }} · 共 {{ cropTotal }} 条</small>
                </div>
                <div class="list-filters">
                  <el-input
                    v-model="cropFilters.keyword"
                    clearable
                    placeholder="搜索作物名称或品种"
                    class="keyword-input"
                    @keyup.enter="searchCrops"
                  >
                    <template #prefix><el-icon><Search /></el-icon></template>
                  </el-input>
                  <el-button type="primary" @click="searchCrops">查询</el-button>
                  <el-button @click="resetCropFilters">重置</el-button>
                </div>
              </div>
            </template>

            <div v-loading="cropLoading" class="crop-content">
              <div v-if="crops.length > 0" class="crop-grid">
                <article v-for="crop in crops" :key="crop.id" class="crop-card">
                  <div class="crop-card-head">
                    <div>
                      <h3>{{ crop.name }}</h3>
                      <p>{{ crop.variety || '品种/类型未填写' }}</p>
                    </div>
                    <el-tag :type="crop.status === 'active' ? 'success' : 'info'" size="small">
                      {{ crop.status === 'active' ? '启用' : '停用' }}
                    </el-tag>
                  </div>
                  <div class="crop-meta">
                    <el-tag type="info" effect="plain" size="small">
                      {{ crop.categoryName || '未分类' }}
                    </el-tag>
                    <span>{{ crop.growthCycleDays ? `生长周期 ${crop.growthCycleDays} 天` : '周期未填写' }}</span>
                  </div>
                  <div class="crop-yield">
                    <span>预计亩产</span>
                    <strong>{{ yieldText(crop) }}</strong>
                  </div>
                  <el-button type="primary" link @click="openCrop(crop)">
                    查看详情与农事模板
                    <el-icon><ArrowRight /></el-icon>
                  </el-button>
                </article>
              </div>
              <el-empty v-else description="暂无符合条件的作物" :image-size="80" />
            </div>

            <div class="pagination-bar">
              <el-pagination
                v-model:current-page="cropPagination.page"
                v-model:page-size="cropPagination.pageSize"
                :page-sizes="[9, 12, 24]"
                :total="cropTotal"
                layout="total, sizes, prev, pager, next, jumper"
                @size-change="handleCropSizeChange"
                @current-change="loadCrops"
              />
            </div>
          </el-card>
        </el-col>
      </el-row>
    </template>

    <ClimatesPage v-else />

    <CropDetailV2 v-model="cropDetailVisible" :crop-source="currentCrop" />

  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowRight, Search } from '@element-plus/icons-vue'
import * as cropCategoriesApi from '@/api/cropCategories'
import * as cropsApi from '@/api/crops'
import CropDetailV2 from '@/components/reference/CropDetailV2.vue'
import ClimatesPage from '@/views/shared/ClimatesPage.vue'
import { formatNumber, listOf, pageOf } from '@/utils/list'

const activeTab = ref('crops')
const categoryLoading = ref(false)
const categories = ref([])
const cropLoading = ref(false)
const crops = ref([])
const cropTotal = ref(0)
const selectedCategoryId = ref('')
const cropPagination = reactive({ page: 1, pageSize: 9 })
const cropFilters = reactive({ keyword: '' })

const cropDetailVisible = ref(false)
const currentCrop = ref(null)

const selectedCategoryName = computed(() => {
  if (!selectedCategoryId.value) return '全部作物'
  return (
    categories.value.find((item) => String(item.id) === selectedCategoryId.value)?.name ||
    '全部作物'
  )
})

function yieldText(crop) {
  if (crop.yieldMean === null || crop.yieldMean === undefined) return '-'
  const min = crop.yieldMin
  const max = crop.yieldMax
  if (min === null || min === undefined || max === null || max === undefined) {
    return `${formatNumber(crop.yieldMean)} kg/亩`
  }
  return `${formatNumber(crop.yieldMean)}（${formatNumber(min)}—${formatNumber(max)}）kg/亩`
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
    if (selectedCategoryId.value) params.categoryId = selectedCategoryId.value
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

function selectCategory(id) {
  selectedCategoryId.value = id
  cropPagination.page = 1
  loadCrops()
}

function searchCrops() {
  cropPagination.page = 1
  loadCrops()
}

function resetCropFilters() {
  cropFilters.keyword = ''
  selectedCategoryId.value = ''
  cropPagination.page = 1
  loadCrops()
}

function handleCropSizeChange() {
  cropPagination.page = 1
  loadCrops()
}

function openCrop(crop) {
  currentCrop.value = crop
  cropDetailVisible.value = true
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

.page-card,
.side-card,
.list-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.head-row strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.head-row small {
  display: block;
  margin-top: 4px;
  max-width: 760px;
  color: #91a197;
  font-size: 12px;
  line-height: 1.6;
}

.ref-tabs {
  margin-top: 8px;
}

.ref-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}

.card-title {
  color: #204434;
  font-size: 15px;
  font-weight: 600;
}

.category-list {
  display: grid;
  gap: 5px;
  max-height: 620px;
  overflow: auto;
}

.category-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 9px 11px;
  border: 0;
  border-radius: 9px;
  color: #4c6256;
  background: transparent;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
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
  width: 230px;
}

.filter-select {
  width: 130px;
}

.crop-content {
  min-height: 180px;
}

.crop-grid,
.climate-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.crop-card,
.climate-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
  border: 1px solid #e8efeb;
  border-radius: 14px;
  background: #fbfdfb;
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.crop-card:hover,
.climate-card:hover {
  border-color: #b9d8c5;
  box-shadow: 0 8px 22px rgba(38, 79, 56, 0.08);
}

.climate-card {
  cursor: pointer;
}

.crop-card-head,
.climate-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.crop-card-head h3,
.climate-card-head h3 {
  margin: 0 0 6px;
  color: #213f30;
  font-size: 16px;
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
  color: #6d8175;
  font-size: 12px;
}

.crop-yield {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 9px;
  background: #f1f7f3;
}

.crop-yield span {
  color: #8a9e92;
  font-size: 12px;
}

.crop-yield strong {
  color: #2e6447;
  font-size: 14px;
}

.crop-card :deep(.el-button) {
  align-self: flex-start;
  padding-left: 0;
}

.climate-card p {
  margin: 0;
  min-height: 40px;
  color: #7c8e84;
  font-size: 12px;
  line-height: 1.7;
}

.climate-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: #8a9c91;
  font-size: 12px;
}

.climate-card :deep(.el-button) {
  align-self: flex-start;
  padding-left: 0;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.drawer-body {
  min-height: 200px;
  padding: 0 4px 16px;
}

@media (max-width: 860px) {
  .keyword-input,
  .filter-select {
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

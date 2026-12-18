<template>
  <div class="farm-page">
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
        <el-tag type="info" effect="plain">共 {{ total }} 个农场</el-tag>
      </div>
    </el-card>

    <el-card shadow="never" class="page-card">
      <el-table
        v-loading="loading"
        :data="farms"
        row-key="id"
        stripe
        empty-text="暂无农场数据"
        @expand-change="handleExpandChange"
      >
        <el-table-column type="expand">
          <template #default="{ row }">
            <div v-loading="Boolean(areaLoading[row.id])" class="farm-expand">
              <el-descriptions :column="2" size="small" border>
                <el-descriptions-item label="负责人">
                  {{ row.managerName || '-' }}
                </el-descriptions-item>
                <el-descriptions-item label="联系方式">
                  {{ row.contact || '-' }}
                </el-descriptions-item>
                <el-descriptions-item label="农场简介" :span="2">
                  {{ row.description || '暂无简介' }}
                </el-descriptions-item>
              </el-descriptions>

              <div class="area-block">
                <div class="area-block-head">
                  <span>区域 / 地块</span>
                  <small v-if="areasByFarm[row.id]"> {{ areasByFarm[row.id].length }} 个 </small>
                </div>
                <el-table
                  v-if="areasByFarm[row.id] && areasByFarm[row.id].length > 0"
                  :data="areasByFarm[row.id]"
                  size="small"
                  border
                >
                  <el-table-column prop="name" label="区域名称" min-width="120" />
                  <el-table-column label="面积（亩）" width="110">
                    <template #default="{ row: area }">{{ area.area }}</template>
                  </el-table-column>
                  <el-table-column label="位置/方位" min-width="150">
                    <template #default="{ row: area }">{{ area.location || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="说明" min-width="180" show-overflow-tooltip>
                    <template #default="{ row: area }">{{ area.description || '-' }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="80">
                    <template #default="{ row: area }">
                      <el-tag :type="area.status === 'active' ? 'success' : 'info'" size="small">
                        {{ area.status === 'active' ? '启用' : '停用' }}
                      </el-tag>
                    </template>
                  </el-table-column>
                </el-table>
                <el-empty
                  v-else-if="!areaLoading[row.id] && areasByFarm[row.id]"
                  description="该农场暂无区域"
                  :image-size="64"
                />
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="农场名称" min-width="160">
          <template #default="{ row }">
            <span class="farm-name">{{ row.name }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="location" label="位置" min-width="190" show-overflow-tooltip />
        <el-table-column label="面积（亩）" width="110">
          <template #default="{ row }">{{ row.area }}</template>
        </el-table-column>
        <el-table-column label="负责人" min-width="110">
          <template #default="{ row }">{{ row.managerName || '-' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="86">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '启用' : '停用' }}
            </el-tag>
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
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import * as farmAreasApi from '@/api/farmAreas'
import * as farmsApi from '@/api/farms'

const loading = ref(false)
const farms = ref([])
const total = ref(0)
const filters = reactive({ keyword: '', status: '' })
const pagination = reactive({ page: 1, pageSize: 10 })
const areasByFarm = reactive({})
const areaLoading = reactive({})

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

async function handleExpandChange(row, expandedRows) {
  const expanded = expandedRows.some((item) => String(item.id) === String(row.id))
  if (!expanded || areasByFarm[row.id] !== undefined) return

  areaLoading[row.id] = true
  try {
    const data = await farmAreasApi.listFarmAreas({ farmId: row.id })
    areasByFarm[row.id] = data.list || []
  } catch (error) {
    ElMessage.error(error.message || '加载区域列表失败')
    delete areasByFarm[row.id]
  } finally {
    areaLoading[row.id] = false
  }
}

onMounted(loadFarms)
</script>

<style scoped>
.farm-page {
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

.keyword-input {
  width: 240px;
}

.filter-select {
  width: 140px;
}

.farm-name {
  color: #244635;
  font-weight: 600;
}

.farm-expand {
  padding: 4px 12px 8px;
}

.area-block {
  margin-top: 18px;
}

.area-block-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 10px;
  color: #2b4c3a;
  font-size: 14px;
  font-weight: 600;
}

.area-block-head small {
  color: #92a298;
  font-size: 12px;
  font-weight: 400;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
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
}
</style>

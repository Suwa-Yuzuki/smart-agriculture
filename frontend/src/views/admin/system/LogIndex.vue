<template>
  <div class="log-page">
    <el-card shadow="never" class="log-card">
      <div class="filter-row">
        <el-input
          v-model="filters.username"
          clearable
          placeholder="操作人用户名"
          class="filter-input"
          @keyup.enter="handleSearch"
        />
        <el-select
          v-model="filters.module"
          allow-create
          clearable
          default-first-option
          filterable
          placeholder="业务模块"
          class="filter-select"
        >
          <el-option
            v-for="module in moduleOptions"
            :key="module"
            :label="module"
            :value="module"
          />
        </el-select>
        <el-input
          v-model="filters.action"
          clearable
          placeholder="操作动作"
          class="filter-input"
          @keyup.enter="handleSearch"
        />
        <el-select v-model="filters.result" clearable placeholder="结果" class="filter-select">
          <el-option label="成功" value="success" />
          <el-option label="失败" value="failure" />
        </el-select>
        <el-date-picker
          v-model="filters.timeRange"
          type="datetimerange"
          value-format="YYYY-MM-DD HH:mm:ss"
          format="YYYY-MM-DD HH:mm"
          range-separator="至"
          start-placeholder="开始时间"
          end-placeholder="结束时间"
          unlink-panels
          class="time-range"
        />
        <el-button type="primary" @click="handleSearch">查询</el-button>
        <el-button @click="handleReset">重置</el-button>
      </div>

      <div class="records-title"><strong>操作记录</strong><span>共 {{total}} 条</span></div>
<el-table scrollbar-always-on v-loading="loading" :data="logs" stripe empty-text="暂无操作日志">
        <el-table-column label="操作时间" width="165">
          <template #default="{ row }">{{ formatDateTimeShort(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column prop="username" label="操作人" width="115" />
        <el-table-column prop="module" label="模块" width="115" />
        <el-table-column prop="action" label="动作" min-width="135" show-overflow-tooltip />
        <el-table-column label="详情" min-width="260">
          <template #default="{ row }">
            <div class="detail-cell">
              <span>{{ row.detail || '-' }}</span>
              <small v-if="row.targetType || row.targetId">
                对象：{{ row.targetType || '-' }}{{ row.targetId ? ` #${row.targetId}` : '' }}
              </small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="结果" width="80">
          <template #default="{ row }">
            <el-tag :type="row.result === 'success' ? 'success' : 'danger'" size="small">
              {{ row.result === 'success' ? '成功' : '失败' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="ip" label="IP 地址" width="135" />
      </el-table>

      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="loadLogs"
        />
      </div>
    </el-card>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import * as operationLogsApi from '@/api/operationLogs'
import { formatDateTimeShort } from '@/utils/format'
import { pageOf } from '@/utils/list'

const moduleOptions = [
  '认证',
  '用户管理',
  '角色权限',
  '农场管理',
  '农场申请',
  '配置版本',
  '区域管理',
  '作物档案',
  '气候场景',
  '种植批次',
  '农事与采收',
  '模拟运行',
  '环境观测',
  '智能预警',
  '模拟报告',
  '审批',
  '通知消息',
  '系统配置',
  '数据统计',
]

const loading = ref(false)
const logs = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 20 })
const filters = reactive({
  username: '',
  module: '',
  action: '',
  result: '',
  timeRange: null,
})

async function loadLogs() {
  loading.value = true
  try {
    const params = { page: pagination.page, pageSize: pagination.pageSize }
    if (filters.username.trim()) params.username = filters.username.trim()
    if (filters.module) params.module = filters.module
    if (filters.action.trim()) params.action = filters.action.trim()
    if (filters.result) params.result = filters.result
    if (Array.isArray(filters.timeRange) && filters.timeRange.length === 2) {
      params.startTime = filters.timeRange[0]
      params.endTime = filters.timeRange[1]
    }
    const data = await operationLogsApi.listOperationLogs(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    logs.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载操作日志失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadLogs()
}

function handleReset() {
  filters.username = ''
  filters.module = ''
  filters.action = ''
  filters.result = ''
  filters.timeRange = null
  pagination.page = 1
  loadLogs()
}

function handleSizeChange() {
  pagination.page = 1
  loadLogs()
}

onMounted(loadLogs)
</script>

<style scoped>
.log-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
}

.filter-input {
  width: 170px;
}

.filter-select {
  width: 130px;
}

.time-range {
  width: 330px;
}

.detail-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.detail-cell span {
  color: #304f3d;
  font-size: 13px;
}

.detail-cell small {
  color: #94a49b;
  font-size: 12px;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

@media (max-width: 1100px) {
  .filter-input,
  .filter-select,
  .time-range {
    width: 100%;
  }
}

@media (max-width: 860px) {
  .pagination-bar {
    justify-content: flex-start;
    overflow-x: auto;
  }
}
</style>

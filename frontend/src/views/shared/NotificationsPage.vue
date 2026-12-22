<template>
  <div class="page-stack">
    <el-card shadow="never" class="page-card">
      <div class="head-row">
        <div>
          <strong>通知消息</strong>
          <small
            >你有 <b>{{ unreadCount }}</b> 条未读消息</small
          >
        </div>
        <div class="head-actions">
          <el-button :loading="loading" size="small" @click="refresh">刷新</el-button>
          <el-button
            size="small"
            type="primary"
            :disabled="unreadCount === 0"
            :loading="markingAll"
            @click="markAll"
          >
            全部标为已读
          </el-button>
        </div>
      </div>

      <div class="toolbar-left">
        <el-radio-group v-model="filters.readState" size="small" @change="handleSearch">
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="unread">未读</el-radio-button>
          <el-radio-button value="read">已读</el-radio-button>
        </el-radio-group>
        <el-select
          v-model="filters.type"
          clearable
          placeholder="通知类型"
          class="filter-select"
          @change="handleSearch"
        >
          <el-option
            v-for="option in NOTIFICATION_TYPE_OPTIONS"
            :key="option.value"
            :label="option.label"
            :value="option.value"
          />
        </el-select>
        <el-button link type="primary" @click="handleReset">重置筛选</el-button>
      </div>

      <div v-loading="loading" class="notice-list">
        <template v-if="notifications.length > 0">
          <article
            v-for="item in notifications"
            :key="item.id"
            class="notice-item"
            :class="{ unread: !item.readAt }"
          >
            <el-icon class="notice-icon"
              ><Message v-if="!item.readAt" /><DocumentChecked v-else
            /></el-icon>
            <div class="notice-main">
              <div class="notice-title">
                <el-tag :type="notificationTypeTag(item.type)" size="small" effect="plain">
                  {{ notificationTypeLabel(item.type) }}
                </el-tag>
                <strong>{{ item.title || '通知' }}</strong>
              </div>
              <p class="notice-content">{{ item.content || '-' }}</p>
              <div class="notice-meta">
                <span>{{ formatDateTimeShort(item.createdAt) }}</span>
                <span v-if="item.readAt">已读于 {{ formatDateTimeShort(item.readAt) }}</span>
                <span v-else class="unread-text">未读</span>
                <span v-if="targetLabel(item)">{{ targetLabel(item) }}</span>
              </div>
            </div>
            <div class="notice-actions">
              <el-button
                v-if="item.targetType && item.targetId"
                link
                type="primary"
                @click="openTarget(item)"
              >
                查看对象
              </el-button>
              <el-button v-if="!item.readAt" link type="primary" @click="markRead(item)">
                标记已读
              </el-button>
            </div>
          </article>
        </template>
        <el-empty v-else-if="!loading" description="暂无通知消息" :image-size="88" />
      </div>

      <div class="pagination-bar">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[10, 20, 50]"
          :total="total"
          layout="total, sizes, prev, pager, next, jumper"
          @size-change="handleSizeChange"
          @current-change="loadNotifications"
        />
      </div>
    </el-card>
  </div>
</template>

<script setup>
import {Message,DocumentChecked} from '@element-plus/icons-vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as notificationsApi from '@/api/notifications'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { pageOf } from '@/utils/list'
import { NOTIFICATION_TYPE_OPTIONS, notificationTypeLabel, notificationTypeTag } from '@/utils/v2'
import { getSocket } from '@/utils/socket'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const portal = computed(() => route.meta.portal || 'user')
const isAdmin = computed(() => portal.value === 'admin')
const menuPermission = computed(() =>
  isAdmin.value ? 'admin:notifications' : 'user:notifications',
)

const loading = ref(false)
const notifications = ref([])
const total = ref(0)
const unreadCount = ref(0)
const markingAll = ref(false)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ readState: 'all', type: '' })

let socket = null
let reloadTimer = null

const canRead = computed(
  () => authStore.canAny([menuPermission.value, 'notification:view']) || authStore.isAuthenticated,
)

function targetLabel(item) {
  const type = item.targetType || ''
  if (type.includes('warning')) return '关联预警'
  if (type.includes('report')) return '关联报告'
  if (type.includes('config')) return '关联唯一配置'
  if (type.includes('farm')) return '关联农场'
  return ''
}

function buildParams() {
  const params = { page: pagination.page, pageSize: pagination.pageSize }
  if (filters.type) params.type = filters.type
  if (filters.readState === 'unread') params.isRead = false
  if (filters.readState === 'read') params.isRead = true
  return params
}

async function loadUnreadCount() {
  try {
    const data = await notificationsApi.getUnreadCount()
    unreadCount.value = Number(data?.count ?? data?.unreadCount ?? data ?? 0) || 0
  } catch {
    // 未读数失败不影响通知列表。
  }
}

async function loadNotifications() {
  loading.value = true
  try {
    const data = await notificationsApi.listNotifications(buildParams())
    const page = pageOf(data, pagination.page, pagination.pageSize)
    notifications.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载通知消息失败')
  } finally {
    loading.value = false
  }
}

async function refresh() {
  await Promise.all([loadNotifications(), loadUnreadCount()])
}

function handleSearch() {
  pagination.page = 1
  loadNotifications()
}

function handleReset() {
  filters.readState = 'all'
  filters.type = ''
  pagination.page = 1
  loadNotifications()
}

function handleSizeChange() {
  pagination.page = 1
  loadNotifications()
}

async function markRead(item) {
  if (!canRead.value) return
  try {
    await notificationsApi.markNotificationRead(item.id)
    item.readAt = item.readAt || new Date().toISOString()
    await Promise.all([loadUnreadCount(), loadNotifications()])
  } catch (error) {
    ElMessage.error(error.message || '标记已读失败')
  }
}

async function markAll() {
  if (!canRead.value) return
  markingAll.value = true
  try {
    await notificationsApi.markAllNotificationsRead()
    ElMessage.success('全部通知已标为已读')
    await refresh()
  } catch (error) {
    ElMessage.error(error.message || '操作失败，请稍后重试')
  } finally {
    markingAll.value = false
  }
}

function targetPath(item) {
  const type = String(item.targetType || '')
  const id = item.targetId
  const p = portal.value
  if (!id) return ''
  if (type.includes('report')) return `/${p}/reports?reportId=${id}`
  if (type.includes('warning')) return `/${p}/warnings?id=${id}`
  if (type.includes('config')) {
    return `/${p}/simulation-config`
  }
  if (type.includes('farm')) return `/${p}/farms/${id}`
  return ''
}

async function openTarget(item) {
  if (!item.readAt) {
    try {
      await notificationsApi.markNotificationRead(item.id)
      item.readAt = new Date().toISOString()
      loadUnreadCount()
    } catch {
      // 即使标记已读失败也允许跳转查看对象。
    }
  }
  const path = targetPath(item)
  if (path) {
    router.push(path)
    return
  }
  ElMessage.info('该通知未关联可跳转的对象')
}

function scheduleRefresh() {
  if (reloadTimer) return
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    refresh()
  }, 300)
}

onMounted(async () => {
  if (route.query.type) filters.type = String(route.query.type)
  await refresh()
  socket = getSocket()
  if (socket) {
    socket.on('notification:new', scheduleRefresh)
    socket.on('connect', scheduleRefresh)
  }
})

onBeforeUnmount(() => {
  if (reloadTimer) {
    clearTimeout(reloadTimer)
    reloadTimer = null
  }
  if (socket) {
    socket.off('notification:new', scheduleRefresh)
    socket.off('connect', scheduleRefresh)
  }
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

.head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
}

.head-row strong {
  display: block;
  color: #204434;
  font-size: 15px;
}

.head-row small {
  display: block;
  margin-top: 4px;
  color: #91a197;
  font-size: 12px;
}

.head-row b {
  color: #c5533e;
}

.head-actions {
  display: flex;
  gap: 8px;
}

.toolbar-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.filter-select {
  width: 150px;
}

.notice-list {
  display: grid;
  gap: 2px;
  min-height: 160px;
}

.notice-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 4px;
  border-bottom: 1px solid #edf2ee;
}

.notice-item:last-child {
  border-bottom: none;
}

.notice-icon {
  flex: none;
  font-size: 18px;
  background: #f3f6f8;
  color: #667985;
  border-radius: 50%;
  width: 36px;
  height: 36px;
}
.unread .notice-icon {
  color: #006754;
  background: #cef1e7;
}
.notice-main {
  flex: 1;
  min-width: 0;
}

.notice-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.notice-title strong {
  color: #264636;
  font-size: 14px;
}

.notice-content {
  margin: 8px 0 6px;
  color: #5c7164;
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.notice-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  color: #6b7984;
  font-size: 12px;
}

.unread-text {
  color: #c5533e;
  font-weight: 600;
}

.notice-actions {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.pagination-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

@media (max-width: 760px) {
  .filter-select {
    width: 100%;
  }

  .notice-item {
    flex-wrap: wrap;
  }

  .notice-actions {
    flex-direction: row;
    width: 100%;
    padding-left: 20px;
  }
}
</style>

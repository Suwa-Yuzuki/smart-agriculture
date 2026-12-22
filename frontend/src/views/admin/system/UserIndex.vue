<template>
  <div class="management-page">
    <el-card shadow="never" class="page-card">
      <div class="page-toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="搜索用户名、姓名或手机号"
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
            placeholder="账号状态"
            class="filter-select"
          >
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-select
            v-if="canViewRoles"
            v-model="filters.roleId"
            clearable
            placeholder="所属角色"
            class="filter-select"
          >
            <el-option
              v-for="role in roleSelectOptions"
              :key="role.value"
              :label="role.label"
              :value="role.value"
            />
          </el-select>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>
        <div class="toolbar-right">
          <el-tooltip
            :disabled="canViewRoles"
            content="需要角色查看权限才能选择角色"
            placement="top"
          >
            <span>
              <el-button
                v-if="canCreate"
                type="primary"
                :disabled="!canViewRoles"
                @click="openCreateDialog"
              >
                <el-icon><Plus /></el-icon>
                新增用户
              </el-button>
            </span>
          </el-tooltip>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="page-card">
      <div class="records-title"><strong>用户列表</strong><span>共 {{total}} 条</span></div>
<el-table scrollbar-always-on v-loading="loading" :data="users" stripe class="user-table">
        <el-table-column label="用户名" min-width="150">
          <template #default="{ row }">
            <span class="username-cell">
              {{ row.username }}
              <el-tag v-if="row.username === 'admin'" size="small" type="success" effect="plain">
                内置
              </el-tag>
              <el-tag v-if="isSelf(row)" size="small" type="info" effect="plain">当前</el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column prop="realName" label="姓名 / 昵称" min-width="130" />
        <el-table-column label="手机号" min-width="130">
          <template #default="{ row }">{{ row.phone || '-' }}</template>
        </el-table-column>
        <el-table-column label="角色" min-width="170">
          <template #default="{ row }">
            <div v-if="row.roles && row.roles.length > 0" class="role-tags">
              <el-tag v-for="role in row.roles" :key="role.id" size="small" effect="plain">
                {{ role.name }}
              </el-tag>
            </div>
            <span v-else class="muted-text">-</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="86">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="最近登录" min-width="170">
          <template #default="{ row }">{{ formatDateTimeShort(row.lastLoginAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="310" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button v-if="canUpdate" link type="primary" @click="openEditDialog(row)">
                编辑
              </el-button>
              <el-button
                v-if="canAssign"
                link
                type="primary"
                :disabled="!canViewRoles"
                @click="openRoleDialog(row)"
              >
                分配角色
              </el-button>
              <el-button v-if="canReset" link type="warning" @click="openResetDialog(row)">
                重置密码
              </el-button>
              <el-button
                v-if="canToggleStatus(row)"
                link
                :type="row.status === 'active' ? 'danger' : 'success'"
                @click="toggleStatus(row)"
              >
                {{ row.status === 'active' ? '停用' : '启用' }}
              </el-button>
              <el-button v-if="canDeleteRow(row)" link type="danger" @click="deleteRow(row)">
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
          @current-change="loadUsers"
        />
      </div>
    </el-card>

    <el-dialog
      v-model="userDialogVisible"
      :title="userDialogMode === 'create' ? '新增用户' : '编辑用户'"
      width="560px"
      destroy-on-close
    >
      <el-form ref="userFormRef" :model="userForm" :rules="userDialogRules" label-width="96px">
        <el-form-item label="用户名" prop="username">
          <el-input
            v-model="userForm.username"
            :disabled="userDialogMode === 'edit'"
            placeholder="3-30 位中文、字母、数字或下划线"
          />
        </el-form-item>
        <el-form-item label="姓名 / 昵称" prop="realName">
          <el-input v-model="userForm.realName" placeholder="请输入姓名或昵称" />
        </el-form-item>
        <el-form-item label="手机号" prop="phone">
          <el-input v-model="userForm.phone" placeholder="选填，请输入 11 位手机号" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="userForm.email" placeholder="选填，请输入邮箱地址" />
        </el-form-item>
        <template v-if="userDialogMode === 'create'">
          <el-form-item label="初始密码" prop="password">
            <el-input
              v-model="userForm.password"
              type="password"
              show-password
              placeholder="8-32 位，至少包含一个字母和一个数字"
              autocomplete="new-password"
            />
            <div class="form-tip">首次登录时系统会要求用户修改密码。</div>
          </el-form-item>
          <el-form-item label="初始角色" prop="roleIds">
            <el-select v-model="userForm.roleIds" multiple filterable style="width: 100%">
              <el-option
                v-for="role in roleSelectOptions"
                :key="role.value"
                :label="role.label"
                :value="role.value"
              />
            </el-select>
          </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="userDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="userSaving" @click="saveUser">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="roleDialogVisible" title="分配用户角色" width="480px" destroy-on-close>
      <p class="dialog-intro">
        为用户 <strong>{{ roleDialogUser?.username }}</strong> 选择角色，保存后将替换其现有角色。
      </p>
      <el-select v-model="selectedRoleIds" multiple filterable style="width: 100%">
        <el-option
          v-for="role in roleSelectOptions"
          :key="role.value"
          :label="role.label"
          :value="role.value"
        />
      </el-select>
      <template #footer>
        <el-button @click="roleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="roleDialogSaving" @click="saveRoles">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="resetDialogVisible"
      :title="`重置密码 · ${resetUser?.username || ''}`"
      width="520px"
      destroy-on-close
    >
      <p class="dialog-intro">
        重置后该用户下次登录必须修改密码，已有登录令牌将立即失效。请复制并确认临时密码后，
        将密码安全地告知用户。
      </p>
      <el-form ref="resetFormRef" :model="resetForm" :rules="resetRules" label-width="100px">
        <el-form-item label="临时密码" prop="newPassword">
          <el-input
            v-model="resetForm.newPassword"
            type="password"
            show-password
            placeholder="8-32 位，至少包含一个字母和一个数字"
            autocomplete="new-password"
          />
          <div class="password-tools">
            <el-button @click="fillRandomPassword">随机生成</el-button>
            <el-button @click="copyResetPassword">复制密码</el-button>
          </div>
        </el-form-item>
        <el-form-item label="确认临时密码" prop="confirmPassword">
          <el-input
            v-model="resetForm.confirmPassword"
            type="password"
            show-password
            placeholder="请再次输入临时密码"
            autocomplete="new-password"
          />
        </el-form-item>
      </el-form>
      <el-checkbox v-model="resetForm.copied">我已复制并确认该临时密码</el-checkbox>
      <template #footer>
        <el-button @click="resetDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="resetSaving" @click="saveResetPassword">
          确认重置
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import * as rolesApi from '@/api/roles'
import * as usersApi from '@/api/users'
import { useAuthStore } from '@/stores/auth'
import { formatDateTimeShort } from '@/utils/format'
import { listOf, pageOf } from '@/utils/list'
import {
  PHONE_PATTERN,
  USERNAME_PATTERN,
  generateTemporaryPassword,
  passwordPolicyMessage,
} from '@/utils/validation'

const authStore = useAuthStore()
const loading = ref(false)
const users = ref([])
const total = ref(0)
const pagination = reactive({ page: 1, pageSize: 10 })
const filters = reactive({ keyword: '', status: '', roleId: '' })
const roleOptions = ref([])

const userDialogVisible = ref(false)
const userDialogMode = ref('create')
const userFormRef = ref()
const userSaving = ref(false)
const userForm = reactive({
  id: null,
  username: '',
  realName: '',
  phone: '',
  email: '',
  password: '',
  roleIds: [],
})

const roleDialogVisible = ref(false)
const roleDialogUser = ref(null)
const roleDialogSaving = ref(false)
const selectedRoleIds = ref([])

const resetDialogVisible = ref(false)
const resetUser = ref(null)
const resetFormRef = ref()
const resetSaving = ref(false)
const resetForm = reactive({
  newPassword: '',
  confirmPassword: '',
  copied: false,
})

const canViewRoles = computed(() => authStore.can('role:view'))
const canCreate = computed(() => authStore.can('user:create'))
const canUpdate = computed(() => authStore.can('user:update'))
const canAssign = computed(() => authStore.can('user:assign-role'))
const canReset = computed(() => authStore.can('user:reset-password'))
const currentUserId = computed(() => String(authStore.user?.id || ''))
const roleSelectOptions = computed(() =>
  roleOptions.value.map((role) => ({
    label: role.name,
    value: String(role.id),
  })),
)

function isSelf(row) {
  return String(row.id) === currentUserId.value
}

function canToggleStatus(row) {
  return authStore.can('user:status') && !isSelf(row) && row.username !== 'admin'
}

function canDeleteRow(row) {
  return authStore.can('user:delete') && !isSelf(row) && row.username !== 'admin'
}

const userDialogRules = computed(() => {
  const rules = {
    username: [
      { required: true, message: '请输入用户名', trigger: 'blur' },
      {
        pattern: USERNAME_PATTERN,
        message: '用户名为 3-30 位字母、数字、下划线或中文',
        trigger: 'blur',
      },
    ],
    realName: [
      { required: true, message: '请输入姓名或昵称', trigger: 'blur' },
      { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
    ],
    phone: [
      {
        pattern: PHONE_PATTERN,
        message: '请输入正确的 11 位手机号',
        trigger: 'blur',
      },
    ],
    email: [{ type: 'email', message: '邮箱格式不正确', trigger: 'blur' }],
  }
  if (userDialogMode.value === 'create') {
    rules.password = [
      { required: true, message: '请输入初始密码', trigger: 'blur' },
      {
        validator: (_rule, value, callback) => {
          const message = passwordPolicyMessage(value)
          if (message) callback(new Error(message))
          else callback()
        },
        trigger: 'blur',
      },
    ]
    rules.roleIds = [
      {
        type: 'array',
        required: true,
        min: 1,
        message: '请至少选择一个角色',
        trigger: 'change',
      },
    ]
  }
  return rules
})

const resetRules = {
  newPassword: [
    { required: true, message: '请输入临时密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        const message = passwordPolicyMessage(value)
        if (message) callback(new Error(message))
        else callback()
      },
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入临时密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value !== resetForm.newPassword) callback(new Error('两次输入的密码不一致'))
        else callback()
      },
      trigger: ['blur', 'change'],
    },
  ],
}

watch(
  () => resetForm.newPassword,
  () => {
    resetForm.copied = false
  },
)

async function loadRoles() {
  if (!canViewRoles.value) return
  try {
    const data = await rolesApi.listRoles()
  roleOptions.value = listOf(data)
  } catch (error) {
    ElMessage.error(error.message || '加载角色列表失败')
  }
}

async function loadUsers() {
  loading.value = true
  try {
    const params = {
      page: pagination.page,
      pageSize: pagination.pageSize,
    }
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.status) params.status = filters.status
    if (filters.roleId) params.roleId = filters.roleId
    const data = await usersApi.listUsers(params)
    const page = pageOf(data, pagination.page, pagination.pageSize)
    users.value = page.list
    total.value = page.total
  } catch (error) {
    ElMessage.error(error.message || '加载用户列表失败')
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadUsers()
}

function handleReset() {
  filters.keyword = ''
  filters.status = ''
  filters.roleId = ''
  pagination.page = 1
  loadUsers()
}

function handleSizeChange() {
  pagination.page = 1
  loadUsers()
}

function openCreateDialog() {
  if (!canViewRoles.value) {
    ElMessage.warning('需要角色查看权限后才能选择角色')
    return
  }
  userDialogMode.value = 'create'
  Object.assign(userForm, {
    id: null,
    username: '',
    realName: '',
    phone: '',
    email: '',
    password: '',
    roleIds: [],
  })
  const defaultRole = roleOptions.value.find((role) => role.code === 'user')
  if (defaultRole) userForm.roleIds = [String(defaultRole.id)]
  userDialogVisible.value = true
  nextTick(() => userFormRef.value?.clearValidate())
}

function openEditDialog(row) {
  userDialogMode.value = 'edit'
  Object.assign(userForm, {
    id: row.id,
    username: row.username,
    realName: row.realName || '',
    phone: row.phone || '',
    email: row.email || '',
    password: '',
    roleIds: [],
  })
  userDialogVisible.value = true
  nextTick(() => userFormRef.value?.clearValidate())
}

async function saveUser() {
  const valid = await userFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  userSaving.value = true
  try {
    if (userDialogMode.value === 'create') {
      await usersApi.createUser({
        username: userForm.username.trim(),
        password: userForm.password,
        realName: userForm.realName.trim(),
        phone: userForm.phone.trim(),
        email: userForm.email.trim(),
        roleIds: userForm.roleIds.map(Number),
      })
      ElMessage.success('用户创建成功')
      pagination.page = 1
    } else {
      await usersApi.updateUser(userForm.id, {
        realName: userForm.realName.trim(),
        phone: userForm.phone.trim(),
        email: userForm.email.trim(),
      })
      ElMessage.success('用户信息已更新')
    }
    userDialogVisible.value = false
    await loadUsers()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    userSaving.value = false
  }
}

function openRoleDialog(row) {
  if (!canViewRoles.value) {
    ElMessage.warning('需要角色查看权限后才能分配角色')
    return
  }
  roleDialogUser.value = row
  selectedRoleIds.value = (row.roles || []).map((role) => String(role.id))
  roleDialogVisible.value = true
}

async function saveRoles() {
  if (selectedRoleIds.value.length === 0) {
    ElMessage.warning('请至少选择一个角色')
    return
  }
  roleDialogSaving.value = true
  try {
    await usersApi.assignUserRoles(roleDialogUser.value.id, selectedRoleIds.value.map(Number))
    ElMessage.success('用户角色已更新')
    roleDialogVisible.value = false
    await loadUsers()
  } catch (error) {
    ElMessage.error(error.message || '角色分配失败')
  } finally {
    roleDialogSaving.value = false
  }
}

function openResetDialog(row) {
  resetUser.value = row
  resetForm.newPassword = ''
  resetForm.confirmPassword = ''
  resetForm.copied = false
  resetDialogVisible.value = true
  nextTick(() => resetFormRef.value?.clearValidate())
}

function fillRandomPassword() {
  const password = generateTemporaryPassword()
  resetForm.newPassword = password
  resetForm.confirmPassword = password
  resetForm.copied = false
  resetFormRef.value?.clearValidate()
  ElMessage.info('已生成临时密码，请复制并确认')
}

async function copyResetPassword() {
  if (!resetForm.newPassword) {
    ElMessage.warning('请先生成或输入临时密码')
    return
  }
  try {
    await navigator.clipboard.writeText(resetForm.newPassword)
    resetForm.copied = true
    ElMessage.success('临时密码已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选择并复制临时密码')
  }
}

async function saveResetPassword() {
  const valid = await resetFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (!resetForm.copied) {
    ElMessage.warning('请先复制并确认临时密码')
    return
  }

  resetSaving.value = true
  try {
    await usersApi.resetUserPassword(resetUser.value.id, resetForm.newPassword)
    ElMessage.success(`已重置 ${resetUser.value.username} 的密码，请将临时密码告知用户`)
    resetDialogVisible.value = false
    await loadUsers()
  } catch (error) {
    ElMessage.error(error.message || '密码重置失败')
  } finally {
    resetSaving.value = false
  }
}

async function toggleStatus(row) {
  const nextStatus = row.status === 'active' ? 'disabled' : 'active'
  const actionText = nextStatus === 'disabled' ? '停用' : '启用'
  try {
    await ElMessageBox.confirm(
      nextStatus === 'disabled'
        ? `确定停用用户“${row.username}”吗？停用后该用户将无法登录。`
        : `确定启用用户“${row.username}”吗？`,
      '账号状态变更',
      {
        type: 'warning',
        confirmButtonText: actionText,
        cancelButtonText: '取消',
      },
    )
  } catch {
    return
  }

  try {
    await usersApi.updateUserStatus(row.id, nextStatus)
    ElMessage.success(`用户已${actionText}`)
    await loadUsers()
  } catch (error) {
    ElMessage.error(error.message || '操作失败，请稍后重试')
  }
}

async function deleteRow(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除用户“${row.username}”吗？存在业务记录或操作日志的用户不能删除，只能停用。`,
      '删除用户',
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
    await usersApi.deleteUser(row.id)
    ElMessage.success('用户已删除')
    if (users.value.length === 1 && pagination.page > 1) {
      pagination.page -= 1
    }
    await loadUsers()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

onMounted(async () => {
  await loadRoles()
  await loadUsers()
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

.toolbar-right {
  display: flex;
  align-items: center;
}

.keyword-input {
  width: 240px;
}

.filter-select {
  width: 140px;
}

.username-cell {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.role-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.muted-text {
  color: #a0ada5;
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

.form-tip {
  margin-top: 6px;
  color: #95a39b;
  font-size: 12px;
  line-height: 1.5;
}

.dialog-intro {
  margin: 0 0 16px;
  color: #6f8176;
  font-size: 13px;
  line-height: 1.7;
}

.password-tools {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}

.password-tools :deep(.el-button + .el-button) {
  margin-left: 0;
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

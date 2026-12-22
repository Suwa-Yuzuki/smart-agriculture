<template>
  <div class="management-page">
    <el-card shadow="never" class="page-card">
      <div class="page-toolbar">
        <div class="toolbar-left">
          <el-input
            v-model="filters.keyword"
            clearable
            placeholder="搜索角色名称、编码或说明"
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
            placeholder="角色状态"
            class="filter-select"
          >
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-button type="primary" @click="handleSearch">查询</el-button>
          <el-button @click="handleReset">重置</el-button>
        </div>
        <div class="toolbar-right">
          <el-button v-if="canCreate" type="primary" @click="openCreateDialog">
            <el-icon><Plus /></el-icon>
            新增角色
          </el-button>
        </div>
      </div>
    </el-card>

    <el-card shadow="never" class="page-card">
      <div class="records-title"><strong>角色列表</strong><span>共 {{roles.length}} 条</span></div>
<el-table scrollbar-always-on v-loading="loading" :data="roles" stripe>
        <el-table-column prop="name" label="角色名称" min-width="140" />
        <el-table-column label="角色编码" min-width="150">
          <template #default="{ row }">
            <el-tag type="info" effect="plain">{{ row.code }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="240" show-overflow-tooltip>
          <template #default="{ row }">{{ row.description || '-' }}</template>
        </el-table-column>
        <el-table-column prop="userCount" label="用户数" width="80" />
        <el-table-column prop="permissionCount" label="权限数" width="80" />
        <el-table-column label="状态" width="80">
          <template #default="{ row }">
            <el-tag :type="row.status === 'active' ? 'success' : 'info'" size="small">
              {{ row.status === 'active' ? '启用' : '停用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="80">
          <template #default="{ row }">
            <el-tag v-if="row.isSystem" type="success" size="small" effect="plain"> 内置 </el-tag>
            <span v-else class="muted-text">自定义</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-button v-if="canUpdate" link type="primary" @click="openEditDialog(row)">
                编辑
              </el-button>
              <el-button
                v-if="canAssign && canViewPermissions && row.code !== 'admin'"
                link
                type="primary"
                @click="openPermissionDialog(row)"
              >
                配置权限
              </el-button>
              <el-tooltip
                v-if="canDelete && !row.isSystem"
                :disabled="row.userCount === 0"
                content="该角色已分配给用户，不能删除"
                placement="top"
              >
                <span>
                  <el-button
                    link
                    type="danger"
                    :disabled="row.userCount > 0"
                    @click="deleteRole(row)"
                  >
                    删除
                  </el-button>
                </span>
              </el-tooltip>
            </div>
          </template>
        </el-table-column>
      </el-table>
      <p class="table-hint">
        内置角色的名称、编码不可修改且不能停用；系统管理员角色的权限固定为全部权限。
      </p>
    </el-card>

    <el-dialog
      v-model="roleDialogVisible"
      :title="roleDialogMode === 'create' ? '新增角色' : '编辑角色'"
      width="540px"
      destroy-on-close
    >
      <el-form ref="roleFormRef" :model="roleForm" :rules="roleFormRules" label-width="96px">
        <el-form-item label="角色名称" prop="name">
          <el-input
            v-model="roleForm.name"
            :disabled="roleDialogMode === 'edit' && roleForm.isSystem"
            placeholder="请输入角色名称"
          />
        </el-form-item>
        <el-form-item label="角色编码" prop="code">
          <el-input
            v-model="roleForm.code"
            :disabled="roleDialogMode === 'edit'"
            placeholder="以字母开头，允许字母、数字、下划线、短横线"
          />
        </el-form-item>
        <el-form-item label="角色说明" prop="description">
          <el-input
            v-model="roleForm.description"
            type="textarea"
            :rows="3"
            maxlength="255"
            show-word-limit
            placeholder="选填，简要说明该角色的职责范围"
          />
        </el-form-item>
        <el-form-item label="状态" prop="status">
          <el-select
            v-model="roleForm.status"
            :disabled="roleDialogMode === 'edit' && roleForm.isSystem"
            style="width: 100%"
          >
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="roleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="roleDialogSaving" @click="saveRole"> 保存 </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="permissionDialogVisible"
      :title="`配置角色权限 · ${permissionRole?.name || ''}`"
      width="680px"
      destroy-on-close
    >
      <div class="permission-tip">
        勾选需要授予该角色的菜单与操作权限。保存后，权限将在该角色用户的下一次请求时生效。
      </div>
      <div v-loading="permissionLoading" class="permission-tree-wrap">
        <el-tree
          ref="permissionTreeRef"
          :data="permissionTree"
          node-key="id"
          show-checkbox
          default-expand-all
          :props="{ label: 'name', children: 'children' }"
        >
          <template #default="{ data }">
            <span class="tree-node">
              <span>{{ data.name }}</span>
              <span class="tree-code">{{ data.code }}</span>
            </span>
          </template>
        </el-tree>
      </div>
      <template #footer>
        <el-button @click="permissionDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="permissionSaving" @click="saveRolePermissions">
          保存权限
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import { getPermissionTree } from '@/api/permissions'
import * as rolesApi from '@/api/roles'
import { useAuthStore } from '@/stores/auth'
import { listOf } from '@/utils/list'

const authStore = useAuthStore()
const loading = ref(false)
const roles = ref([])
const filters = reactive({ keyword: '', status: '' })

const roleDialogVisible = ref(false)
const roleDialogMode = ref('create')
const roleFormRef = ref()
const roleDialogSaving = ref(false)
const roleForm = reactive({
  id: null,
  name: '',
  code: '',
  description: '',
  status: 'active',
  isSystem: false,
})

const permissionDialogVisible = ref(false)
const permissionRole = ref(null)
const permissionTreeRef = ref()
const permissionTree = ref([])
const permissionLoading = ref(false)
const permissionSaving = ref(false)

const canCreate = computed(() => authStore.can('role:create'))
const canUpdate = computed(() => authStore.can('role:update'))
const canDelete = computed(() => authStore.can('role:delete'))
const canAssign = computed(() => authStore.can('role:assign-permission'))
const canViewPermissions = computed(() => authStore.can('permission:view'))

const roleFormRules = {
  name: [
    { required: true, message: '请输入角色名称', trigger: 'blur' },
    { max: 50, message: '角色名称不能超过 50 个字符', trigger: 'blur' },
  ],
  code: [
    { required: true, message: '请输入角色编码', trigger: 'blur' },
    {
      pattern: /^[A-Za-z][A-Za-z0-9_-]{1,49}$/,
      message: '角色编码需以字母开头，由 2-50 位字母、数字、下划线或短横线组成',
      trigger: 'blur',
    },
  ],
  description: [{ max: 255, message: '角色说明不能超过 255 个字符', trigger: 'blur' }],
  status: [{ required: true, message: '请选择角色状态', trigger: 'change' }],
}

async function loadRoles() {
  loading.value = true
  try {
    const params = {}
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    if (filters.status) params.status = filters.status
    const data = await rolesApi.listRoles(params)
    roles.value = listOf(data)
  } catch (error) {
    ElMessage.error(error.message || '加载角色列表失败')
  } finally {
    loading.value = false
  }
}

async function loadPermissions() {
  if (!canViewPermissions.value) return
  try {
    const data = await getPermissionTree()
    permissionTree.value = data.tree || []
  } catch (error) {
    ElMessage.error(error.message || '加载权限树失败')
  }
}

function handleSearch() {
  loadRoles()
}

function handleReset() {
  filters.keyword = ''
  filters.status = ''
  loadRoles()
}

function openCreateDialog() {
  roleDialogMode.value = 'create'
  Object.assign(roleForm, {
    id: null,
    name: '',
    code: '',
    description: '',
    status: 'active',
    isSystem: false,
  })
  roleDialogVisible.value = true
  nextTick(() => roleFormRef.value?.clearValidate())
}

function openEditDialog(row) {
  roleDialogMode.value = 'edit'
  Object.assign(roleForm, {
    id: row.id,
    name: row.name,
    code: row.code,
    description: row.description || '',
    status: row.status,
    isSystem: Boolean(row.isSystem),
  })
  roleDialogVisible.value = true
  nextTick(() => roleFormRef.value?.clearValidate())
}

async function saveRole() {
  const valid = await roleFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  roleDialogSaving.value = true
  try {
    if (roleDialogMode.value === 'create') {
      await rolesApi.createRole({
        name: roleForm.name.trim(),
        code: roleForm.code.trim(),
        description: roleForm.description.trim(),
        status: roleForm.status,
      })
      ElMessage.success('角色创建成功')
    } else {
      await rolesApi.updateRole(roleForm.id, {
        name: roleForm.name.trim(),
        description: roleForm.description.trim(),
        status: roleForm.status,
      })
      ElMessage.success('角色信息已更新')
    }
    roleDialogVisible.value = false
    await loadRoles()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    roleDialogSaving.value = false
  }
}

async function deleteRole(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除角色“${row.name}”吗？已分配给用户的角色不能删除。`,
      '删除角色',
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
    await rolesApi.deleteRole(row.id)
    ElMessage.success('角色已删除')
    await loadRoles()
  } catch (error) {
    ElMessage.error(error.message || '删除失败，请稍后重试')
  }
}

function collectLeafPermissionIds(grantedPermissionIds) {
  const granted = new Set(grantedPermissionIds.map((id) => String(id)))
  const result = []
  const walk = (nodes) => {
    nodes.forEach((node) => {
      const children = node.children || []
      if (children.length === 0) {
        if (granted.has(String(node.id))) result.push(node.id)
      } else {
        walk(children)
      }
    })
  }
  walk(permissionTree.value)
  return result
}

async function openPermissionDialog(row) {
  permissionRole.value = row
  permissionDialogVisible.value = true
  permissionLoading.value = true
  try {
    if (permissionTree.value.length === 0) await loadPermissions()
    const data = await rolesApi.getRolePermissions(row.id)
    await nextTick()
    await nextTick()
    permissionTreeRef.value?.setCheckedKeys(
      collectLeafPermissionIds(data.permissionIds || []),
      false,
    )
  } catch (error) {
    ElMessage.error(error.message || '加载角色权限失败')
  } finally {
    permissionLoading.value = false
  }
}

async function saveRolePermissions() {
  const tree = permissionTreeRef.value
  if (!tree) return
  const checked = tree.getCheckedKeys()
  const halfChecked = tree.getHalfCheckedKeys()
  const permissionIds = [...new Set([...checked, ...halfChecked])]

  permissionSaving.value = true
  try {
    await rolesApi.setRolePermissions(permissionRole.value.id, { permissionIds })
    ElMessage.success('角色权限已保存')
    permissionDialogVisible.value = false
    await loadRoles()
  } catch (error) {
    ElMessage.error(error.message || '保存权限失败')
  } finally {
    permissionSaving.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadRoles(), loadPermissions()])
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

.keyword-input {
  width: 270px;
}

.filter-select {
  width: 140px;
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

.table-hint {
  margin: 14px 0 0;
  color: #93a299;
  font-size: 12px;
  line-height: 1.7;
}

.permission-tip {
  margin-bottom: 12px;
  color: #6f8176;
  font-size: 13px;
  line-height: 1.7;
}

.permission-tree-wrap {
  min-height: 180px;
  max-height: 460px;
  padding: 12px 14px;
  overflow: auto;
  border: 1px solid #e8efeb;
  border-radius: 10px;
  background: #fbfdfb;
}

.tree-node {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.tree-code {
  color: #9aaba1;
  font-size: 12px;
}

.permission-tree-wrap :deep(.el-tree-node__content) {
  min-height: 32px;
}

@media (max-width: 860px) {
  .keyword-input,
  .filter-select {
    width: 100%;
  }

  .toolbar-left {
    width: 100%;
  }
}
</style>

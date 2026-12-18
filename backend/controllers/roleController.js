const roleService = require('../services/roleService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listRoles(req, res) {
  const list = await roleService.listRoles(req.query)
  sendSuccess(res, { list })
}

async function createRole(req, res) {
  const role = await roleService.createRole(req.body)
  await operationLogService.logRequest(req, {
    module: '角色权限',
    action: '新增角色',
    targetType: 'role',
    targetId: role.id,
    detail: `新增角色 ${role.name}（${role.code}）`,
    result: 'success',
  })
  sendSuccess(res, { role })
}

async function getRole(req, res) {
  const role = await roleService.getRole(req.params.id)
  sendSuccess(res, { role })
}

async function updateRole(req, res) {
  const role = await roleService.updateRole(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '角色权限',
    action: '编辑角色',
    targetType: 'role',
    targetId: role.id,
    detail: `编辑角色 ${role.name}（${role.code}）`,
    result: 'success',
  })
  sendSuccess(res, { role })
}

async function deleteRole(req, res) {
  const deleted = await roleService.deleteRole(req.params.id)
  await operationLogService.logRequest(req, {
    module: '角色权限',
    action: '删除角色',
    targetType: 'role',
    targetId: deleted.id,
    detail: `删除角色 ${deleted.name}（${deleted.code}）`,
    result: 'success',
  })
  sendSuccess(res, null)
}

async function getRolePermissions(req, res) {
  const data = await roleService.getRolePermissions(req.params.id)
  sendSuccess(res, data)
}

async function setRolePermissions(req, res) {
  const data = await roleService.setRolePermissions(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '角色权限',
    action: '配置角色权限',
    targetType: 'role',
    targetId: data.role.id,
    detail: `更新角色 ${data.role.name}（${data.role.code}）的权限`,
    result: 'success',
  })
  sendSuccess(res, data)
}

module.exports = {
  listRoles,
  createRole,
  getRole,
  updateRole,
  deleteRole,
  getRolePermissions,
  setRolePermissions,
}

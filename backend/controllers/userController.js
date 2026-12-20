const authService = require('../services/authService')
const userService = require('../services/userService')
const operationLogService = require('../services/operationLogService')
const { User, Role } = require('../models')
const { sendSuccess } = require('../utils/response')

async function listUserOptions(req, res) {
  const includeAdmin =
    (String(req.query.includeAdmin || '').toLowerCase() === 'true' ||
      String(req.query.includeAdmin || '') === '1') &&
    Boolean(req.user?.permissions?.includes('user:view'))
  const users = await User.findAll({
    where: { status: 'active' },
    attributes: ['id', 'username', 'realName', 'status', 'phone'],
    include: [
      {
        model: Role,
        as: 'roles',
        attributes: ['id', 'code', 'name', 'status'],
        through: { attributes: [] },
      },
    ],
    order: [
      ['id', 'ASC'],
      ['username', 'ASC'],
    ],
  })
  const list = users
    .filter((user) => {
      const roles = user.roles || []
      const isAdmin = roles.some((role) => role.code === 'admin')
      if (!includeAdmin && isAdmin) return false
      return true
    })
    .map((user) => ({
      id: user.id,
      username: user.username,
      realName: user.realName,
      status: user.status,
      roles: (user.roles || []).map((role) => ({
        id: role.id,
        code: role.code,
        name: role.name,
        status: role.status,
      })),
    }))
  sendSuccess(res, { list, total: list.length })
}

async function updateMe(req, res) {
  const user = await userService.updateOwnProfile(req.user.user.id, req.body)
  sendSuccess(res, { user })
}

async function changePassword(req, res) {
  await authService.changeOwnPassword(req.user.user.id, req.body)
  await operationLogService.logRequest(req, {
    module: '认证',
    action: '修改本人密码',
    targetType: 'user',
    targetId: req.user.user.id,
    detail: '修改本人密码成功，旧令牌已失效',
    result: 'success',
  })
  sendSuccess(res, null)
}

async function listUsers(req, res) {
  const data = await userService.listUsers(req.query)
  sendSuccess(res, data)
}

async function createUser(req, res) {
  const user = await userService.createUser(req.body)
  await operationLogService.logRequest(req, {
    module: '用户管理',
    action: '新增用户',
    targetType: 'user',
    targetId: user.id,
    detail: `新增用户 ${user.username}`,
    result: 'success',
  })
  sendSuccess(res, { user })
}

async function getUser(req, res) {
  const user = await userService.getUser(req.params.id)
  sendSuccess(res, { user })
}

async function updateUser(req, res) {
  const user = await userService.updateUser(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '用户管理',
    action: '编辑用户',
    targetType: 'user',
    targetId: user.id,
    detail: `编辑用户 ${user.username}`,
    result: 'success',
  })
  sendSuccess(res, { user })
}

async function updateUserStatus(req, res) {
  const user = await userService.updateUserStatus(
    req.params.id,
    req.body.status,
    req.user.user.id,
  )
  await operationLogService.logRequest(req, {
    module: '用户管理',
    action: req.body.status === 'active' ? '启用用户' : '停用用户',
    targetType: 'user',
    targetId: user.id,
    detail: `${req.body.status === 'active' ? '启用' : '停用'}用户 ${user.username}`,
    result: 'success',
  })
  sendSuccess(res, { user })
}

async function assignRoles(req, res) {
  const user = await userService.assignRoles(req.params.id, req.body.roleIds)
  await operationLogService.logRequest(req, {
    module: '用户管理',
    action: '分配用户角色',
    targetType: 'user',
    targetId: user.id,
    detail: `更新用户 ${user.username} 的角色：${user.roles
      .map((role) => role.code)
      .join(', ')}`,
    result: 'success',
  })
  sendSuccess(res, { user })
}

async function resetPassword(req, res) {
  const user = await userService.resetPassword(req.params.id, req.body.newPassword)
  await operationLogService.logRequest(req, {
    module: '用户管理',
    action: '重置用户密码',
    targetType: 'user',
    targetId: user.id,
    detail: `重置用户 ${user.username} 的密码，要求下次登录改密`,
    result: 'success',
  })
  sendSuccess(res, { user })
}

async function deleteUser(req, res) {
  const deleted = await userService.deleteUser(req.params.id, req.user.user.id)
  await operationLogService.logRequest(req, {
    module: '用户管理',
    action: '删除用户',
    targetType: 'user',
    targetId: deleted.id,
    detail: `删除用户 ${deleted.username}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listUserOptions,
  updateMe,
  changePassword,
  listUsers,
  createUser,
  getUser,
  updateUser,
  updateUserStatus,
  assignRoles,
  resetPassword,
  deleteUser,
}

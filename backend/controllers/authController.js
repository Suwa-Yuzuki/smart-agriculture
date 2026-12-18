const authService = require('../services/authService')
const accessService = require('../services/accessService')
const operationLogService = require('../services/operationLogService')
const { serializeSession } = require('../utils/serializers')
const { sendSuccess } = require('../utils/response')

async function register(req, res) {
  const user = await authService.register(req.body)
  const access = await accessService.getUserAccess(user.id)
  sendSuccess(res, {
    user: serializeSession(access).user,
  })
}

async function login(req, res) {
  const result = await authService.login({
    username: req.body.username,
    password: req.body.password,
    portal: req.body.portal,
    ip: req.ip,
  })
  const session = serializeSession(result.access)
  sendSuccess(res, {
    token: result.token,
    tokenType: result.tokenType,
    expiresIn: result.expiresIn,
    mustChangePassword: session.mustChangePassword,
    hasAdminPortal: session.hasAdminPortal,
    hasUserPortal: session.hasUserPortal,
    user: session.user,
    permissions: session.permissions,
    menus: session.menus,
  })
}

async function me(req, res) {
  sendSuccess(res, serializeSession(req.user))
}

async function logout(req, res) {
  await operationLogService.logRequest(req, {
    module: '认证',
    action: '退出登录',
    detail: '用户退出登录',
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  register,
  login,
  me,
  logout,
}

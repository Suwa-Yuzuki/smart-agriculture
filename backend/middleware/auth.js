const AppError = require('../utils/AppError')
const asyncHandler = require('../utils/asyncHandler')
const { verifyAccessToken } = require('../utils/jwt')
const accessService = require('../services/accessService')

const PASSWORD_CHANGE_WHITELIST = new Set([
  'GET /api/auth/me',
  'POST /api/auth/logout',
  'PUT /api/users/me/password',
])

function getRequestPath(req) {
  return `${req.method.toUpperCase()} ${req.originalUrl.split('?')[0].replace(/\/+$/, '')}`
}

const authenticate = asyncHandler(async (req, _res, next) => {
  const authorization = req.headers.authorization || ''
  const [scheme, token] = authorization.split(' ')
  if (!/^Bearer$/i.test(scheme || '') || !token) {
    throw new AppError(40101, '未登录或登录已失效，请重新登录', 401)
  }

  let payload
  try {
    payload = verifyAccessToken(token)
  } catch (_error) {
    throw new AppError(40101, '登录已失效，请重新登录', 401)
  }

  const access = await accessService.getUserAccess(payload.sub)
  if (
    !access ||
    access.user.status !== 'active' ||
    Number(payload.ver || 0) !== Number(access.user.tokenVersion || 0)
  ) {
    throw new AppError(40101, '登录已失效，请重新登录', 401)
  }

  req.user = access

  if (
    access.user.mustChangePassword &&
    !PASSWORD_CHANGE_WHITELIST.has(getRequestPath(req))
  ) {
    throw new AppError(40310, '请先修改初始密码或重置后的密码', 403)
  }

  next()
})

module.exports = authenticate

const { sequelize, User, Role } = require('../models')
const AppError = require('../utils/AppError')
const {
  hashPassword,
  comparePassword,
  validatePassword,
} = require('../utils/password')
const { signAccessToken, getTokenExpiresIn } = require('../utils/jwt')
const accessService = require('./accessService')
const operationLogService = require('./operationLogService')
const loginRateLimiter = require('./loginRateLimiter')

const LOGIN_ATTRIBUTES = [
  'id',
  'username',
  'passwordHash',
  'realName',
  'phone',
  'email',
  'status',
  'mustChangePassword',
  'tokenVersion',
  'lastLoginAt',
  'createdAt',
  'updatedAt',
]

function getRateLimitKey(ip, username) {
  return `${ip || 'unknown'}:${String(username || '').trim().toLowerCase()}`
}

async function register({ username, password, realName, phone, email }) {
  const passwordError = validatePassword(password)
  if (passwordError) {
    throw new AppError(40001, passwordError, 400)
  }

  const transaction = await sequelize.transaction()
  try {
    const existing = await User.findOne({
      where: { username },
      transaction,
    })
    if (existing) {
      throw new AppError(40901, '用户名已存在', 409)
    }

    const userRole = await Role.findOne({
      where: { code: 'user', status: 'active' },
      transaction,
    })
    if (!userRole) {
      throw new AppError(50000, '系统缺少可用的普通用户角色', 500)
    }

    const passwordHash = await hashPassword(password)
    const user = await User.create(
      {
        username,
        passwordHash,
        realName,
        phone: phone || null,
        email: email || null,
        status: 'active',
        mustChangePassword: 0,
        tokenVersion: 0,
      },
      { transaction },
    )
    await user.addRole(userRole, { transaction })
    await transaction.commit()
    return user
  } catch (error) {
    if (!transaction.finished) await transaction.rollback()
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '用户名已存在', 409)
    }
    throw error
  }
}

async function login({ username, password, portal, ip }) {
  const rateLimitKey = getRateLimitKey(ip, username)
  loginRateLimiter.check(rateLimitKey)

  const user = await User.findOne({
    where: { username },
    attributes: LOGIN_ATTRIBUTES,
  })

  if (!user) {
    loginRateLimiter.recordFailure(rateLimitKey)
    await operationLogService.log({
      username,
      module: '认证',
      action: '登录',
      detail: '用户名不存在或密码错误',
      result: 'failure',
      ip,
    })
    throw new AppError(40101, '用户名或密码错误或账号不可用', 401)
  }

  const passwordMatches = await comparePassword(password, user.passwordHash)
  if (!passwordMatches) {
    loginRateLimiter.recordFailure(rateLimitKey)
    await operationLogService.log({
      userId: user.id,
      username: user.username,
      module: '认证',
      action: '登录',
      detail: '密码错误',
      result: 'failure',
      ip,
    })
    throw new AppError(40101, '用户名或密码错误或账号不可用', 401)
  }

  if (user.status !== 'active') {
    loginRateLimiter.recordFailure(rateLimitKey)
    await operationLogService.log({
      userId: user.id,
      username: user.username,
      module: '认证',
      action: '登录',
      detail: '账号已停用',
      result: 'failure',
      ip,
    })
    throw new AppError(40101, '用户名或密码错误或账号不可用', 401)
  }

  const access = await accessService.getUserAccess(user.id)
  if (portal === 'admin' && !access.hasAdminPortal) {
    await operationLogService.log({
      userId: user.id,
      username: user.username,
      module: '认证',
      action: '管理端登录',
      detail: '无管理端访问权限',
      result: 'failure',
      ip,
    })
    throw new AppError(40301, '该账号没有管理端访问权限', 403)
  }

  const lastLoginAt = new Date()
  await user.update({ lastLoginAt })
  access.user.lastLoginAt = lastLoginAt
  loginRateLimiter.reset(rateLimitKey)

  const token = signAccessToken(user)
  await operationLogService.log({
    userId: user.id,
    username: user.username,
    module: '认证',
    action: portal === 'admin' ? '管理端登录' : '用户端登录',
    detail: '登录成功',
    result: 'success',
    ip,
  })

  return {
    token,
    tokenType: 'Bearer',
    expiresIn: getTokenExpiresIn(token),
    access,
  }
}

async function changeOwnPassword(userId, { oldPassword, newPassword }) {
  const passwordError = validatePassword(newPassword)
  if (passwordError) {
    throw new AppError(40001, passwordError, 400)
  }

  const user = await User.findByPk(userId, {
    attributes: [
      'id',
      'username',
      'passwordHash',
      'mustChangePassword',
      'tokenVersion',
      'status',
      'realName',
    ],
  })
  if (!user) {
    throw new AppError(40101, '用户不存在', 401)
  }

  const oldPasswordMatches = await comparePassword(oldPassword, user.passwordHash)
  if (!oldPasswordMatches) {
    throw new AppError(40001, '原密码不正确', 400)
  }

  if (await comparePassword(newPassword, user.passwordHash)) {
    throw new AppError(40001, '新密码不能与原密码相同', 400)
  }

  const passwordHash = await hashPassword(newPassword)
  await user.update({
    passwordHash,
    mustChangePassword: 0,
    tokenVersion: Number(user.tokenVersion || 0) + 1,
  })
  return user
}

module.exports = {
  register,
  login,
  changeOwnPassword,
}

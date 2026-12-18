const AppError = require('../utils/AppError')

function requirePermission(codes) {
  const required = Array.isArray(codes) ? codes : [codes]
  return (req, _res, next) => {
    const permissions = req.user?.permissions || []
    if (!required.some((code) => permissions.includes(code))) {
      return next(new AppError(40301, '无权限执行该操作', 403))
    }
    return next()
  }
}

function requireAdminPortal(req, _res, next) {
  if (!req.user?.hasAdminPortal) {
    return next(new AppError(40301, '无管理端访问权限', 403))
  }
  return next()
}

function requireUserPortal(req, _res, next) {
  if (!req.user?.hasUserPortal) {
    return next(new AppError(40301, '无用户端访问权限', 403))
  }
  return next()
}

module.exports = {
  requirePermission,
  requireAdminPortal,
  requireUserPortal,
}

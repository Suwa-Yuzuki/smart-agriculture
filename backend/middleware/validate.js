const { validationResult } = require('express-validator')
const AppError = require('../utils/AppError')

module.exports = function validate(req, _res, next) {
  const result = validationResult(req)
  if (result.isEmpty()) return next()

  return next(
    new AppError(40001, '参数校验失败', 400, {
      errors: result.array().map((error) => ({
        field: error.path,
        message: error.msg,
        location: error.location,
      })),
    }),
  )
}

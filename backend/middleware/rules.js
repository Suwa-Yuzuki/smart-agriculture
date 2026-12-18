const { body, param, query } = require('express-validator')
const { validatePassword } = require('../utils/password')
const {
  USERNAME_PATTERN,
  ROLE_CODE_PATTERN,
  PHONE_PATTERN,
} = require('../utils/validators')

function usernameRule() {
  return body('username')
    .isString()
    .withMessage('用户名格式不正确')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('用户名不能为空')
    .bail()
    .matches(USERNAME_PATTERN)
    .withMessage('用户名为 3-30 位字母、数字、下划线或中文')
}

function loginUsernameRule() {
  return body('username')
    .isString()
    .withMessage('请输入用户名')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('请输入用户名')
    .bail()
    .isLength({ max: 50 })
    .withMessage('用户名长度不能超过 50 个字符')
}

function passwordRule(field = 'password') {
  return body(field)
    .isString()
    .withMessage('密码必须为字符串')
    .bail()
    .custom((value) => {
      const message = validatePassword(value)
      if (message) throw new Error(message)
      return true
    })
}

function confirmPasswordRule(field = 'confirmPassword', target = 'password') {
  return body(field)
    .isString()
    .withMessage('请再次输入密码')
    .bail()
    .custom((value, { req }) => {
      if (value !== req.body[target]) {
        throw new Error('两次输入的密码不一致')
      }
      return true
    })
}

function oldPasswordRule() {
  return body('oldPassword')
    .isString()
    .withMessage('请输入原密码')
    .bail()
    .notEmpty()
    .withMessage('请输入原密码')
    .bail()
    .isLength({ max: 128 })
    .withMessage('原密码长度不正确')
}

function realNameRule() {
  return body('realName')
    .isString()
    .withMessage('姓名格式不正确')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('姓名不能为空')
    .bail()
    .isLength({ max: 50 })
    .withMessage('姓名不能超过 50 个字符')
}

function optionalRealNameRule() {
  return body('realName')
    .optional()
    .isString()
    .withMessage('姓名格式不正确')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('姓名不能为空')
    .bail()
    .isLength({ max: 50 })
    .withMessage('姓名不能超过 50 个字符')
}

function optionalPhoneRule() {
  return body('phone')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('手机号格式不正确')
    .bail()
    .trim()
    .matches(PHONE_PATTERN)
    .withMessage('请输入正确的 11 位手机号')
}

function optionalEmailRule() {
  return body('email')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('邮箱格式不正确')
    .bail()
    .trim()
    .isEmail()
    .withMessage('邮箱格式不正确')
    .bail()
    .isLength({ max: 100 })
    .withMessage('邮箱不能超过 100 个字符')
}

function roleIdsRule() {
  return body('roleIds')
    .isArray({ min: 1 })
    .withMessage('请至少选择一个角色')
    .bail()
    .custom((roleIds) =>
      roleIds.every((id) => Number.isInteger(Number(id)) && Number(id) > 0),
    )
    .withMessage('角色ID格式不正确')
}

function statusRule() {
  return body('status')
    .isIn(['active', 'disabled'])
    .withMessage('状态值不正确')
}

function optionalRoleStatusRule() {
  return body('status')
    .optional()
    .isIn(['active', 'disabled'])
    .withMessage('状态值不正确')
}

function roleNameRule(required = true) {
  let chain = body('name')
  chain = required ? chain.isString() : chain.optional().isString()
  return chain
    .withMessage('角色名称格式不正确')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('角色名称不能为空')
    .bail()
    .isLength({ max: 50 })
    .withMessage('角色名称不能超过 50 个字符')
}

function roleCodeRule(required = true) {
  let chain = body('code')
  chain = required ? chain.isString() : chain.optional().isString()
  return chain
    .withMessage('角色编码格式不正确')
    .bail()
    .trim()
    .notEmpty()
    .withMessage('角色编码不能为空')
    .bail()
    .matches(ROLE_CODE_PATTERN)
    .withMessage('角色编码需以字母开头，由 2-50 位字母、数字、下划线或短横线组成')
}

function optionalRoleDescriptionRule() {
  return body('description')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('角色说明格式不正确')
    .bail()
    .trim()
    .isLength({ max: 255 })
    .withMessage('角色说明不能超过 255 个字符')
}

function permissionRules() {
  return [
    body('permissionIds')
      .optional()
      .isArray()
      .withMessage('权限列表格式不正确')
      .bail()
      .custom((ids) =>
        ids.every((id) => Number.isInteger(Number(id)) && Number(id) > 0),
      )
      .withMessage('权限ID格式不正确'),
    body('permissionCodes')
      .optional()
      .isArray()
      .withMessage('权限列表格式不正确')
      .bail()
      .custom((codes) =>
        codes.every((code) => typeof code === 'string' && code.trim().length > 0),
      )
      .withMessage('权限码格式不正确'),
    body().custom((_value, { req }) => {
      if (req.body.permissionIds === undefined && req.body.permissionCodes === undefined) {
        throw new Error('请提供权限列表')
      }
      return true
    }),
  ]
}

function idParamRule() {
  return param('id')
    .isInt({ min: 1 })
    .withMessage('ID格式不正确')
    .toInt()
}

function userListQueryRules() {
  return [
    query('page').optional().isInt({ min: 1 }).withMessage('页码格式不正确').toInt(),
    query('pageSize')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('每页数量为 1-100')
      .toInt(),
    query('keyword')
      .optional()
      .isString()
      .withMessage('搜索关键字格式不正确')
      .bail()
      .trim()
      .isLength({ max: 50 })
      .withMessage('搜索关键字不能超过 50 个字符'),
    query('status')
      .optional()
      .isIn(['active', 'disabled'])
      .withMessage('状态值不正确'),
    query('roleId').optional().isInt({ min: 1 }).withMessage('角色ID格式不正确').toInt(),
  ]
}

function roleListQueryRules() {
  return [
    query('keyword')
      .optional()
      .isString()
      .withMessage('搜索关键字格式不正确')
      .bail()
      .trim()
      .isLength({ max: 50 })
      .withMessage('搜索关键字不能超过 50 个字符'),
    query('status')
      .optional()
      .isIn(['active', 'disabled'])
      .withMessage('状态值不正确'),
  ]
}

module.exports = {
  usernameRule,
  loginUsernameRule,
  passwordRule,
  confirmPasswordRule,
  oldPasswordRule,
  realNameRule,
  optionalRealNameRule,
  optionalPhoneRule,
  optionalEmailRule,
  roleIdsRule,
  statusRule,
  optionalRoleStatusRule,
  roleNameRule,
  roleCodeRule,
  optionalRoleDescriptionRule,
  permissionRules,
  idParamRule,
  userListQueryRules,
  roleListQueryRules,
}

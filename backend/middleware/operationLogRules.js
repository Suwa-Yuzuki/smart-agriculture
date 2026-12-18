const { query } = require('express-validator')
const {
  optionalQueryDateTimeRule,
  optionalQueryEnumRule,
  paginationQueryRules,
} = require('./businessRules')

function operationLogListQueryRules() {
  return [
    ...paginationQueryRules(),
    query('username')
      .optional()
      .isString()
      .withMessage('操作人筛选格式不正确')
      .bail()
      .trim()
      .isLength({ max: 50 })
      .withMessage('操作人筛选不能超过 50 个字符'),
    query('module')
      .optional()
      .isString()
      .withMessage('模块筛选格式不正确')
      .bail()
      .trim()
      .isLength({ max: 50 })
      .withMessage('模块筛选不能超过 50 个字符'),
    query('action')
      .optional()
      .isString()
      .withMessage('动作筛选格式不正确')
      .bail()
      .trim()
      .isLength({ max: 50 })
      .withMessage('动作筛选不能超过 50 个字符'),
    optionalQueryEnumRule('result', ['success', 'failure'], '结果'),
    optionalQueryDateTimeRule('startTime', '开始时间'),
    optionalQueryDateTimeRule('endTime', '结束时间'),
    optionalQueryDateTimeRule('startDate', '开始日期'),
    optionalQueryDateTimeRule('endDate', '结束日期'),
  ]
}

module.exports = {
  operationLogListQueryRules,
}

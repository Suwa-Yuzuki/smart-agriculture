const { body } = require('express-validator')
const { optionalNonEmptyStringField } = require('./businessRules')
const { booleanField } = require('./ruleHelpers')

function percentField(name, label) {
  return body(name)
    .optional()
    .isFloat({ min: 0, max: 100 })
    .withMessage(`${label}必须是 0-100 之间的数值`)
    .toFloat()
}

function systemConfigUpdateRules() {
  return [
    optionalNonEmptyStringField('platformName', '平台名称', 50),
    body('warningReminderHours')
      .optional()
      .isInt({ min: 1, max: 8760 })
      .withMessage('预警催办时限必须是 1-8760 的整数')
      .toInt(),
    body('envWarningConsecutiveDays')
      .optional()
      .isInt({ min: 1, max: 30 })
      .withMessage('阈值连续越限天数必须是 1-30 的整数')
      .toInt(),
    percentField('yieldFluctuationPct', '产量浮动区间'),
    percentField('unhandledLossMinPct', '未处理预警最小减产比例'),
    percentField('unhandledLossMaxPct', '未处理预警最大减产比例'),
    percentField('autoHandlingProbabilityPct', '自动处理概率'),
    booleanField('singleActiveBatchEnforced', '单活动批次约束', { optional: true }),
    body('genericVarietyTerms').optional().isString().withMessage('品种泛化词集合格式不正确'),
  ]
}

module.exports = {
  systemConfigUpdateRules,
}

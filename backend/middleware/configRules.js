const { body } = require('express-validator')
const {
  optionalNonEmptyStringField,
} = require('./businessRules')
const { booleanField } = require('./ruleHelpers')

function systemConfigUpdateRules() {
  return [
    optionalNonEmptyStringField('platformName', '平台名称', 50),
    booleanField('simulationEnabled', '环境模拟任务开关', { optional: true }),
    body('samplingIntervalSeconds')
      .optional()
      .isInt({ min: 10, max: 3600 })
      .withMessage('采样周期必须是 10-3600 秒的整数')
      .toInt(),
  ]
}

module.exports = {
  systemConfigUpdateRules,
}

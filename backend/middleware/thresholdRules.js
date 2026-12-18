const { body, query } = require('express-validator')
const {
  nullableStringField,
  optionalDecimalField,
  optionalEnumField,
  optionalIntegerField,
  optionalQueryEnumRule,
  optionalQueryIdRule,
  paginationQueryRules,
  requiredIntegerField,
} = require('./businessRules')
const { booleanField, optionalQueryBooleanRule } = require('./ruleHelpers')

const METRICS = ['temperature', 'humidity', 'light']
const LIMIT_MAX = 99999999.99

function thresholdBoundsRules() {
  const options = { min: -LIMIT_MAX, max: LIMIT_MAX }
  return [
    optionalDecimalField(
      'lowerLimit',
      '下限',
      options,
      `下限必须在 -${LIMIT_MAX} 至 ${LIMIT_MAX} 之间`,
    ),
    optionalDecimalField(
      'upperLimit',
      '上限',
      options,
      `上限必须在 -${LIMIT_MAX} 至 ${LIMIT_MAX} 之间`,
    ),
  ]
}

function thresholdCreateRules() {
  return [
    requiredIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    body('metric').isIn(METRICS).withMessage('指标值不正确'),
    ...thresholdBoundsRules(),
    booleanField('enabled', '启用状态', { optional: true }),
    nullableStringField('remark', '备注', 255),
  ]
}

function thresholdUpdateRules() {
  return [
    optionalIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    optionalEnumField('metric', METRICS, '指标'),
    ...thresholdBoundsRules(),
    booleanField('enabled', '启用状态', { optional: true }),
    nullableStringField('remark', '备注', 255),
  ]
}

function thresholdStatusRules() {
  return [booleanField('enabled', '启用状态')]
}

function thresholdListQueryRules() {
  return [
    ...paginationQueryRules(),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryEnumRule('metric', METRICS, '指标'),
    optionalQueryBooleanRule('enabled', '启用状态'),
  ]
}

function thresholdEffectiveQueryRules() {
  return [
    query('farmId')
      .isInt({ min: 1 })
      .withMessage('农场ID格式不正确')
      .toInt(),
    query('areaId')
      .optional()
      .isInt({ min: 1 })
      .withMessage('区域ID格式不正确')
      .toInt(),
  ]
}

module.exports = {
  METRICS,
  thresholdCreateRules,
  thresholdUpdateRules,
  thresholdStatusRules,
  thresholdListQueryRules,
  thresholdEffectiveQueryRules,
}

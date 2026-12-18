const { query } = require('express-validator')
const {
  optionalDateTimeField,
  optionalEnumField,
  optionalIntegerField,
  optionalQueryDateTimeRule,
  optionalQueryEnumRule,
  optionalQueryIdRule,
  paginationQueryRules,
} = require('./businessRules')

const METRICS = ['temperature', 'humidity', 'light']
const GRANULARITIES = ['hour', 'day']

function environmentListQueryRules() {
  return [
    ...paginationQueryRules(),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryIdRule('deviceId', '设备ID'),
    optionalQueryEnumRule('metric', METRICS, '指标'),
    optionalQueryDateTimeRule('startTime', '开始时间'),
    optionalQueryDateTimeRule('endTime', '结束时间'),
    optionalQueryDateTimeRule('startDate', '开始日期'),
    optionalQueryDateTimeRule('endDate', '结束日期'),
  ]
}

function environmentLatestQueryRules() {
  return [
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryIdRule('deviceId', '设备ID'),
  ]
}

function environmentTrendQueryRules() {
  return [
    query('metric').isIn(METRICS).withMessage('指标值不正确'),
    query('granularity')
      .optional()
      .isIn(GRANULARITIES)
      .withMessage('聚合粒度值不正确'),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryIdRule('deviceId', '设备ID'),
    optionalQueryDateTimeRule('startTime', '开始时间'),
    optionalQueryDateTimeRule('endTime', '结束时间'),
    optionalQueryDateTimeRule('startDate', '开始日期'),
    optionalQueryDateTimeRule('endDate', '结束日期'),
  ]
}

function environmentCleanupRules() {
  return [
    optionalIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    optionalIntegerField('deviceId', '设备', { min: 1 }),
    optionalEnumField('metric', METRICS, '指标'),
    optionalDateTimeField('startTime', '开始时间'),
    optionalDateTimeField('endTime', '结束时间'),
    optionalDateTimeField('startDate', '开始日期'),
    optionalDateTimeField('endDate', '结束日期'),
  ]
}

module.exports = {
  METRICS,
  GRANULARITIES,
  environmentListQueryRules,
  environmentLatestQueryRules,
  environmentTrendQueryRules,
  environmentCleanupRules,
}

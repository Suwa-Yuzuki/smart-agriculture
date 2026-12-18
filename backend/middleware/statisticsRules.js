const { query } = require('express-validator')
const {
  optionalQueryDateTimeRule,
  optionalQueryEnumRule,
  optionalQueryIdRule,
} = require('./businessRules')

const METRICS = ['temperature', 'humidity', 'light']
const DIRECTIONS = ['high', 'low']
const WARNING_STATUSES = ['pending', 'handled']
const GRANULARITIES = ['hour', 'day']

function timeRangeQueryRules() {
  return [
    optionalQueryDateTimeRule('startTime', '开始时间'),
    optionalQueryDateTimeRule('endTime', '结束时间'),
    optionalQueryDateTimeRule('startDate', '开始日期'),
    optionalQueryDateTimeRule('endDate', '结束日期'),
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
    ...timeRangeQueryRules(),
  ]
}

function warningStatisticsQueryRules() {
  return [
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryIdRule('deviceId', '设备ID'),
    optionalQueryEnumRule('metric', METRICS, '指标'),
    optionalQueryEnumRule('direction', DIRECTIONS, '异常方向'),
    optionalQueryEnumRule('status', WARNING_STATUSES, '预警状态'),
    query('granularity')
      .optional()
      .isIn(GRANULARITIES)
      .withMessage('聚合粒度值不正确'),
    ...timeRangeQueryRules(),
  ]
}

function plantingAreaQueryRules() {
  return [
    optionalQueryIdRule('cropId', '作物ID'),
    optionalQueryIdRule('farmId', '农场ID'),
    ...timeRangeQueryRules(),
  ]
}

function yieldQueryRules() {
  return [
    optionalQueryIdRule('cropId', '作物ID'),
    optionalQueryIdRule('farmId', '农场ID'),
    ...timeRangeQueryRules(),
  ]
}

module.exports = {
  METRICS,
  DIRECTIONS,
  WARNING_STATUSES,
  environmentTrendQueryRules,
  warningStatisticsQueryRules,
  plantingAreaQueryRules,
  yieldQueryRules,
}

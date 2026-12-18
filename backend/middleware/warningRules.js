const {
  optionalQueryDateTimeRule,
  optionalQueryEnumRule,
  optionalQueryIdRule,
  paginationQueryRules,
  requiredStringField,
} = require('./businessRules')

const WARNING_STATUSES = ['pending', 'handled']
const WARNING_DIRECTIONS = ['high', 'low']
const METRICS = ['temperature', 'humidity', 'light']

function warningListQueryRules() {
  return [
    ...paginationQueryRules(),
    optionalQueryEnumRule('status', WARNING_STATUSES, '预警状态'),
    optionalQueryEnumRule('metric', METRICS, '指标'),
    optionalQueryEnumRule('direction', WARNING_DIRECTIONS, '异常方向'),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryIdRule('deviceId', '设备ID'),
    optionalQueryDateTimeRule('startTime', '开始时间'),
    optionalQueryDateTimeRule('endTime', '结束时间'),
    optionalQueryDateTimeRule('startDate', '开始日期'),
    optionalQueryDateTimeRule('endDate', '结束日期'),
  ]
}

function warningHandleRules() {
  return [requiredStringField('handleNote', '处理说明', 500)]
}

module.exports = {
  WARNING_STATUSES,
  WARNING_DIRECTIONS,
  METRICS,
  warningListQueryRules,
  warningHandleRules,
}

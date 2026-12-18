const { body, query } = require('express-validator')
const {
  keywordQueryRules,
  nullableStringField,
  optionalEnumField,
  optionalIntegerField,
  optionalNonEmptyStringField,
  optionalQueryEnumRule,
  optionalQueryIdRule,
  paginationQueryRules,
  requiredIntegerField,
  requiredStringField,
} = require('./businessRules')

const DEVICE_TYPES = ['temperature', 'humidity', 'light']
const DEVICE_STATUSES = ['active', 'disabled']

function deviceCreateRules() {
  return [
    requiredStringField('deviceNo', '设备编号', 50),
    requiredStringField('name', '设备名称', 100),
    body('type').isIn(DEVICE_TYPES).withMessage('设备类型值不正确'),
    requiredIntegerField('farmId', '绑定农场', { min: 1 }),
    optionalIntegerField('areaId', '绑定区域', { min: 1 }),
    body('status').optional().isIn(DEVICE_STATUSES).withMessage('设备状态值不正确'),
    nullableStringField('remark', '备注', 255),
  ]
}

function deviceUpdateRules() {
  return [
    optionalNonEmptyStringField('deviceNo', '设备编号', 50),
    optionalNonEmptyStringField('name', '设备名称', 100),
    optionalEnumField('type', DEVICE_TYPES, '设备类型'),
    optionalIntegerField('farmId', '绑定农场', { min: 1 }),
    optionalIntegerField('areaId', '绑定区域', { min: 1 }),
    optionalEnumField('status', DEVICE_STATUSES, '设备状态'),
    nullableStringField('remark', '备注', 255),
  ]
}

function deviceStatusRules() {
  return [
    body('status').isIn(DEVICE_STATUSES).withMessage('设备状态值不正确'),
  ]
}

function deviceListQueryRules() {
  return [
    ...paginationQueryRules(),
    ...keywordQueryRules(),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('areaId', '区域ID'),
    optionalQueryEnumRule('type', DEVICE_TYPES, '设备类型'),
    optionalQueryEnumRule('status', DEVICE_STATUSES, '设备状态'),
  ]
}

module.exports = {
  deviceCreateRules,
  deviceUpdateRules,
  deviceStatusRules,
  deviceListQueryRules,
}

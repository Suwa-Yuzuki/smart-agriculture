const { body, query } = require('express-validator')
const { isDateOnlyString } = require('../utils/validators')
const { isDateTimeString } = require('../utils/datetime')

const FARM_AREA_MAX = 9999999999.99
const TEMP_MIN = -999.99
const TEMP_MAX = 999.99
const LIGHT_MAX = 99999999.99
const PLAN_STATUSES = ['planned', 'in_progress', 'completed', 'cancelled']
const BATCH_STATUSES = ['planned', 'growing', 'harvestable', 'harvested']
const FARMING_TYPES = ['sowing', 'fertilizing', 'irrigation', 'weeding', 'other']

function requiredStringField(field, label, maxLength) {
  return body(field)
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .trim()
    .notEmpty()
    .withMessage(`${label}不能为空`)
    .bail()
    .isLength({ max: maxLength })
    .withMessage(`${label}不能超过 ${maxLength} 个字符`)
}

function optionalNonEmptyStringField(field, label, maxLength) {
  return body(field)
    .optional()
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .trim()
    .notEmpty()
    .withMessage(`${label}不能为空`)
    .bail()
    .isLength({ max: maxLength })
    .withMessage(`${label}不能超过 ${maxLength} 个字符`)
}

function nullableStringField(field, label, maxLength) {
  return body(field)
    .optional({ values: 'falsy' })
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .trim()
    .isLength({ max: maxLength })
    .withMessage(`${label}不能超过 ${maxLength} 个字符`)
}

function requiredDecimalField(field, label, options, message) {
  return body(field)
    .isFloat(options)
    .withMessage(message || `${label}格式不正确`)
    .bail()
    .toFloat()
}

function optionalDecimalField(field, label, options, message) {
  return body(field)
    .optional({ values: 'null' })
    .isFloat(options)
    .withMessage(message || `${label}格式不正确`)
    .bail()
    .toFloat()
}

function requiredIntegerField(field, label, options) {
  return body(field)
    .isInt(options)
    .withMessage(`${label}格式不正确`)
    .bail()
    .toInt()
}

function optionalIntegerField(field, label, options) {
  return body(field)
    .optional({ values: 'null' })
    .isInt(options)
    .withMessage(`${label}格式不正确`)
    .bail()
    .toInt()
}

function optionalStatusRule() {
  return body('status')
    .optional()
    .isIn(['active', 'disabled'])
    .withMessage('状态值不正确')
}

function farmCreateRules() {
  return [
    requiredStringField('name', '农场名称', 100),
    requiredStringField('location', '农场位置', 200),
    requiredDecimalField(
      'area',
      '农场面积',
      { gt: 0, max: FARM_AREA_MAX },
      '农场面积必须大于 0，且不超过 9999999999.99',
    ),
    nullableStringField('managerName', '负责人', 50),
    nullableStringField('contact', '联系方式', 50),
    nullableStringField('description', '农场简介', 2000),
    optionalStatusRule(),
  ]
}

function farmUpdateRules() {
  return [
    optionalNonEmptyStringField('name', '农场名称', 100),
    optionalNonEmptyStringField('location', '农场位置', 200),
    optionalDecimalField(
      'area',
      '农场面积',
      { gt: 0, max: FARM_AREA_MAX },
      '农场面积必须大于 0，且不超过 9999999999.99',
    ),
    nullableStringField('managerName', '负责人', 50),
    nullableStringField('contact', '联系方式', 50),
    nullableStringField('description', '农场简介', 2000),
    optionalStatusRule(),
  ]
}

function farmAreaCreateRules() {
  return [
    requiredIntegerField('farmId', '所属农场', { min: 1 }),
    requiredStringField('name', '区域名称', 100),
    requiredDecimalField(
      'area',
      '区域面积',
      { gt: 0, max: FARM_AREA_MAX },
      '区域面积必须大于 0，且不超过 9999999999.99',
    ),
    nullableStringField('location', '区域位置', 200),
    nullableStringField('description', '区域说明', 500),
    optionalStatusRule(),
  ]
}

function farmAreaUpdateRules() {
  return [
    optionalIntegerField('farmId', '所属农场', { min: 1 }),
    optionalNonEmptyStringField('name', '区域名称', 100),
    optionalDecimalField(
      'area',
      '区域面积',
      { gt: 0, max: FARM_AREA_MAX },
      '区域面积必须大于 0，且不超过 9999999999.99',
    ),
    nullableStringField('location', '区域位置', 200),
    nullableStringField('description', '区域说明', 500),
    optionalStatusRule(),
  ]
}

function cropCategoryCreateRules() {
  return [
    requiredStringField('name', '分类名称', 50),
    nullableStringField('description', '分类说明', 255),
    optionalIntegerField('sort', '排序号', { min: 0, max: 999999999 }),
  ]
}

function cropCategoryUpdateRules() {
  return [
    optionalNonEmptyStringField('name', '分类名称', 50),
    nullableStringField('description', '分类说明', 255),
    optionalIntegerField('sort', '排序号', { min: 0, max: 999999999 }),
  ]
}

function cropBaseRules(requiredCategoryAndName) {
  const rules = [
    requiredCategoryAndName
      ? requiredIntegerField('categoryId', '作物分类', { min: 1 })
      : optionalIntegerField('categoryId', '作物分类', { min: 1 }),
    requiredCategoryAndName
      ? requiredStringField('name', '作物名称', 100)
      : optionalNonEmptyStringField('name', '作物名称', 100),
    nullableStringField('variety', '品种', 100),
    optionalIntegerField('growthCycleDays', '生长周期', {
      min: 1,
      max: 36500,
    }),
    optionalDecimalField('suitableTempMin', '适宜温度下限', {
      min: TEMP_MIN,
      max: TEMP_MAX,
    }),
    optionalDecimalField('suitableTempMax', '适宜温度上限', {
      min: TEMP_MIN,
      max: TEMP_MAX,
    }),
    optionalDecimalField('suitableHumidityMin', '适宜湿度下限', {
      min: 0,
      max: 100,
    }),
    optionalDecimalField('suitableHumidityMax', '适宜湿度上限', {
      min: 0,
      max: 100,
    }),
    optionalDecimalField('suitableLightMin', '适宜光照下限', {
      min: 0,
      max: LIGHT_MAX,
    }),
    optionalDecimalField('suitableLightMax', '适宜光照上限', {
      min: 0,
      max: LIGHT_MAX,
    }),
    nullableStringField('requirements', '种植要求', 2000),
    optionalStatusRule(),
  ]
  return rules
}

function cropCreateRules() {
  return cropBaseRules(true)
}

function cropUpdateRules() {
  return cropBaseRules(false)
}

function paginationQueryRules() {
  return [
    query('page').optional().isInt({ min: 1 }).withMessage('页码格式不正确').toInt(),
    query('pageSize')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('每页数量为 1-100')
      .toInt(),
  ]
}

function keywordQueryRules() {
  return [
    query('keyword')
      .optional()
      .isString()
      .withMessage('搜索关键字格式不正确')
      .bail()
      .trim()
      .isLength({ max: 100 })
      .withMessage('搜索关键字不能超过 100 个字符'),
    query('name')
      .optional()
      .isString()
      .withMessage('名称筛选格式不正确')
      .bail()
      .trim()
      .isLength({ max: 100 })
      .withMessage('名称筛选不能超过 100 个字符'),
  ]
}

function statusQueryRule() {
  return query('status')
    .optional()
    .isIn(['active', 'disabled'])
    .withMessage('状态值不正确')
}

function farmListQueryRules() {
  return [...paginationQueryRules(), ...keywordQueryRules(), statusQueryRule()]
}

function farmAreaListQueryRules() {
  return [
    query('farmId')
      .optional()
      .isInt({ min: 1 })
      .withMessage('农场ID格式不正确')
      .toInt(),
    statusQueryRule(),
  ]
}

function cropListQueryRules() {
  return [
    ...paginationQueryRules(),
    ...keywordQueryRules(),
    query('categoryId')
      .optional()
      .isInt({ min: 1 })
      .withMessage('作物分类ID格式不正确')
      .toInt(),
    statusQueryRule(),
  ]
}

function requiredDateField(field, label) {
  return body(field)
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .custom(isDateOnlyString)
    .withMessage(`${label}格式不正确`)
}

function optionalDateField(field, label) {
  return body(field)
    .optional({ values: 'falsy' })
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .custom(isDateOnlyString)
    .withMessage(`${label}格式不正确`)
}

function optionalEnumField(field, values, label) {
  return body(field).optional().isIn(values).withMessage(`${label}值不正确`)
}

function optionalQueryIdRule(field, label) {
  return query(field)
    .optional()
    .isInt({ min: 1 })
    .withMessage(`${label}格式不正确`)
    .toInt()
}

function optionalQueryEnumRule(field, values, label) {
  return query(field).optional().isIn(values).withMessage(`${label}值不正确`)
}

function optionalQueryDateRule(field, label) {
  return query(field)
    .optional()
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .custom(isDateOnlyString)
    .withMessage(`${label}格式不正确`)
}

function plantingPlanCreateRules() {
  return [
    requiredStringField('name', '计划名称', 100),
    requiredIntegerField('cropId', '作物', { min: 1 }),
    requiredIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    requiredDecimalField(
      'plannedArea',
      '计划面积',
      { gt: 0, max: FARM_AREA_MAX },
      '计划面积必须大于 0，且不超过 9999999999.99',
    ),
    requiredDateField('startDate', '计划开始日期'),
    requiredDateField('endDate', '计划结束日期'),
    nullableStringField('managerName', '负责人', 50),
    optionalEnumField('status', PLAN_STATUSES, '计划状态'),
    nullableStringField('remark', '备注', 500),
  ]
}

function plantingPlanUpdateRules() {
  return [
    optionalNonEmptyStringField('name', '计划名称', 100),
    optionalIntegerField('cropId', '作物', { min: 1 }),
    optionalIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    optionalDecimalField(
      'plannedArea',
      '计划面积',
      { gt: 0, max: FARM_AREA_MAX },
      '计划面积必须大于 0，且不超过 9999999999.99',
    ),
    optionalDateField('startDate', '计划开始日期'),
    optionalDateField('endDate', '计划结束日期'),
    nullableStringField('managerName', '负责人', 50),
    optionalEnumField('status', PLAN_STATUSES, '计划状态'),
    nullableStringField('remark', '备注', 500),
  ]
}

function plantingBatchCreateRules() {
  return [
    nullableStringField('batchNo', '批次编号', 50),
    requiredStringField('name', '批次名称', 100),
    requiredIntegerField('cropId', '作物', { min: 1 }),
    requiredIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    requiredDateField('plantingDate', '种植日期'),
    requiredDecimalField(
      'area',
      '种植面积',
      { gt: 0, max: FARM_AREA_MAX },
      '种植面积必须大于 0，且不超过 9999999999.99',
    ),
    optionalDateField('expectedHarvestDate', '预计采收日期'),
    optionalEnumField('status', BATCH_STATUSES, '批次状态'),
    nullableStringField('managerName', '负责人', 50),
    nullableStringField('remark', '备注', 500),
  ]
}

function plantingBatchUpdateRules() {
  return [
    nullableStringField('batchNo', '批次编号', 50),
    optionalNonEmptyStringField('name', '批次名称', 100),
    optionalIntegerField('cropId', '作物', { min: 1 }),
    optionalIntegerField('farmId', '农场', { min: 1 }),
    optionalIntegerField('areaId', '区域', { min: 1 }),
    optionalDateField('plantingDate', '种植日期'),
    optionalDecimalField(
      'area',
      '种植面积',
      { gt: 0, max: FARM_AREA_MAX },
      '种植面积必须大于 0，且不超过 9999999999.99',
    ),
    optionalDateField('expectedHarvestDate', '预计采收日期'),
    optionalEnumField('status', BATCH_STATUSES, '批次状态'),
    nullableStringField('managerName', '负责人', 50),
    nullableStringField('remark', '备注', 500),
  ]
}

function plantingPlanListQueryRules() {
  return [
    ...paginationQueryRules(),
    ...keywordQueryRules(),
    optionalQueryIdRule('cropId', '作物ID'),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryEnumRule('status', PLAN_STATUSES, '计划状态'),
  ]
}

function plantingBatchListQueryRules() {
  return [
    ...paginationQueryRules(),
    ...keywordQueryRules(),
    optionalQueryIdRule('cropId', '作物ID'),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryEnumRule('status', BATCH_STATUSES, '批次状态'),
    optionalQueryDateRule('startDate', '种植开始日期'),
    optionalQueryDateRule('endDate', '种植结束日期'),
  ]
}

function requiredDateTimeField(field, label) {
  return body(field)
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .custom(isDateTimeString)
    .withMessage(`${label}格式不正确`)
}

function optionalDateTimeField(field, label) {
  return body(field)
    .optional({ values: 'falsy' })
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .custom(isDateTimeString)
    .withMessage(`${label}格式不正确`)
}

function optionalQueryDateTimeRule(field, label) {
  return query(field)
    .optional()
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .custom(isDateTimeString)
    .withMessage(`${label}格式不正确`)
}

function farmingRecordCreateRules() {
  return [
    requiredIntegerField('batchId', '种植批次', { min: 1 }),
    body('type')
      .isIn(FARMING_TYPES)
      .withMessage('农事类型值不正确'),
    requiredDateTimeField('operationTime', '作业时间'),
    requiredStringField('operatorName', '作业人', 50),
    requiredStringField('content', '作业内容', 500),
    nullableStringField('material', '使用物料', 100),
    nullableStringField('dosage', '用量', 100),
    nullableStringField('remark', '备注', 500),
  ]
}

function farmingRecordUpdateRules() {
  return [
    optionalIntegerField('batchId', '种植批次', { min: 1 }),
    body('type')
      .optional()
      .isIn(FARMING_TYPES)
      .withMessage('农事类型值不正确'),
    optionalDateTimeField('operationTime', '作业时间'),
    optionalNonEmptyStringField('operatorName', '作业人', 50),
    optionalNonEmptyStringField('content', '作业内容', 500),
    nullableStringField('material', '使用物料', 100),
    nullableStringField('dosage', '用量', 100),
    nullableStringField('remark', '备注', 500),
  ]
}

function harvestRecordCreateRules() {
  return [
    requiredIntegerField('batchId', '种植批次', { min: 1 }),
    requiredDateField('harvestDate', '采收日期'),
    optionalDecimalField(
      'harvestArea',
      '采收面积',
      { min: 0, max: FARM_AREA_MAX },
      '采收面积不能小于 0，且不超过 9999999999.99',
    ),
    optionalDecimalField(
      'yield',
      '产量',
      { min: 0, max: FARM_AREA_MAX },
      '产量不能小于 0，且不超过 9999999999.99',
    ),
    requiredStringField('operatorName', '采收人', 50),
    nullableStringField('remark', '备注', 500),
  ]
}

function harvestRecordUpdateRules() {
  return [
    optionalIntegerField('batchId', '种植批次', { min: 1 }),
    optionalDateField('harvestDate', '采收日期'),
    optionalDecimalField(
      'harvestArea',
      '采收面积',
      { min: 0, max: FARM_AREA_MAX },
      '采收面积不能小于 0，且不超过 9999999999.99',
    ),
    optionalDecimalField(
      'yield',
      '产量',
      { min: 0, max: FARM_AREA_MAX },
      '产量不能小于 0，且不超过 9999999999.99',
    ),
    optionalNonEmptyStringField('operatorName', '采收人', 50),
    nullableStringField('remark', '备注', 500),
  ]
}

function farmingRecordListQueryRules() {
  return [
    ...paginationQueryRules(),
    optionalQueryIdRule('batchId', '批次ID'),
    optionalQueryEnumRule('type', FARMING_TYPES, '农事类型'),
    optionalQueryDateTimeRule('startTime', '作业开始时间'),
    optionalQueryDateTimeRule('endTime', '作业结束时间'),
  ]
}

function harvestRecordListQueryRules() {
  return [
    ...paginationQueryRules(),
    optionalQueryIdRule('batchId', '批次ID'),
    optionalQueryDateRule('startDate', '采收开始日期'),
    optionalQueryDateRule('endDate', '采收结束日期'),
  ]
}

module.exports = {
  requiredStringField,
  optionalNonEmptyStringField,
  nullableStringField,
  requiredDecimalField,
  optionalDecimalField,
  requiredIntegerField,
  optionalIntegerField,
  requiredDateField,
  optionalDateField,
  optionalEnumField,
  requiredDateTimeField,
  optionalDateTimeField,
  optionalQueryIdRule,
  optionalQueryEnumRule,
  optionalQueryDateRule,
  optionalQueryDateTimeRule,
  paginationQueryRules,
  keywordQueryRules,
  farmCreateRules,
  farmUpdateRules,
  farmAreaCreateRules,
  farmAreaUpdateRules,
  cropCategoryCreateRules,
  cropCategoryUpdateRules,
  cropCreateRules,
  cropUpdateRules,
  farmListQueryRules,
  farmAreaListQueryRules,
  cropListQueryRules,
  plantingPlanCreateRules,
  plantingPlanUpdateRules,
  plantingBatchCreateRules,
  plantingBatchUpdateRules,
  plantingPlanListQueryRules,
  plantingBatchListQueryRules,
  farmingRecordCreateRules,
  farmingRecordUpdateRules,
  harvestRecordCreateRules,
  harvestRecordUpdateRules,
  farmingRecordListQueryRules,
  harvestRecordListQueryRules,
}

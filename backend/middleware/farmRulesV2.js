const { body, param, query } = require('express-validator')
const {
  FARM_STATUSES,
  FARM_APPROVAL_STATUSES,
  REGION_STATUSES,
  CONFIG_VERSION_STATUSES,
  PLANTING_METHODS,
  CARRIER_FACILITIES,
  CONDITION_KEYS,
  APPROVAL_REQUEST_TYPES,
  APPROVAL_TARGET_TYPES,
  APPROVAL_STATUSES,
  MAX_AREA,
} = require('../utils/farmConstants')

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

function optionalNullableStringField(field, label, maxLength) {
  return body(field)
    .optional({ values: 'null' })
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .trim()
    .isLength({ max: maxLength })
    .withMessage(`${label}不能超过 ${maxLength} 个字符`)
}

function optionalIntField(field, label, options = { min: 1 }) {
  return body(field)
    .optional({ values: 'null' })
    .isInt(options)
    .withMessage(`${label}格式不正确`)
    .bail()
    .toInt()
}

function requiredIntField(field, label, options = { min: 1 }) {
  return body(field)
    .isInt(options)
    .withMessage(`${label}格式不正确`)
    .bail()
    .toInt()
}

function optionalEnumField(field, values, label) {
  return body(field)
    .optional({ values: 'null' })
    .isIn(values)
    .withMessage(`${label}值不正确`)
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

function optionalQueryStringRule(field, label, maxLength = 100) {
  return query(field)
    .optional()
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .trim()
    .isLength({ max: maxLength })
    .withMessage(`${label}不能超过 ${maxLength} 个字符`)
}

function optionalQueryPeriodRule(field, label) {
  return query(field)
    .optional()
    .isString()
    .withMessage(`${label}格式不正确`)
    .bail()
    .trim()
    .isLength({ max: 40 })
    .withMessage(`${label}格式不正确`)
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

// ---------------------------------------------------------------------------
// 农场
// ---------------------------------------------------------------------------

function farmListQueryRulesV2() {
  return [
    ...paginationQueryRules(),
    optionalQueryStringRule('name', '农场名称'),
    optionalQueryStringRule('keyword', '搜索关键字'),
    optionalQueryEnumRule('approvalStatus', FARM_APPROVAL_STATUSES, '审批状态'),
    optionalQueryEnumRule('status', FARM_STATUSES, '农场状态'),
    optionalQueryIdRule('climateLocationId', '气候场景ID'),
    optionalQueryIdRule('ownerUserId', '负责人ID'),
  ]
}

const FARM_AREA_MESSAGE = `农场总面积必须大于 0，且不超过 ${MAX_AREA}，最多保留两位小数`

function farmCreateRulesV2() {
  return [
    requiredStringField('name', '农场名称', 100),
    requiredIntField('climateLocationId', '气候场景ID', { min: 1 }),
    body('totalArea')
      .isFloat({ gt: 0, max: MAX_AREA })
      .withMessage(FARM_AREA_MESSAGE)
      .bail()
      .toFloat(),
    optionalNullableStringField('contact', '联系方式', 50),
    optionalNullableStringField('description', '农场简介', 2000),
    optionalIntField('ownerUserId', '负责人ID', { min: 1 }),
  ]
}

function farmUpdateRulesV2() {
  return [
    optionalNonEmptyStringField('name', '农场名称', 100),
    optionalIntField('climateLocationId', '气候场景ID', { min: 1 }),
    body('totalArea')
      .optional()
      .isFloat({ gt: 0, max: MAX_AREA })
      .withMessage(FARM_AREA_MESSAGE)
      .bail()
      .toFloat(),
    optionalNullableStringField('contact', '联系方式', 50),
    optionalNullableStringField('description', '农场简介', 2000),
    optionalIntField('ownerUserId', '负责人ID', { min: 1 }),
    optionalEnumField('status', FARM_STATUSES, '农场状态'),
  ]
}

function farmStatusRulesV2() {
  return [
    body('status')
      .isIn(FARM_STATUSES)
      .withMessage('状态值不正确'),
  ]
}

// ---------------------------------------------------------------------------
// 区域
// ---------------------------------------------------------------------------

const REGION_AREA_MESSAGE = `区域面积必须大于 0，且不超过 ${MAX_AREA}，最多保留两位小数`

function regionListQueryRulesV2() {
  return [
    query('page').optional().isInt({ min: 1 }).withMessage('页码格式不正确').toInt(),
    query('pageSize')
      .optional()
      .isInt({ min: 1, max: 500 })
      .withMessage('每页数量为 1-500')
      .toInt(),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('cropId', '作物ID'),
    optionalQueryEnumRule('status', REGION_STATUSES, '区域状态'),
    optionalQueryEnumRule('plantingMethod', PLANTING_METHODS, '种植方式'),
  ]
}

function regionCreateRulesV2() {
  return [
    requiredIntField('cropId', '作物ID', { min: 1 }),
    body('area')
      .isFloat({ gt: 0, max: MAX_AREA })
      .withMessage(REGION_AREA_MESSAGE)
      .bail()
      .toFloat(),
    body('plantingMethod')
      .isIn(PLANTING_METHODS)
      .withMessage('种植方式不正确'),
    body('carrierFacility')
      .optional({ values: 'falsy' })
      .isIn(CARRIER_FACILITIES)
      .withMessage('承载设施不正确'),
    optionalNullableStringField('plantingNotes', '种植注意事项', 2000),
    optionalIntField('sortNo', '排序号', { min: 0, max: 4294967295 }),
  ]
}

function regionUpdateRulesV2() {
  return [
    optionalIntField('cropId', '作物ID', { min: 1 }),
    body('area')
      .optional()
      .isFloat({ gt: 0, max: MAX_AREA })
      .withMessage(REGION_AREA_MESSAGE)
      .bail()
      .toFloat(),
    optionalEnumField('plantingMethod', PLANTING_METHODS, '种植方式'),
    body('carrierFacility')
      .optional({ values: 'falsy' })
      .isIn(CARRIER_FACILITIES)
      .withMessage('承载设施不正确'),
    optionalNullableStringField('plantingNotes', '种植注意事项', 2000),
    optionalEnumField('status', REGION_STATUSES, '区域状态'),
    optionalIntField('sortNo', '排序号', { min: 0, max: 4294967295 }),
  ]
}

// ---------------------------------------------------------------------------
// 配置版本、阈值与侦测器
// ---------------------------------------------------------------------------

function configVersionListQueryRulesV2() {
  return [
    ...paginationQueryRules(),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryEnumRule('status', CONFIG_VERSION_STATUSES, '配置版本状态'),
  ]
}

function configVersionCreateRulesV2() {
  return [
    requiredIntField('farmId', '农场ID', { min: 1 }),
    optionalNullableStringField('referenceVersion', '参考版本', 100),
    optionalNullableStringField('comment', '审核意见', 500),
  ]
}

function configVersionSubmitRulesV2() {
  return [optionalNullableStringField('comment', '审核意见', 500)]
}

function detectorCreateRulesV2() {
  return [
    optionalIntField('configRegionId', '配置区域快照ID', { min: 1 }),
    optionalIntField('regionId', '配置区域快照ID', { min: 1 }),
    optionalIntField('farmConfigRegionId', '配置区域快照ID', { min: 1 }),
    optionalEnumField('scope', ['region', 'external'], '侦测器范围'),
    optionalEnumField('detectorScope', ['region', 'external'], '侦测器范围'),
    body().custom((_value, { req }) => {
      const regionId =
        req.body.configRegionId ?? req.body.regionId ?? req.body.farmConfigRegionId
      const scope = req.body.scope ?? req.body.detectorScope
      if (scope === 'external') return true
      if (!regionId) throw new Error('区域侦测器必须指定配置区域快照ID')
      return true
    }),
    optionalNullableStringField('detectorCode', '侦测器编码', 50),
    optionalNullableStringField('name', '侦测器名称', 100),
    optionalEnumField('status', ['active', 'disabled'], '侦测器状态'),
    optionalNullableStringField('remark', '侦测器备注', 255),
  ]
}

function detectorUpdateRulesV2() {
  return [
    optionalNonEmptyStringField('detectorCode', '侦测器编码', 50),
    optionalNonEmptyStringField('name', '侦测器名称', 100),
    optionalEnumField('status', ['active', 'disabled'], '侦测器状态'),
    optionalNullableStringField('remark', '侦测器备注', 255),
    body().custom((_value, { req }) => {
      const fields = ['detectorCode', 'name', 'status', 'remark']
      if (!fields.some((field) => req.body[field] !== undefined)) {
        throw new Error('请提供需要修改的字段')
      }
      return true
    }),
  ]
}

function payloadRequiredRule() {
  return body().custom((value) => {
    if (value === undefined || value === null) {
      throw new Error('请提供请求内容')
    }
    return true
  })
}

function configVersionMetricsResetRulesV2() {
  return [
    body('configRegionId')
      .optional({ values: 'null' })
      .isInt({ min: 1 })
      .withMessage('配置区域快照ID格式不正确')
      .bail()
      .toInt(),
    body('regionId')
      .optional({ values: 'null' })
      .isInt({ min: 1 })
      .withMessage('配置区域快照ID格式不正确')
      .bail()
      .toInt(),
    body('configRegionIds')
      .optional()
      .isArray()
      .withMessage('配置区域快照ID列表格式不正确'),
    body('regionIds')
      .optional()
      .isArray()
      .withMessage('配置区域快照ID列表格式不正确'),
  ]
}

function detectorIdParamRule() {
  return param('detectorId')
    .isInt({ min: 1 })
    .withMessage('侦测器ID格式不正确')
    .toInt()
}

// ---------------------------------------------------------------------------
// 审批中心
// ---------------------------------------------------------------------------

function approvalListQueryRulesV2() {
  return [
    ...paginationQueryRules(),
    optionalQueryEnumRule('requestType', APPROVAL_REQUEST_TYPES, '审批类型'),
    optionalQueryEnumRule('status', APPROVAL_STATUSES, '审批状态'),
    optionalQueryEnumRule('targetType', APPROVAL_TARGET_TYPES, '审批目标类型'),
    optionalQueryIdRule('farmId', '农场ID'),
    optionalQueryIdRule('submittedBy', '申请人ID'),
    optionalQueryStringRule('farmName', '农场名称'),
    optionalQueryStringRule('keyword', '搜索关键字'),
    optionalQueryPeriodRule('startDate', '开始日期'),
    optionalQueryPeriodRule('endDate', '结束日期'),
    optionalQueryPeriodRule('startTime', '开始时间'),
    optionalQueryPeriodRule('endTime', '结束时间'),
  ]
}

function approvalReviewRulesV2() {
  return [
    body('action').optional({ values: 'null' }).isString().withMessage('审核动作格式不正确').bail().trim().isLength({ max: 30 }).withMessage('审核动作格式不正确'),
    body('decision').optional({ values: 'null' }).isString().withMessage('审核动作格式不正确').bail().trim().isLength({ max: 30 }).withMessage('审核动作格式不正确'),
    body('status').optional({ values: 'null' }).isString().withMessage('审核动作格式不正确').bail().trim().isLength({ max: 30 }).withMessage('审核动作格式不正确'),
    optionalNullableStringField('comment', '审核意见', 1000),
    optionalNullableStringField('reason', '驳回原因', 1000),
    optionalNullableStringField('reviewComment', '审核意见', 1000),
    optionalIntField('ownerUserId', '负责人ID', { min: 1 }),
  ]
}

module.exports = {
  paginationQueryRules,
  optionalQueryIdRule,
  farmListQueryRulesV2,
  farmCreateRulesV2,
  farmUpdateRulesV2,
  farmStatusRulesV2,
  regionListQueryRulesV2,
  regionCreateRulesV2,
  regionUpdateRulesV2,
  configVersionListQueryRulesV2,
  configVersionCreateRulesV2,
  configVersionSubmitRulesV2,
  detectorCreateRulesV2,
  detectorUpdateRulesV2,
  detectorIdParamRule,
  payloadRequiredRule,
  configVersionMetricsResetRulesV2,
  approvalListQueryRulesV2,
  approvalReviewRulesV2,
}

// 2.0 农场 / 区域 / 配置版本 / 审批模块共享的枚举与纯函数。
// 单独放置以避免 routes 的参数规则与 service 互相 require 形成循环。

const FARM_STATUSES = ['active', 'disabled']
const FARM_APPROVAL_STATUSES = ['draft', 'pending', 'approved', 'rejected']
const REGION_STATUSES = ['active', 'disabled']
const CONFIG_VERSION_STATUSES = ['draft', 'pending', 'approved', 'rejected']
const APPROVAL_REQUEST_TYPES = [
  'farm_application',
  'farm_config',
  'simulation_approval',
  'report_review',
]
const APPROVAL_TARGET_TYPES = ['farm', 'farm_config_version', 'simulation_report']
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'voided']
const ACTIVE_BATCH_STATUSES = ['planned', 'growing', 'harvestable']
const ACTIVE_SIMULATION_RUN_STATUSES = ['running', 'paused']
const DETECTOR_SCOPES = ['region', 'external']
const MAX_AREA = 9999999999.99

const PLANTING_METHODS = [
  'open_field',
  'protected_cultivation',
  'climate_controlled',
  'hydroponics',
  'aeroponics',
  'substrate',
]

const PLANTING_METHOD_LABELS = Object.freeze({
  open_field: '露天种植',
  protected_cultivation: '设施栽培',
  climate_controlled: '人工气候干预种植',
  hydroponics: '水培',
  aeroponics: '气雾栽培',
  substrate: '基质栽培',
})

// 人工气候干预与无土栽培都使用受控环境语义（2.0 默认无土按人工气候规则处理）。
const CONTROLLED_METHODS = [
  'climate_controlled',
  'hydroponics',
  'aeroponics',
  'substrate',
]
const SOILLESS_METHODS = ['hydroponics', 'aeroponics', 'substrate']
const CARRIER_FACILITIES = ['protected_cultivation', 'climate_controlled']

// 每区域固定 12 行阈值。numeric=true 的 9 项可设置上下限与预警开关。
const CONDITION_DEFINITIONS = [
  { key: 'temperature', label: '温度', unit: '℃', numeric: true, order: 1 },
  { key: 'humidity', label: '湿度', unit: '%', numeric: true, order: 2 },
  { key: 'light', label: '光照', unit: 'lx', numeric: true, order: 3 },
  { key: 'water', label: '水分', unit: null, numeric: false, order: 4 },
  { key: 'soil', label: '土壤', unit: null, numeric: false, order: 5 },
  { key: 'nutrient', label: '养分', unit: null, numeric: false, order: 6 },
  { key: 'oxygen', label: '氧气', unit: '%', numeric: true, order: 7 },
  { key: 'co2', label: '二氧化碳', unit: 'ppm', numeric: true, order: 8 },
  { key: 'pressure', label: '气压', unit: 'kPa', numeric: true, order: 9 },
  { key: 'ph', label: 'pH', unit: 'pH', numeric: true, order: 10 },
  { key: 'wind_speed', label: '风速', unit: 'm/s', numeric: true, order: 11 },
  { key: 'rainfall', label: '降雨量', unit: 'mm', numeric: true, order: 12 },
]

const CONDITION_KEYS = CONDITION_DEFINITIONS.map((item) => item.key)
const CONDITION_MAP = Object.freeze(
  Object.fromEntries(CONDITION_DEFINITIONS.map((item) => [item.key, item])),
)
const TEXT_CONDITION_KEYS = CONDITION_DEFINITIONS
  .filter((item) => !item.numeric)
  .map((item) => item.key)
const NUMERIC_CONDITION_KEYS = CONDITION_DEFINITIONS
  .filter((item) => item.numeric)
  .map((item) => item.key)

// 外部环境（露天 / 设施）可生成与评估的数值指标。
// 文档A城市气候不含湿度与光照，故这两项只在受控环境评估。
const EXTERNAL_METRIC_KEYS = [
  'temperature',
  'rainfall',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
]
// 受控环境（人工气候干预 / 无土）可生成与评估的数值指标；不生成降雨量。
const CONTROLLED_METRIC_KEYS = [
  'temperature',
  'humidity',
  'light',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
]

function isControlledMethod(method) {
  return CONTROLLED_METHODS.includes(method)
}

function isSoillessMethod(method) {
  return SOILLESS_METHODS.includes(method)
}

function isNumericCondition(conditionKey) {
  return Boolean(CONDITION_MAP[conditionKey]?.numeric)
}

// 指标对当前种植方式是否有数值数据来源（只有有数据来源的指标才允许开启预警）。
function isMetricAvailable(conditionKey, plantingMethod) {
  if (!CONDITION_MAP[conditionKey]?.numeric) return false
  if (isControlledMethod(plantingMethod)) {
    return CONTROLLED_METRIC_KEYS.includes(conditionKey)
  }
  return EXTERNAL_METRIC_KEYS.includes(conditionKey)
}

function metricHasDataSource(conditionKey, plantingMethod) {
  return isMetricAvailable(conditionKey, plantingMethod)
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function roundArea(value) {
  return Math.round(Number(value || 0) * 100) / 100
}

// 校验面积：>0、不超过 DECIMAL(12,2) 上限、最多两位小数，返回四舍五入到两位的数值。
function normalizeAreaValue(value, label = '面积') {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0 || number > MAX_AREA) {
    const ErrorClass = require('./AppError')
    throw new ErrorClass(
      40001,
      `${label}必须大于 0，且不超过 ${MAX_AREA}`,
      400,
    )
  }
  if (Math.abs(number * 100 - Math.round(number * 100)) > 1e-6) {
    const ErrorClass = require('./AppError')
    throw new ErrorClass(40001, `${label}最多保留两位小数`, 400)
  }
  return Math.round(number * 100) / 100
}

module.exports = {
  FARM_STATUSES,
  FARM_APPROVAL_STATUSES,
  REGION_STATUSES,
  CONFIG_VERSION_STATUSES,
  APPROVAL_REQUEST_TYPES,
  APPROVAL_TARGET_TYPES,
  APPROVAL_STATUSES,
  ACTIVE_BATCH_STATUSES,
  MAX_AREA,
  PLANTING_METHODS,
  PLANTING_METHOD_LABELS,
  CONTROLLED_METHODS,
  SOILLESS_METHODS,
  CARRIER_FACILITIES,
  CONDITION_DEFINITIONS,
  CONDITION_KEYS,
  CONDITION_MAP,
  TEXT_CONDITION_KEYS,
  NUMERIC_CONDITION_KEYS,
  EXTERNAL_METRIC_KEYS,
  CONTROLLED_METRIC_KEYS,
  isControlledMethod,
  isSoillessMethod,
  isNumericCondition,
  isMetricAvailable,
  metricHasDataSource,
  toNumberOrNull,
  roundArea,
  normalizeAreaValue,
}

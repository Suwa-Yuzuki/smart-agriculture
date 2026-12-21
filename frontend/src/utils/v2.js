// 2.0 业务枚举与标签工具，页面统一引用，避免散落魔法字符串。
export const GENERIC_VARIETY_TERMS = [
  '地方品种',
  '早熟类型',
  '中熟类型',
  '晚熟类型',
  '早熟品种',
  '中熟品种',
  '晚熟品种',
  '鲜食品种',
  '加工品种',
  '糖用类型',
]

export const CONDITION_KEYS = [
  { key: 'temperature', label: '温度', unit: '℃', numeric: true },
  { key: 'humidity', label: '湿度', unit: '%', numeric: true },
  { key: 'light', label: '光照', unit: 'lx', numeric: true },
  { key: 'water', label: '水分', unit: '', numeric: false },
  { key: 'soil', label: '土壤', unit: '', numeric: false },
  { key: 'nutrient', label: '养分', unit: '', numeric: false },
  { key: 'oxygen', label: '氧气', unit: '%', numeric: true },
  { key: 'co2', label: '二氧化碳', unit: 'ppm', numeric: true },
  { key: 'pressure', label: '气压', unit: 'kPa', numeric: true },
  { key: 'ph', label: 'pH', unit: '', numeric: true },
  { key: 'wind_speed', label: '风速', unit: 'm/s', numeric: true },
  { key: 'rainfall', label: '降雨量', unit: 'mm', numeric: true },
]

export const PLANTING_METHOD_OPTIONS = [
  { value: 'open_field', label: '露天种植', group: '露天种植类', needsCarrier: false },
  { value: 'protected_cultivation', label: '设施栽培', group: '设施栽培类', needsCarrier: false },
  { value: 'climate_controlled', label: '人工气候干预种植', group: '人工气候控制类', needsCarrier: true },
  { value: 'hydroponics', label: '水培', group: '无土栽培类', needsCarrier: true },
  { value: 'aeroponics', label: '气雾栽培', group: '无土栽培类', needsCarrier: true },
  { value: 'substrate', label: '基质栽培', group: '无土栽培类', needsCarrier: true },
]

export const CARRIER_FACILITY_OPTIONS = [
  { value: 'protected_cultivation', label: '设施大棚' },
  { value: 'climate_controlled', label: '人工气候室' },
  { value: 'hydroponics', label: '水培设施' },
  { value: 'aeroponics', label: '气雾栽培设施' },
  { value: 'substrate', label: '基质栽培设施' },
]

export const APPROVAL_STATUS_OPTIONS = [
  { value: 'draft', label: '草稿', tagType: 'info' },
  { value: 'pending', label: '待审批', tagType: 'warning' },
  { value: 'approved', label: '已通过', tagType: 'success' },
  { value: 'rejected', label: '已驳回', tagType: 'danger' },
]

export const FARM_STATUS_OPTIONS = [
  { value: 'active', label: '启用', tagType: 'success' },
  { value: 'disabled', label: '停用', tagType: 'info' },
]

export const CONFIG_VERSION_STATUS_OPTIONS = [
  { value: 'draft', label: '草稿', tagType: 'info' },
  { value: 'pending', label: '待审批', tagType: 'warning' },
  { value: 'approved', label: '已生效', tagType: 'success' },
  { value: 'rejected', label: '已驳回', tagType: 'danger' },
]

export const GROWTH_STATUS_OPTIONS = [
  { value: 'planned', label: '计划中', tagType: 'info' },
  { value: 'growing', label: '生长中', tagType: 'warning' },
  { value: 'harvestable', label: '可采收', tagType: 'success' },
  { value: 'harvested', label: '已采收', tagType: 'success' },
]

// 批次仍处于活动/可继续处理阶段；可采收批次允许继续生成日程、调整产量等操作。
export const ACTIVE_BATCH_GROWTH_STATUSES = ['planned', 'growing', 'harvestable']

export function isActiveBatchGrowthStatus(status) {
  return ACTIVE_BATCH_GROWTH_STATUSES.includes(status)
}

export const RISK_STATUS_OPTIONS = [
  { value: 'normal', label: '正常', tagType: 'success' },
  { value: 'warning', label: '预警', tagType: 'warning' },
  { value: 'affected', label: '受影响', tagType: 'danger' },
]

export const FARMING_OPERATION_OPTIONS = [
  { value: 'sowing', label: '播种/定植', tagType: 'success' },
  { value: 'fertilizing', label: '施肥', tagType: 'warning' },
  { value: 'irrigation', label: '灌溉', tagType: 'info' },
  { value: 'weeding', label: '除草', tagType: 'info' },
]

export const FARMING_STATUS_OPTIONS = [
  { value: 'planned', label: '计划中', tagType: 'info' },
  { value: 'done', label: '已完成', tagType: 'success' },
]

export const FARMING_SOURCE_OPTIONS = [
  { value: 'manual', label: '手工填报', tagType: 'info' },
  { value: 'template', label: 'B模板', tagType: 'info' },
  { value: 'simulation', label: '模拟自动填报', tagType: 'success' },
]

export const HARVEST_SOURCE_OPTIONS = [
  { value: 'manual', label: '人工登记', tagType: 'info' },
  { value: 'simulation', label: '模拟自动', tagType: 'success' },
]

export const WARNING_TYPE_OPTIONS = [
  { value: 'natural_hazard', label: '自然灾害', tagType: 'danger' },
  { value: 'environment_threshold', label: '环境阈值', tagType: 'warning' },
]

export const HAZARD_OPTIONS = [
  { value: 'typhoon', label: '台风' },
  { value: 'drought', label: '干旱' },
  { value: 'heavy_rain', label: '强降雨' },
  { value: 'heavy_snow', label: '强降雪' },
  { value: 'sandstorm', label: '沙尘暴' },
  { value: 'haze', label: '雾霾' },
]

export const WARNING_STATUS_OPTIONS = [
  { value: 'pending', label: '待处理', tagType: 'danger' },
  { value: 'handled', label: '已处理', tagType: 'success' },
  { value: 'unhandled', label: '未处理', tagType: 'info' },
]

export const WARNING_SEVERITY_OPTIONS = [
  { value: 'low', label: '低', tagType: 'info' },
  { value: 'medium', label: '中', tagType: 'warning' },
  { value: 'high', label: '高', tagType: 'danger' },
]

export const HANDLING_MODE_OPTIONS = [
  { value: 'auto', label: '自动处理', tagType: 'info' },
  { value: 'manual', label: '手动处理', tagType: 'warning' },
]

export const REPORT_STATUS_OPTIONS = [
  { value: 'draft', label: '草稿', tagType: 'info' },
  { value: 'pending_review', label: '待审核', tagType: 'warning' },
  { value: 'approved', label: '已通过', tagType: 'success' },
  { value: 'rejected', label: '已驳回', tagType: 'danger' },
  { value: 'voided', label: '已作废', tagType: 'info' },
]

export const APPROVAL_TYPE_OPTIONS = [
  { value: 'farm_application', label: '农场申请', tagType: 'success' },
  { value: 'simulation_approval', label: '模拟审批', tagType: 'warning' },
  { value: 'report_review', label: '报告审核', tagType: 'info' },
]

export const APPROVAL_REVIEW_STATUS_OPTIONS = [
  { value: 'pending', label: '待审批', tagType: 'warning' },
  { value: 'approved', label: '已通过', tagType: 'success' },
  { value: 'rejected', label: '已驳回', tagType: 'danger' },
  { value: 'voided', label: '已作废', tagType: 'info' },
]

export const SIMULATION_MODE_OPTIONS = [
  { value: 'auto', label: '自动推进' },
  { value: 'manual', label: '手动推进' },
]

export const SIMULATION_RUN_STATUS_OPTIONS = [
  { value: 'running', label: '运行中', tagType: 'warning' },
  { value: 'paused', label: '已暂停', tagType: 'info' },
  { value: 'completed', label: '已完成', tagType: 'success' },
  { value: 'voided', label: '已作废', tagType: 'info' },
]

export const SEASON_OPTIONS = [
  { value: 'spring', label: '春季' },
  { value: 'summer', label: '夏季' },
  { value: 'autumn', label: '秋季' },
  { value: 'winter', label: '冬季' },
]

export const CLIMATE_SEASON_FIELDS = [
  { key: 'avgTemperature', label: '气温', unit: '℃' },
  { key: 'precipitation', label: '降水', unit: 'mm' },
  { key: 'avgWindSpeed', label: '风速', unit: 'm/s' },
  { key: 'pressureAvg', label: '气压', unit: 'kPa' },
  { key: 'oxygenPct', label: '氧气', unit: '%' },
  { key: 'co2Ppm', label: '二氧化碳', unit: 'ppm' },
  { key: 'ph', label: 'pH', unit: '' },
]

export const CLIMATE_HAZARD_FIELDS = [
  { key: 'typhoonPct', label: '台风' },
  { key: 'droughtPct', label: '干旱' },
  { key: 'heavyRainPct', label: '强降雨' },
  { key: 'heavySnowPct', label: '强降雪' },
  { key: 'sandstormPct', label: '沙尘暴' },
  { key: 'hazePct', label: '雾霾' },
]

export const NOTIFICATION_TYPE_OPTIONS = [
  { value: 'approval_pending', label: '审批待办', tagType: 'warning' },
  { value: 'approval_result', label: '审批结果', tagType: 'success' },
  { value: 'report_pending', label: '报告待提交', tagType: 'warning' },
  { value: 'report_reviewed', label: '报告审核', tagType: 'success' },
  { value: 'report_submit_reminder', label: '报告补充提醒', tagType: 'warning' },
  { value: 'warning_reminder', label: '预警催办', tagType: 'danger' },
]

// 模拟引擎只写入 9 个数值型指标（水分/土壤/养分仅作文字说明）。
export const ENV_METRIC_OPTIONS = CONDITION_KEYS.filter((item) => item.numeric).map((item) => ({
  value: item.key,
  label: item.label,
  unit: item.unit,
}))

export function findOption(options, value) {
  return options.find((option) => option.value === value || option.key === value)
}

export function labelOf(options, value, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return findOption(options, value)?.label || String(value)
}

export function tagOf(options, value, fallback = 'info') {
  return findOption(options, value)?.tagType || fallback
}

export const approvalStatusLabel = (v) => labelOf(APPROVAL_STATUS_OPTIONS, v)
export const approvalStatusTag = (v) => tagOf(APPROVAL_STATUS_OPTIONS, v)
export const farmStatusLabel = (v) => labelOf(FARM_STATUS_OPTIONS, v)
export const farmStatusTag = (v) => tagOf(FARM_STATUS_OPTIONS, v)
export const configStatusLabel = (v) => labelOf(CONFIG_VERSION_STATUS_OPTIONS, v)
export const configStatusTag = (v) => tagOf(CONFIG_VERSION_STATUS_OPTIONS, v)
export const growthStatusLabel = (v) => labelOf(GROWTH_STATUS_OPTIONS, v)
export const growthStatusTag = (v) => tagOf(GROWTH_STATUS_OPTIONS, v)
export const riskStatusLabel = (v) => labelOf(RISK_STATUS_OPTIONS, v)
export const riskStatusTag = (v) => tagOf(RISK_STATUS_OPTIONS, v)
export const farmingOperationLabel = (v) => labelOf(FARMING_OPERATION_OPTIONS, v)
export const farmingOperationTag = (v) => tagOf(FARMING_OPERATION_OPTIONS, v)
export const farmingStatusLabel = (v) => labelOf(FARMING_STATUS_OPTIONS, v)
export const farmingStatusTag = (v) => tagOf(FARMING_STATUS_OPTIONS, v)
export function farmingSourceValue(row) {
  if (typeof row === 'string') return row
  if (!row) return 'manual'
  return row.sourceType || (row.sourceTemplateId ? 'template' : 'manual')
}
export function farmingSourceLabel(row) {
  return labelOf(FARMING_SOURCE_OPTIONS, farmingSourceValue(row), '手工填报')
}
export function farmingSourceTag(row) {
  return tagOf(FARMING_SOURCE_OPTIONS, farmingSourceValue(row), 'info')
}
export const harvestSourceLabel = (v) => labelOf(HARVEST_SOURCE_OPTIONS, v)
export const harvestSourceTag = (v) => tagOf(HARVEST_SOURCE_OPTIONS, v)
export const warningTypeLabel = (v) => labelOf(WARNING_TYPE_OPTIONS, v)
export const warningTypeTag = (v) => tagOf(WARNING_TYPE_OPTIONS, v)
export const warningStatusLabel = (v) => labelOf(WARNING_STATUS_OPTIONS, v)
export const warningStatusTag = (v) => tagOf(WARNING_STATUS_OPTIONS, v)
export const warningSeverityLabel = (v) => labelOf(WARNING_SEVERITY_OPTIONS, v)
export const warningSeverityTag = (v) => tagOf(WARNING_SEVERITY_OPTIONS, v)
export const handlingModeLabel = (v) => labelOf(HANDLING_MODE_OPTIONS, v)
export const reportStatusLabel = (v) => labelOf(REPORT_STATUS_OPTIONS, v)
export const reportStatusTag = (v) => tagOf(REPORT_STATUS_OPTIONS, v)
export const approvalTypeLabel = (v) => labelOf(APPROVAL_TYPE_OPTIONS, v)
export const approvalTypeTag = (v) => tagOf(APPROVAL_TYPE_OPTIONS, v)
export const approvalReviewStatusLabel = (v) => labelOf(APPROVAL_REVIEW_STATUS_OPTIONS, v)
export const approvalReviewStatusTag = (v) => tagOf(APPROVAL_REVIEW_STATUS_OPTIONS, v)
export const simulationModeLabel = (v) => labelOf(SIMULATION_MODE_OPTIONS, v)
export const simulationRunStatusLabel = (v) => labelOf(SIMULATION_RUN_STATUS_OPTIONS, v)
export const simulationRunStatusTag = (v) => tagOf(SIMULATION_RUN_STATUS_OPTIONS, v)
export const notificationTypeLabel = (v) => labelOf(NOTIFICATION_TYPE_OPTIONS, v)
export const notificationTypeTag = (v) => tagOf(NOTIFICATION_TYPE_OPTIONS, v)
export const hazardLabel = (v) => labelOf(HAZARD_OPTIONS, v)
export const plantingMethodLabel = (v) => labelOf(PLANTING_METHOD_OPTIONS, v)
export const seasonLabel = (v) => labelOf(SEASON_OPTIONS, v)
export const plantingMethodOption = (v) => findOption(PLANTING_METHOD_OPTIONS, v)

export function conditionLabel(key) {
  return CONDITION_KEYS.find((item) => item.key === key)?.label || key || '-'
}

export function conditionUnit(key) {
  return CONDITION_KEYS.find((item) => item.key === key)?.unit || ''
}

export function isNumericCondition(key) {
  return Boolean(CONDITION_KEYS.find((item) => item.key === key)?.numeric)
}

export function envMetricLabel(key) {
  return conditionLabel(key)
}

export function envMetricUnit(key) {
  return conditionUnit(key)
}

export function isGenericTerm(term, extraTerms = []) {
  const value = String(term || '').trim()
  if (!value) return false
  return new Set([...GENERIC_VARIETY_TERMS, ...extraTerms]).has(value)
}

// 客户端仅作预览，最终显示名由服务端命名算法生成。
export function previewRegionName(crop, terms = []) {
  if (!crop) return ''
  const variety = String(crop.variety || '').trim()
  if (variety && !isGenericTerm(variety, terms)) return `${crop.name}(${variety})`
  return crop.name
}

export function formatRangeValue(min, max, unit = '') {
  const hasMin = min !== null && min !== undefined && min !== ''
  const hasMax = max !== null && max !== undefined && max !== ''
  if (!hasMin && !hasMax) return '-'
  if (hasMin && !hasMax) return `≥ ${min}${unit}`
  if (!hasMin && hasMax) return `≤ ${max}${unit}`
  return `${min} ~ ${max}${unit}`
}

export function reportStatusIsFinal(status) {
  return status === 'approved' || status === 'voided'
}

export function approvalTargetLink(type, targetId, portal = 'admin') {
  if (type === 'farm_application') return `/${portal}/farms/${targetId}`
  if (type === 'simulation_approval') return `/${portal}/farms/${targetId}`
  if (type === 'farm_config') return `/${portal}/simulation-config`
  if (type === 'report_review') return `/${portal}/reports?reportId=${targetId}`
  return ''
}

export const METRIC_OPTIONS = [
  { value: 'temperature', label: '温度', unit: '℃', color: '#e06852' },
  { value: 'humidity', label: '湿度', unit: '%', color: '#3f8fb8' },
  { value: 'light', label: '光照', unit: 'lx', color: '#d79a2b' },
]

export const DEVICE_TYPE_OPTIONS = METRIC_OPTIONS

export const DEVICE_STATUS_OPTIONS = [
  { value: 'active', label: '启用', tagType: 'success' },
  { value: 'disabled', label: '停用', tagType: 'info' },
]

export const WARNING_STATUS_OPTIONS = [
  { value: 'pending', label: '待处理', tagType: 'danger' },
  { value: 'handled', label: '已处理', tagType: 'success' },
]

export const WARNING_DIRECTION_OPTIONS = [
  { value: 'high', label: '超上限', tagType: 'danger' },
  { value: 'low', label: '低于下限', tagType: 'warning' },
]

export const GRANULARITY_OPTIONS = [
  { value: 'hour', label: '按小时' },
  { value: 'day', label: '按天' },
]

function findOption(options, value) {
  return options.find((option) => option.value === value)
}

export function metricLabel(value) {
  return findOption(METRIC_OPTIONS, value)?.label || value || '-'
}

export function metricUnit(value) {
  return findOption(METRIC_OPTIONS, value)?.unit || ''
}

export function metricColor(value) {
  return findOption(METRIC_OPTIONS, value)?.color || '#2f7d4f'
}

export function formatMetricValue(value, metric) {
  if (value === null || value === undefined || value === '') return '-'
  return `${Number(value)} ${metricUnit(metric)}`
}

export function deviceStatusLabel(value) {
  return findOption(DEVICE_STATUS_OPTIONS, value)?.label || value || '-'
}

export function deviceStatusTagType(value) {
  return findOption(DEVICE_STATUS_OPTIONS, value)?.tagType || 'info'
}

export function warningStatusLabel(value) {
  return findOption(WARNING_STATUS_OPTIONS, value)?.label || value || '-'
}

export function warningStatusTagType(value) {
  return findOption(WARNING_STATUS_OPTIONS, value)?.tagType || 'info'
}

export function warningDirectionLabel(value) {
  return findOption(WARNING_DIRECTION_OPTIONS, value)?.label || value || '-'
}

export function warningDirectionTagType(value) {
  return findOption(WARNING_DIRECTION_OPTIONS, value)?.tagType || 'info'
}

export function deviceOptionLabel(device) {
  return `${device.deviceNo} · ${device.name}`
}

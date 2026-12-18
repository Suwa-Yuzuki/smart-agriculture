export const PLAN_STATUS_OPTIONS = [
  { value: 'planned', label: '计划中', tagType: 'info' },
  { value: 'in_progress', label: '进行中', tagType: 'warning' },
  { value: 'completed', label: '已完成', tagType: 'success' },
  { value: 'cancelled', label: '已取消', tagType: 'danger' },
]

export const BATCH_STATUS_OPTIONS = [
  { value: 'planned', label: '计划中', tagType: 'info' },
  { value: 'growing', label: '生长中', tagType: 'warning' },
  { value: 'harvested', label: '已采收', tagType: 'success' },
  { value: 'closed', label: '已关闭', tagType: 'danger' },
]

const FARMING_TYPE_LABELS = {
  sowing: '播种',
  fertilizing: '施肥',
  irrigation: '灌溉',
  weeding: '除草',
  other: '其他',
}

function findOption(options, value) {
  return options.find((option) => option.value === value)
}

export function planStatusLabel(value) {
  return findOption(PLAN_STATUS_OPTIONS, value)?.label || value || '-'
}

export function planStatusTagType(value) {
  return findOption(PLAN_STATUS_OPTIONS, value)?.tagType || 'info'
}

export function batchStatusLabel(value) {
  return findOption(BATCH_STATUS_OPTIONS, value)?.label || value || '-'
}

export function batchStatusTagType(value) {
  return findOption(BATCH_STATUS_OPTIONS, value)?.tagType || 'info'
}

export function farmingTypeLabel(value) {
  return FARMING_TYPE_LABELS[value] || value || '-'
}

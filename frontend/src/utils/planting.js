export const PLAN_STATUS_OPTIONS = [
  { value: 'planned', label: '计划中', tagType: 'info' },
  { value: 'in_progress', label: '进行中', tagType: 'warning' },
  { value: 'completed', label: '已完成', tagType: 'success' },
  { value: 'cancelled', label: '已取消', tagType: 'danger' },
]

export const BATCH_STATUS_OPTIONS = [
  { value: 'planned', label: '计划中', tagType: 'info' },
  { value: 'growing', label: '生长中', tagType: 'warning' },
  { value: 'harvestable', label: '可采收', tagType: 'success' },
  { value: 'harvested', label: '已采收', tagType: 'success' },
  { value: 'closed', label: '已关闭', tagType: 'danger' },
]

export const FARMING_TYPE_OPTIONS = [
  { value: 'sowing', label: '播种', tagType: 'success' },
  { value: 'fertilizing', label: '施肥', tagType: 'warning' },
  { value: 'irrigation', label: '灌溉', tagType: 'info' },
  { value: 'weeding', label: '除草', tagType: 'info' },
  { value: 'other', label: '其他', tagType: 'info' },
]

const FARMING_TYPE_LABELS = Object.fromEntries(
  FARMING_TYPE_OPTIONS.map((option) => [option.value, option.label]),
)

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

export function farmingTypeTagType(value) {
  return FARMING_TYPE_OPTIONS.find((option) => option.value === value)?.tagType || 'info'
}

export function plantingBatchOptionLabel(batch) {
  return `${batch.batchNo} · ${batch.name}`
}

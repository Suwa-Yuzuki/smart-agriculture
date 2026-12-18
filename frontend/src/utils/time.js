import { formatDateTimeInput } from './format'

export function formatDateOnly(value) {
  if (!value) return ''
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function formatDateTimeSeconds(value) {
  return formatDateTimeInput(value) || ''
}

export function getLastDateRange(days, endDate = new Date()) {
  const end = new Date(endDate)
  const start = new Date(endDate)
  start.setDate(end.getDate() - (days - 1))
  return [formatDateOnly(start), formatDateOnly(end)]
}

export function getLastDateTimeRange(hours, endDate = new Date()) {
  const end = new Date(endDate)
  const start = new Date(endDate.getTime() - hours * 60 * 60 * 1000)
  return [formatDateTimeSeconds(start), formatDateTimeSeconds(end)]
}

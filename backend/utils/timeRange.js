const AppError = require('./AppError')
const { isDateOnlyString } = require('./validators')
const {
  isDateTimeString,
  parseDateTime,
  toZonedIsoString,
} = require('./datetime')

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

function parseBoundary(value, label, { end }) {
  if (value === undefined || value === null || value === '') return null
  if (!isDateTimeString(value)) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  if (isDateOnlyString(value)) {
    const date = parseDateTime(value)
    return end ? new Date(date.getTime() + DAY_MS) : date
  }
  return parseDateTime(value)
}

function parseOptionalTimeRange(query = {}) {
  const start = parseBoundary(
    query.startTime ?? query.startDate,
    '开始时间',
    { end: false },
  )
  const end = parseBoundary(
    query.endTime ?? query.endDate,
    '结束时间',
    { end: true },
  )
  if (start && end && start.getTime() >= end.getTime()) {
    throw new AppError(40001, '开始时间必须早于结束时间', 400)
  }
  return { start, end }
}

function resolveTimeRange(
  query = {},
  {
    defaultHours = null,
    now = new Date(),
    maxDays = 366,
  } = {},
) {
  let { start, end } = parseOptionalTimeRange(query)
  if (!start && !end) {
    if (!defaultHours) return { start: null, end: null }
    end = now
    start = new Date(now.getTime() - defaultHours * HOUR_MS)
  } else if (!start) {
    start = defaultHours
      ? new Date(end.getTime() - defaultHours * HOUR_MS)
      : new Date(0)
  } else if (!end) {
    end = now
  }

  if (start.getTime() >= end.getTime()) {
    throw new AppError(40001, '开始时间必须早于结束时间', 400)
  }
  if (maxDays && end.getTime() - start.getTime() > maxDays * DAY_MS) {
    throw new AppError(40001, `时间范围不能超过 ${maxDays} 天`, 400)
  }
  return { start, end }
}

function parseDateBoundary(value, label) {
  if (value === undefined || value === null || value === '') return null
  if (isDateOnlyString(value)) return value
  if (isDateTimeString(value)) {
    return toZonedIsoString(parseDateTime(value)).slice(0, 10)
  }
  throw new AppError(40001, `${label}格式不正确`, 400)
}

function dateStringToUtcMs(value) {
  const [year, month, day] = value.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function shiftDateString(value, days) {
  const date = new Date(dateStringToUtcMs(value) + days * DAY_MS)
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}`
}

function getTodayDateString(now = new Date()) {
  return toZonedIsoString(now).slice(0, 10)
}

function resolveDateRange(
  query = {},
  {
    defaultDays = 90,
    now = new Date(),
    maxDays = 366,
  } = {},
) {
  let startDate = parseDateBoundary(query.startDate ?? query.startTime, '开始日期')
  let endDate = parseDateBoundary(query.endDate ?? query.endTime, '结束日期')
  const today = getTodayDateString(now)

  if (!startDate && !endDate && defaultDays) {
    startDate = shiftDateString(today, -(defaultDays - 1))
    endDate = today
  } else if (!startDate) {
    startDate = defaultDays
      ? shiftDateString(endDate, -(defaultDays - 1))
      : endDate
  } else if (!endDate) {
    endDate = today
  }

  if (startDate > endDate) {
    throw new AppError(40001, '开始日期不能晚于结束日期', 400)
  }
  const days = (dateStringToUtcMs(endDate) - dateStringToUtcMs(startDate)) / DAY_MS + 1
  if (maxDays && days > maxDays) {
    throw new AppError(40001, `日期范围不能超过 ${maxDays} 天`, 400)
  }
  return { startDate, endDate }
}

module.exports = {
  parseOptionalTimeRange,
  resolveTimeRange,
  resolveDateRange,
  getTodayDateString,
  shiftDateString,
}

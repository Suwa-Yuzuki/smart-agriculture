const { isDateOnlyString } = require('./validators')

const DATE_TIME_PATTERN =
  /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?$/

function getDateKeyInTimeZone(timeZone = 'Asia/Shanghai', date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}${values.month}${values.day}`
}

function isDateTimeString(value) {
  if (typeof value !== 'string') return false
  const match = DATE_TIME_PATTERN.exec(value)
  if (!match) return false
  if (!isDateOnlyString(match[1])) return false
  if (!match[2]) return !match[5]

  const hour = Number(match[2])
  const minute = Number(match[3])
  const second = match[4] === undefined ? 0 : Number(match[4])
  if (hour > 23 || minute > 59 || second > 59) return false
  if (match[5] && match[5] !== 'Z') {
    const offsetHour = Number(match[5].slice(1, 3))
    const offsetMinute = Number(match[5].slice(-2))
    if (offsetHour > 23 || offsetMinute > 59) return false
  }
  return true
}

function parseDateTime(value, { endOfDay = false } = {}) {
  if (!isDateTimeString(value)) return null
  if (value.length === 10) {
    const time = endOfDay ? '23:59:59.999' : '00:00:00.000'
    return new Date(`${value}T${time}+08:00`)
  }
  const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value)
  const normalized = value.replace(' ', 'T')
  return new Date(hasTimeZone ? normalized : `${normalized}+08:00`)
}

module.exports = {
  getDateKeyInTimeZone,
  isDateTimeString,
  parseDateTime,
}

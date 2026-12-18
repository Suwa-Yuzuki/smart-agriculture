const USERNAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9_]{3,30}$/
const ROLE_CODE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{1,49}$/
const PHONE_PATTERN = /^1[3-9]\d{9}$/
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function normalizeOptionalString(value) {
  if (value === undefined || value === null) return null
  const text = String(value).trim()
  return text === '' ? null : text
}

function normalizeRequiredString(value) {
  return String(value ?? '').trim()
}

function isDateOnlyString(value) {
  if (typeof value !== 'string') return false
  const match = DATE_ONLY_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

module.exports = {
  USERNAME_PATTERN,
  ROLE_CODE_PATTERN,
  PHONE_PATTERN,
  normalizeOptionalString,
  normalizeRequiredString,
  isDateOnlyString,
}

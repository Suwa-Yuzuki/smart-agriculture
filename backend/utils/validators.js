const USERNAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9_]{3,30}$/
const ROLE_CODE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{1,49}$/
const PHONE_PATTERN = /^1[3-9]\d{9}$/

function normalizeOptionalString(value) {
  if (value === undefined || value === null) return null
  const text = String(value).trim()
  return text === '' ? null : text
}

function normalizeRequiredString(value) {
  return String(value ?? '').trim()
}

module.exports = {
  USERNAME_PATTERN,
  ROLE_CODE_PATTERN,
  PHONE_PATTERN,
  normalizeOptionalString,
  normalizeRequiredString,
}

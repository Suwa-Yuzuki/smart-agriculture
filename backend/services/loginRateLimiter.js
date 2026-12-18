const AppError = require('../utils/AppError')

const WINDOW_MS = 15 * 60 * 1000
const LOCK_MS = 15 * 60 * 1000
const MAX_FAILURES = 5

const attempts = new Map()

function getEntry(key) {
  const entry = attempts.get(key)
  if (!entry) return null

  const now = Date.now()
  if (entry.lockedUntil && now >= entry.lockedUntil) {
    attempts.delete(key)
    return null
  }
  if (!entry.lockedUntil && now - entry.firstFailureAt > WINDOW_MS) {
    attempts.delete(key)
    return null
  }
  return entry
}

function check(key) {
  const entry = getEntry(key)
  if (entry?.lockedUntil) {
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.lockedUntil - Date.now()) / 1000))
    throw new AppError(
      42901,
      `登录失败次数过多，请在 ${retryAfterSeconds} 秒后重试`,
      429,
      { retryAfterSeconds },
    )
  }
}

function recordFailure(key) {
  const now = Date.now()
  const entry = getEntry(key) || {
    count: 0,
    firstFailureAt: now,
    lockedUntil: null,
  }
  entry.count += 1
  if (entry.count >= MAX_FAILURES) {
    entry.lockedUntil = now + LOCK_MS
  }
  attempts.set(key, entry)
}

function reset(key) {
  attempts.delete(key)
}

module.exports = {
  check,
  recordFailure,
  reset,
}

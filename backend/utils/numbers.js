const AppError = require('./AppError')

function parseNullableNumber(value, label = '数值') {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number)) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return number
}

function parsePositiveNumber(value, label = '数值') {
  const number = parseNullableNumber(value, label)
  if (number === null || number <= 0) {
    throw new AppError(40001, `${label}必须大于 0`, 400)
  }
  return number
}

module.exports = {
  parseNullableNumber,
  parsePositiveNumber,
}

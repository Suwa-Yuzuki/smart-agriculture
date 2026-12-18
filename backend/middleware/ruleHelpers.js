const { body, query } = require('express-validator')

function isBooleanValue(value) {
  return (
    typeof value === 'boolean' ||
    value === 'true' ||
    value === 'false'
  )
}

function booleanField(field, label, { optional = false } = {}) {
  let chain = body(field)
  if (optional) chain = chain.optional()
  return chain
    .custom((value) => {
      if (!isBooleanValue(value)) {
        throw new Error(`${label}必须为布尔值`)
      }
      return true
    })
    .customSanitizer((value) => value === true || value === 'true')
}

function optionalQueryBooleanRule(field, label) {
  return query(field)
    .optional()
    .custom((value) => {
      if (!isBooleanValue(value)) {
        throw new Error(`${label}必须为布尔值`)
      }
      return true
    })
    .customSanitizer((value) => value === true || value === 'true')
}

module.exports = {
  booleanField,
  optionalQueryBooleanRule,
}

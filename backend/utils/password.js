const bcrypt = require('bcryptjs')

const BCRYPT_ROUNDS = 10

async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

async function comparePassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash)
}

function validatePassword(password) {
  if (typeof password !== 'string') return '密码必须为字符串'
  if (password.length < 8 || password.length > 32) return '密码长度需为 8-32 位'
  if (/\s/.test(password)) return '密码不能包含空格等空白字符'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return '密码至少包含一个字母和一个数字'
  }
  return null
}

module.exports = {
  hashPassword,
  comparePassword,
  validatePassword,
}

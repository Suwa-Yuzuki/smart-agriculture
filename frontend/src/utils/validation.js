export const USERNAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9_]{3,30}$/
export const PHONE_PATTERN = /^1[3-9]\d{9}$/

export function passwordPolicyMessage(password) {
  if (typeof password !== 'string') return '密码必须为字符串'
  if (password.length < 8 || password.length > 32) return '密码长度需为 8-32 位'
  if (/\s/.test(password)) return '密码不能包含空格等空白字符'
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return '密码至少包含一个字母和一个数字'
  }
  return ''
}

export function generateTemporaryPassword() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz'
  const digits = '23456789'
  const bytes = new Uint8Array(8)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  let middle = ''
  for (let index = 0; index < bytes.length; index += 1) {
    const pool = index % 2 === 0 ? letters : digits
    middle += pool[bytes[index] % pool.length]
  }
  return `Agri${middle}9`
}

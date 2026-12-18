const jwt = require('jsonwebtoken')

function getSecret() {
  const secret = process.env.JWT_SECRET
  if (!secret) {
    throw new Error('缺少 JWT_SECRET 配置')
  }
  return secret
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user.id),
      ver: Number(user.tokenVersion) || 0,
    },
    getSecret(),
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    },
  )
}

function verifyAccessToken(token) {
  return jwt.verify(token, getSecret())
}

function getTokenExpiresIn(token) {
  const decoded = jwt.decode(token)
  if (!decoded || !decoded.exp || !decoded.iat) return 0
  return decoded.exp - decoded.iat
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  getTokenExpiresIn,
}

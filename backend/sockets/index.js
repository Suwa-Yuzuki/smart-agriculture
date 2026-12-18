const { Server } = require('socket.io')
const { User } = require('../models')
const { verifyAccessToken } = require('../utils/jwt')
const logger = require('../utils/logger')

let ioInstance = null

function getAllowedOrigins() {
  return (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

function extractToken(socket) {
  if (socket.handshake.auth?.token) return socket.handshake.auth.token
  const authorization = socket.handshake.headers?.authorization || ''
  const [scheme, token] = authorization.split(' ')
  if (/^Bearer$/i.test(scheme || '') && token) return token
  return null
}

async function authenticateSocket(socket, next) {
  try {
    const token = extractToken(socket)
    if (!token) throw new Error('缺少认证令牌')
    const payload = verifyAccessToken(token)
    const user = await User.findByPk(payload.sub, {
      attributes: ['id', 'username', 'status', 'tokenVersion'],
    })
    if (
      !user ||
      user.status !== 'active' ||
      Number(payload.ver || 0) !== Number(user.tokenVersion || 0)
    ) {
      throw new Error('登录已失效')
    }
    socket.data.user = {
      id: user.id,
      username: user.username,
    }
    next()
  } catch (_error) {
    next(new Error('unauthorized'))
  }
}

function initSocket(server) {
  if (ioInstance) {
    ioInstance.close()
    ioInstance = null
  }
  const allowedOrigins = getAllowedOrigins()
  ioInstance = new Server(server, {
    path: '/socket.io',
    serveClient: false,
    cors: {
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true,
    },
  })
  ioInstance.use(authenticateSocket)
  ioInstance.on('connection', (socket) => {
    logger.debug(`Socket connected: ${socket.id} user=${socket.data.user?.username}`)
  })
  return ioInstance
}

function emit(event, payload) {
  if (!ioInstance) return false
  try {
    ioInstance.emit(event, payload)
    return true
  } catch (error) {
    logger.error(`Socket.IO 推送 ${event} 失败：${error.message}`)
    return false
  }
}

function emitEnvironmentNew(payload) {
  return emit('env:new', payload)
}

function emitWarningNew(payload) {
  return emit('warning:new', payload)
}

function emitWarningUpdate(payload) {
  return emit('warning:update', payload)
}

function emitWarningHandled(payload) {
  return emit('warning:handled', payload)
}

function closeSocket() {
  if (!ioInstance) return Promise.resolve()
  return new Promise((resolve) => {
    ioInstance.close(() => {
      ioInstance = null
      resolve()
    })
  })
}

function getIO() {
  return ioInstance
}

module.exports = {
  initSocket,
  closeSocket,
  getIO,
  emit,
  emitEnvironmentNew,
  emitWarningNew,
  emitWarningUpdate,
  emitWarningHandled,
}

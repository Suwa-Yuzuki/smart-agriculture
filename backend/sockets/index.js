const { Server } = require('socket.io')
const { User, Role } = require('../models')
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
      include: [{ model: Role, as: 'roles', attributes: ['code', 'status'] }],
    })
    if (
      !user ||
      user.status !== 'active' ||
      Number(payload.ver || 0) !== Number(user.tokenVersion || 0)
    ) {
      throw new Error('登录已失效')
    }
    const activeRoles = (user.roles || []).filter((role) => role.status === 'active')
    socket.data.user = {
      id: user.id,
      username: user.username,
      isAdmin: activeRoles.some((role) => role.code === 'admin'),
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
    const user = socket.data.user
    socket.join(`user:${user.id}`)
    if (user.isAdmin) socket.join('admins')
    logger.debug(`Socket connected: ${socket.id} user=${user.username}`)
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

function emitToUsers(userIds, event, payload) {
  if (!ioInstance) return false
  try {
    const rooms = [...new Set(userIds.map((id) => `user:${id}`))]
    const target = rooms.length === 1 ? ioInstance.to(rooms[0]) : ioInstance
    if (rooms.length > 1) {
      rooms.forEach((room) => ioInstance.to(room).emit(event, payload))
    } else {
      target.emit(event, payload)
    }
    return true
  } catch (error) {
    logger.error(`Socket.IO 推送 ${event} 失败：${error.message}`)
    return false
  }
}

function emitToUser(userId, event, payload) {
  if (!ioInstance) return false
  try {
    ioInstance.to(`user:${userId}`).emit(event, payload)
    return true
  } catch (error) {
    logger.error(`Socket.IO 推送 ${event} 失败：${error.message}`)
    return false
  }
}

function emitToAdmins(event, payload) {
  if (!ioInstance) return false
  try {
    ioInstance.to('admins').emit(event, payload)
    return true
  } catch (error) {
    logger.error(`Socket.IO 推送 ${event} 失败：${error.message}`)
    return false
  }
}

function emitEnvironmentNew(payload) {
  return emit('environment:new', payload)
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
  emitToUser,
  emitToUsers,
  emitToAdmins,
  emitEnvironmentNew,
  emitWarningNew,
  emitWarningUpdate,
  emitWarningHandled,
}

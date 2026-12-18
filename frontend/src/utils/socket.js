import { io } from 'socket.io-client'
import { getToken } from '@/utils/auth'

let socket = null

export function getSocket() {
  const token = getToken()
  if (!token) return null
  if (socket && socket.auth?.token === token) {
    if (!socket.connected) socket.connect()
    return socket
  }
  if (socket) {
    socket.disconnect()
    socket = null
  }
  const url = import.meta.env.VITE_SOCKET_URL || window.location.origin
  socket = io(url, {
    path: import.meta.env.VITE_SOCKET_PATH || '/socket.io',
    auth: { token },
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnection: true,
  })
  return socket
}

export function disconnectSocket() {
  if (!socket) return
  socket.removeAllListeners()
  socket.disconnect()
  socket = null
}

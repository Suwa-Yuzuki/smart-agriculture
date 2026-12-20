require('dotenv').config()

const http = require('node:http')
const app = require('./app')
const sequelize = require('./config/database')
const { initSocket, closeSocket } = require('./sockets')

const port = Number(process.env.PORT) || 3000

async function start() {
  await sequelize.authenticate()

  const server = http.createServer(app)
  initSocket(server)
  server.listen(port, () => {
    console.log(`API server listening on http://127.0.0.1:${port}`)
  })

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down...`)
    closeSocket().finally(() => {
      server.close(async () => {
        await sequelize.close()
        process.exit(0)
      })
    })
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

start().catch((error) => {
  console.error('Failed to start server:', error.message)
  process.exit(1)
})

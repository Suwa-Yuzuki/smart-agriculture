require('dotenv').config()

const http = require('node:http')
const app = require('./app')
const sequelize = require('./config/database')
const { initSocket, closeSocket } = require('./sockets')
const environmentScheduler = require('./jobs/environmentScheduler')
const logger = require('./utils/logger')

const port = Number(process.env.PORT) || 3000

async function start() {
  await sequelize.authenticate()

  const server = http.createServer(app)
  initSocket(server)
  server.listen(port, () => {
    console.log(`API server listening on http://127.0.0.1:${port}`)
    environmentScheduler.start().catch((error) => {
      logger.error(`环境模拟调度器启动失败：${error.message}`)
    })
  })

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down...`)
    environmentScheduler.stop()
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

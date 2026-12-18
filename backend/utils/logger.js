const fs = require('node:fs')
const path = require('node:path')
const winston = require('winston')

const logsDir = path.join(__dirname, '..', 'logs')
try {
  fs.mkdirSync(logsDir, { recursive: true })
} catch (_error) {
  // 日志目录不可写时仍使用控制台输出，避免影响主服务启动。
}

const transports = [new winston.transports.Console()]
if (fs.existsSync(logsDir)) {
  transports.push(
    new winston.transports.File({
      filename: path.join(logsDir, 'app.log'),
      maxsize: 5 * 1024 * 1024,
      maxFiles: 3,
    }),
  )
}

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.printf(
      ({ timestamp, level, message, stack }) =>
        `${timestamp} [${level}] ${message}${stack ? `\n${stack}` : ''}`,
    ),
  ),
  transports,
})

module.exports = logger

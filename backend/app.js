require('dotenv').config()

const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const morgan = require('morgan')
const sequelize = require('./config/database')

const app = express()

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.use(helmet())
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
  }),
)
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: false }))
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'))

app.get('/api/health', async (_req, res) => {
  try {
    await sequelize.authenticate()
    res.json({
      code: 0,
      message: 'success',
      data: {
        status: 'ok',
        database: 'connected',
        time: new Date().toISOString(),
      },
    })
  } catch (_error) {
    res.status(503).json({
      code: 50000,
      message: '数据库连接不可用',
      data: null,
    })
  }
})

app.use((_req, res) => {
  res.status(404).json({ code: 40401, message: '接口不存在', data: null })
})

app.use((error, _req, res, _next) => {
  console.error(error)
  res.status(error.status || 500).json({
    code: error.code || 50000,
    message: error.message || '服务器内部错误',
    data: null,
  })
})

module.exports = app

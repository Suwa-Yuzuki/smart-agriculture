require('dotenv').config()

const { Sequelize } = require('sequelize')

const sequelize = new Sequelize(
  process.env.DB_NAME || 'smart_agriculture',
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    dialect: 'mysql',
    timezone: process.env.DB_TIMEZONE || '+08:00',
    logging: false,
    define: {
      charset: 'utf8mb4',
      collate: 'utf8mb4_0900_ai_ci',
      underscored: true,
    },
    dialectOptions: {
      ...(process.env.DB_SERVER_PUBLIC_KEY ? { serverPublicKey: process.env.DB_SERVER_PUBLIC_KEY } : {}),
      charset: 'utf8mb4',
      decimalNumbers: true,
    },
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
  },
)

module.exports = sequelize

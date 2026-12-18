class AppError extends Error {
  constructor(code, message, status = 400, data = null) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.status = status
    this.data = data
  }
}

module.exports = AppError

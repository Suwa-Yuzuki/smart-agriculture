function errorHandler(error, _req, res, _next) {
  if (error.name === 'AppError') {
    return res.status(error.status || 400).json({
      code: error.code,
      message: error.message,
      data: error.data || null,
    })
  }

  if (error.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({
      code: 40901,
      message: '数据已存在，请检查唯一字段',
      data: null,
    })
  }

  if (error.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(409).json({
      code: 40901,
      message: '数据已被引用，暂时无法删除或修改',
      data: null,
    })
  }

  if (error.name === 'SequelizeValidationError') {
    return res.status(400).json({
      code: 40001,
      message: '参数格式不正确',
      data: null,
    })
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      code: 40001,
      message: '请求体 JSON 格式不正确',
      data: null,
    })
  }

  console.error(error)
  return res.status(500).json({
    code: 50000,
    message: '服务器内部错误',
    data: null,
  })
}

module.exports = errorHandler

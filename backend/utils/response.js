function sendSuccess(res, data = null, message = 'success', status = 200) {
  return res.status(status).json({
    code: 0,
    message,
    data,
  })
}

module.exports = { sendSuccess }

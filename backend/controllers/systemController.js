const configService = require('../services/configService')
const { sendSuccess } = require('../utils/response')

async function getPublicConfig(_req, res) {
  const data = await configService.getPublicConfig()
  sendSuccess(res, data)
}

module.exports = {
  getPublicConfig,
}

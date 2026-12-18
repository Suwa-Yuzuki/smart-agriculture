const { SystemConfig } = require('../models')

const DEFAULT_PLATFORM_NAME = '智慧农业信息管理平台'

async function getPlatformName() {
  const config = await SystemConfig.findOne({
    where: { configKey: 'platform_name' },
  })
  return config?.configValue || DEFAULT_PLATFORM_NAME
}

async function getPublicConfig() {
  return {
    platformName: await getPlatformName(),
  }
}

module.exports = {
  getPlatformName,
  getPublicConfig,
}

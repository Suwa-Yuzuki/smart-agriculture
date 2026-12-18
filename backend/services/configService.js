const { sequelize, SystemConfig } = require('../models')
const AppError = require('../utils/AppError')
const logger = require('../utils/logger')
const { toZonedIsoString } = require('../utils/datetime')

const DEFAULT_PLATFORM_NAME = '智慧农业信息管理平台'
const DEFAULT_SIMULATION_ENABLED = false
const DEFAULT_SAMPLING_INTERVAL_SECONDS = 60
const MIN_SAMPLING_INTERVAL_SECONDS = 10
const MAX_SAMPLING_INTERVAL_SECONDS = 3600

const CONFIG_KEYS = {
  platformName: 'platform_name',
  simulationEnabled: 'simulation_enabled',
  samplingIntervalSeconds: 'sampling_interval_seconds',
}

let lastRuntimeConfig = {
  simulationEnabled: DEFAULT_SIMULATION_ENABLED,
  samplingIntervalSeconds: DEFAULT_SAMPLING_INTERVAL_SECONDS,
}

function normalizeBoolean(value, label) {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw new AppError(40001, `${label}必须为布尔值`, 400)
}

function normalizeSamplingInterval(value) {
  const interval = Number(value)
  if (
    !Number.isInteger(interval) ||
    interval < MIN_SAMPLING_INTERVAL_SECONDS ||
    interval > MAX_SAMPLING_INTERVAL_SECONDS
  ) {
    throw new AppError(
      40001,
      `采样周期必须是 ${MIN_SAMPLING_INTERVAL_SECONDS}-${MAX_SAMPLING_INTERVAL_SECONDS} 秒的整数`,
      400,
    )
  }
  return interval
}

function parseSimulationEnabled(raw) {
  if (raw === 'true') return true
  if (raw === 'false') return false
  return null
}

function parseSamplingInterval(raw) {
  const interval = Number(raw)
  if (
    !Number.isInteger(interval) ||
    interval < MIN_SAMPLING_INTERVAL_SECONDS ||
    interval > MAX_SAMPLING_INTERVAL_SECONDS
  ) {
    return null
  }
  return interval
}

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

async function getSystemConfigs() {
  const configs = await SystemConfig.findAll({
    where: { configKey: Object.values(CONFIG_KEYS) },
  })
  const byKey = new Map(configs.map((item) => [item.configKey, item]))
  const platformName =
    byKey.get(CONFIG_KEYS.platformName)?.configValue || DEFAULT_PLATFORM_NAME
  const enabled =
    parseSimulationEnabled(byKey.get(CONFIG_KEYS.simulationEnabled)?.configValue)
  const interval = parseSamplingInterval(
    byKey.get(CONFIG_KEYS.samplingIntervalSeconds)?.configValue,
  )
  const updatedAt = configs.reduce((latest, config) => {
    if (!latest) return config.updatedAt
    return new Date(config.updatedAt) > new Date(latest) ? config.updatedAt : latest
  }, null)
  return {
    platformName,
    simulationEnabled:
      enabled === null ? DEFAULT_SIMULATION_ENABLED : enabled,
    samplingIntervalSeconds:
      interval === null ? DEFAULT_SAMPLING_INTERVAL_SECONDS : interval,
    updatedAt: updatedAt ? toZonedIsoString(updatedAt) : null,
  }
}

async function updateSystemConfigs(payload, userId) {
  const updates = {}
  if (payload.platformName !== undefined) {
    if (typeof payload.platformName !== 'string') {
      throw new AppError(40001, '平台名称格式不正确', 400)
    }
    const platformName = payload.platformName.trim()
    if (platformName.length < 1 || platformName.length > 50) {
      throw new AppError(40001, '平台名称长度必须在 1-50 个字符之间', 400)
    }
    updates.platformName = platformName
  }
  if (payload.simulationEnabled !== undefined) {
    updates.simulationEnabled = normalizeBoolean(
      payload.simulationEnabled,
      '环境模拟任务开关',
    )
  }
  if (payload.samplingIntervalSeconds !== undefined) {
    updates.samplingIntervalSeconds = normalizeSamplingInterval(
      payload.samplingIntervalSeconds,
    )
  }
  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的配置项', 400)
  }

  const rows = [
    {
      key: CONFIG_KEYS.platformName,
      value: updates.platformName,
      description: '平台展示名称（用于登录页与系统标题）',
    },
    {
      key: CONFIG_KEYS.simulationEnabled,
      value:
        updates.simulationEnabled === undefined
          ? undefined
          : String(updates.simulationEnabled),
      description: '环境模拟定时任务开关：true开启 / false关闭',
    },
    {
      key: CONFIG_KEYS.samplingIntervalSeconds,
      value:
        updates.samplingIntervalSeconds === undefined
          ? undefined
          : String(updates.samplingIntervalSeconds),
      description: '环境采样周期（秒），合法范围 10–3600',
    },
  ].filter((row) => row.value !== undefined)

  await sequelize.transaction(async (transaction) => {
    for (const row of rows) {
      const [config, created] = await SystemConfig.findOrCreate({
        where: { configKey: row.key },
        defaults: {
          configKey: row.key,
          configValue: row.value,
          description: row.description,
          updatedBy: userId || null,
        },
        transaction,
      })
      if (!created) {
        await config.update(
          { configValue: row.value, updatedBy: userId || null },
          { transaction },
        )
      }
    }
  })
  return getSystemConfigs()
}

async function getSimulationRuntimeConfig() {
  try {
    const configs = await SystemConfig.findAll({
      where: {
        configKey: [
          CONFIG_KEYS.simulationEnabled,
          CONFIG_KEYS.samplingIntervalSeconds,
        ],
      },
    })
    const byKey = new Map(configs.map((item) => [item.configKey, item]))

    const rawEnabled = byKey.get(CONFIG_KEYS.simulationEnabled)?.configValue
    const enabled =
      rawEnabled === undefined
        ? lastRuntimeConfig.simulationEnabled
        : parseSimulationEnabled(rawEnabled)
    if (enabled === null) {
      logger.warn(
        `system_configs.simulation_enabled 非法值 "${rawEnabled}"，使用上一次有效值`,
      )
    } else {
      lastRuntimeConfig.simulationEnabled = enabled
    }

    const rawInterval = byKey.get(CONFIG_KEYS.samplingIntervalSeconds)?.configValue
    const interval =
      rawInterval === undefined
        ? lastRuntimeConfig.samplingIntervalSeconds
        : parseSamplingInterval(rawInterval)
    if (interval === null) {
      logger.warn(
        `system_configs.sampling_interval_seconds 非法值 "${rawInterval}"，使用上一次有效值`,
      )
    } else {
      lastRuntimeConfig.samplingIntervalSeconds = interval
    }

    if (rawEnabled === undefined) {
      lastRuntimeConfig.simulationEnabled = DEFAULT_SIMULATION_ENABLED
    }
    if (rawInterval === undefined) {
      lastRuntimeConfig.samplingIntervalSeconds = DEFAULT_SAMPLING_INTERVAL_SECONDS
    }
    return { ...lastRuntimeConfig }
  } catch (error) {
    logger.error(`读取环境模拟配置失败，使用默认值：${error.message}`)
    return {
      simulationEnabled: DEFAULT_SIMULATION_ENABLED,
      samplingIntervalSeconds: DEFAULT_SAMPLING_INTERVAL_SECONDS,
    }
  }
}

module.exports = {
  CONFIG_KEYS,
  getPlatformName,
  getPublicConfig,
  getSystemConfigs,
  updateSystemConfigs,
  getSimulationRuntimeConfig,
}

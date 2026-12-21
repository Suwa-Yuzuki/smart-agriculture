const { SystemConfig } = require('../models')
const AppError = require('../utils/AppError')
const { toZonedIsoString } = require('../utils/datetime')

const DEFAULT_PLATFORM_NAME = '智慧农业信息管理平台'
const DEFAULT_GENERIC_VARIETY_TERMS = [
  '地方品种',
  '早熟类型',
  '中熟类型',
  '晚熟类型',
  '早熟品种',
  '中熟品种',
  '晚熟品种',
  '鲜食品种',
  '加工品种',
  '糖用类型',
].join('、')

const CONFIG_DEFINITIONS = {
  platformName: {
    key: 'platform_name',
    defaultValue: DEFAULT_PLATFORM_NAME,
    label: '平台名称',
  },
  warningReminderHours: {
    key: 'warning_reminder_hours',
    defaultValue: '48',
    label: '预警催办时限（小时）',
  },
  envWarningConsecutiveDays: {
    key: 'env_warning_consecutive_days',
    defaultValue: '3',
    label: '阈值连续越限天数',
  },
  yieldFluctuationPct: {
    key: 'yield_fluctuation_pct',
    defaultValue: '10',
    label: '产量浮动区间（%）',
  },
  handledLossMinPct: {
    key: 'handled_loss_min_pct',
    defaultValue: '10',
    label: '已处理预警最小减产比例（%）',
  },
  handledLossMaxPct: {
    key: 'handled_loss_max_pct',
    defaultValue: '30',
    label: '已处理预警最大减产比例（%）',
  },
  unhandledLossMinPct: {
    key: 'unhandled_loss_min_pct',
    defaultValue: '50',
    label: '未处理预警最小减产比例（%）',
  },
  unhandledLossMaxPct: {
    key: 'unhandled_loss_max_pct',
    defaultValue: '70',
    label: '未处理预警最大减产比例（%）',
  },
  autoHandlingProbabilityPct: {
    key: 'auto_handling_probability_pct',
    defaultValue: '50',
    label: '自动处理概率（%）',
  },
  singleActiveBatchEnforced: {
    key: 'single_active_batch_enforced',
    defaultValue: 'true',
    label: '单活动批次约束',
  },
  genericVarietyTerms: {
    key: 'generic_variety_terms',
    defaultValue: DEFAULT_GENERIC_VARIETY_TERMS,
    label: '品种泛化词集合',
  },
}

const CONFIG_KEYS = Object.fromEntries(
  Object.entries(CONFIG_DEFINITIONS).map(([field, def]) => [field, def.key]),
)

function normalizeBoolean(value, label) {
  if (typeof value === 'boolean') return value
  if (value === 'true') return true
  if (value === 'false') return false
  throw new AppError(40001, `${label}必须为布尔值`, 400)
}

function parseBoolean(raw, fallback) {
  if (raw === 'true') return true
  if (raw === 'false') return false
  return fallback
}

function parseInteger(raw, fallback, min, max) {
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) return fallback
  return value
}

function parsePercent(raw, fallback) {
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0 || value > 100) return fallback
  return value
}

function validateInteger(value, label, min, max) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new AppError(40001, `${label}必须是 ${min}-${max} 的整数`, 400)
  }
  return number
}

function validatePercent(value, label) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    throw new AppError(40001, `${label}必须是 0-100 之间的数值`, 400)
  }
  return number
}

function normalizeGenericTerms(value) {
  const parts = Array.isArray(value)
    ? value
    : String(value || '')
        .split(/[、,，;；\n]/)
        .map((item) => item.trim())
  const terms = [...new Set(parts.map((item) => String(item || '').trim()).filter(Boolean))]
  if (terms.length === 0) {
    throw new AppError(40001, '品种泛化词集合至少需要一个词', 400)
  }
  if (terms.some((item) => item.length > 30)) {
    throw new AppError(40001, '单个品种泛化词不能超过30个字符', 400)
  }
  return terms.join('、')
}

async function readConfigMap(keys) {
  const configs = await SystemConfig.findAll({
    where: { configKey: keys },
  })
  return new Map(configs.map((item) => [item.configKey, item]))
}

function buildConfigResponse(byKey) {
  const raw = (field) => {
    const def = CONFIG_DEFINITIONS[field]
    return byKey.get(def.key)?.configValue ?? def.defaultValue
  }
  const handledLossMinPct = parsePercent(raw('handledLossMinPct'), 10)
  const handledLossMaxPct = parsePercent(raw('handledLossMaxPct'), 30)
  const unhandledLossMinPct = parsePercent(raw('unhandledLossMinPct'), 50)
  const unhandledLossMaxPct = parsePercent(raw('unhandledLossMaxPct'), 70)
  const configs = [...byKey.values()]
  const updatedAt = configs.reduce((latest, config) => {
    if (!latest) return config.updatedAt
    return new Date(config.updatedAt) > new Date(latest) ? config.updatedAt : latest
  }, null)
  return {
    platformName: raw('platformName'),
    warningReminderHours: parseInteger(raw('warningReminderHours'), 48, 1, 8760),
    envWarningConsecutiveDays: parseInteger(raw('envWarningConsecutiveDays'), 3, 1, 30),
    yieldFluctuationPct: parsePercent(raw('yieldFluctuationPct'), 10),
    handledLossMinPct,
    handledLossMaxPct:
      handledLossMaxPct < handledLossMinPct ? handledLossMinPct : handledLossMaxPct,
    unhandledLossMinPct,
    unhandledLossMaxPct:
      unhandledLossMaxPct < unhandledLossMinPct ? unhandledLossMinPct : unhandledLossMaxPct,
    autoHandlingProbabilityPct: parsePercent(raw('autoHandlingProbabilityPct'), 50),
    singleActiveBatchEnforced: parseBoolean(raw('singleActiveBatchEnforced'), true),
    genericVarietyTerms: raw('genericVarietyTerms') || DEFAULT_GENERIC_VARIETY_TERMS,
    updatedAt: updatedAt ? toZonedIsoString(updatedAt) : null,
  }
}

async function getPlatformName() {
  const config = await SystemConfig.findOne({ where: { configKey: 'platform_name' } })
  return config?.configValue || DEFAULT_PLATFORM_NAME
}

async function getPublicConfig() {
  return {
    platformName: await getPlatformName(),
  }
}

async function getSystemConfigs() {
  const keys = Object.values(CONFIG_DEFINITIONS).map((item) => item.key)
  const byKey = await readConfigMap(keys)
  return buildConfigResponse(byKey)
}

function normalizeUpdates(payload, current) {
  const updates = {}
  const push = (field, value, description) => {
    updates[field] = { value: String(value), description, label: CONFIG_DEFINITIONS[field].label }
  }

  if (payload.platformName !== undefined) {
    if (typeof payload.platformName !== 'string') {
      throw new AppError(40001, '平台名称格式不正确', 400)
    }
    const platformName = payload.platformName.trim()
    if (platformName.length < 1 || platformName.length > 50) {
      throw new AppError(40001, '平台名称长度必须在 1-50 个字符之间', 400)
    }
    push('platformName', platformName, '登录页与系统标题显示的平台名称')
  }
  if (payload.warningReminderHours !== undefined) {
    push(
      'warningReminderHours',
      validateInteger(payload.warningReminderHours, '预警催办时限', 1, 8760),
      '超过该时限的待处理预警可催办',
    )
  }
  if (payload.envWarningConsecutiveDays !== undefined) {
    push(
      'envWarningConsecutiveDays',
      validateInteger(payload.envWarningConsecutiveDays, '阈值连续越限天数', 1, 30),
      '环境指标连续超限达到该天数后生成阈值预警',
    )
  }
  if (payload.yieldFluctuationPct !== undefined) {
    push(
      'yieldFluctuationPct',
      validatePercent(payload.yieldFluctuationPct, '产量浮动区间'),
      '无未处理减产预警时，运行产量在预计值上下的浮动比例',
    )
  }
  if (payload.handledLossMinPct !== undefined) {
    push(
      'handledLossMinPct',
      validatePercent(payload.handledLossMinPct, '已处理预警最小减产比例'),
      '处理预警后，单批最小减产比例',
    )
  }
  if (payload.handledLossMaxPct !== undefined) {
    push(
      'handledLossMaxPct',
      validatePercent(payload.handledLossMaxPct, '已处理预警最大减产比例'),
      '处理预警后，单批最大减产比例',
    )
  }
  if (payload.unhandledLossMinPct !== undefined) {
    push(
      'unhandledLossMinPct',
      validatePercent(payload.unhandledLossMinPct, '未处理预警最小减产比例'),
      '存在未处理且影响产量的预警时，单批最小减产比例',
    )
  }
  if (payload.unhandledLossMaxPct !== undefined) {
    push(
      'unhandledLossMaxPct',
      validatePercent(payload.unhandledLossMaxPct, '未处理预警最大减产比例'),
      '存在未处理且影响产量的预警时，单批最大减产比例',
    )
  }
  if (payload.autoHandlingProbabilityPct !== undefined) {
    push(
      'autoHandlingProbabilityPct',
      validatePercent(payload.autoHandlingProbabilityPct, '自动处理概率'),
      '自动运行中新预警被随机判定为已处理的概率',
    )
  }
  if (payload.singleActiveBatchEnforced !== undefined) {
    push(
      'singleActiveBatchEnforced',
      normalizeBoolean(payload.singleActiveBatchEnforced, '单活动批次约束'),
      '为 true 时同一区域只允许一个未采收活动批次',
    )
  }
  if (payload.genericVarietyTerms !== undefined) {
    push(
      'genericVarietyTerms',
      normalizeGenericTerms(payload.genericVarietyTerms),
      '品种名称命中这些词时不在区域显示名中展示该品种',
    )
  }

  const next = {
    handledLossMinPct: payload.handledLossMinPct ?? current.handledLossMinPct,
    handledLossMaxPct: payload.handledLossMaxPct ?? current.handledLossMaxPct,
    unhandledLossMinPct: payload.unhandledLossMinPct ?? current.unhandledLossMinPct,
    unhandledLossMaxPct: payload.unhandledLossMaxPct ?? current.unhandledLossMaxPct,
  }
  if (next.handledLossMinPct > next.handledLossMaxPct) {
    throw new AppError(40001, '已处理预警最小减产比例不能大于最大减产比例', 400)
  }
  if (next.unhandledLossMinPct > next.unhandledLossMaxPct) {
    throw new AppError(40001, '未处理预警最小减产比例不能大于最大减产比例', 400)
  }
  return updates
}

async function updateSystemConfigs(payload, userId) {
  const current = await getSystemConfigs()
  const updates = normalizeUpdates(payload || {}, current)
  const entries = Object.entries(updates)
  if (entries.length === 0) return current

  for (const [field, item] of entries) {
    const [record, created] = await SystemConfig.findOrCreate({
      where: { configKey: CONFIG_KEYS[field] },
      defaults: {
        configKey: CONFIG_KEYS[field],
        configValue: item.value,
        description: item.description,
        updatedBy: userId,
      },
    })
    if (!created) {
      await record.update({
        configValue: item.value,
        description: item.description,
        updatedBy: userId,
      })
    }
  }
  return getSystemConfigs()
}

async function getSimulationRuntimeConfig() {
  const config = await getSystemConfigs()
  return {
    warningReminderHours: config.warningReminderHours,
    envWarningConsecutiveDays: config.envWarningConsecutiveDays,
    yieldFluctuationPct: config.yieldFluctuationPct,
    handledLossMinPct: config.handledLossMinPct,
    handledLossMaxPct: config.handledLossMaxPct,
    unhandledLossMinPct: config.unhandledLossMinPct,
    unhandledLossMaxPct: config.unhandledLossMaxPct,
    autoHandlingProbabilityPct: config.autoHandlingProbabilityPct,
    singleActiveBatchEnforced: config.singleActiveBatchEnforced,
    genericVarietyTerms: config.genericVarietyTerms
      .split(/[、,，;；\n]/)
      .map((item) => item.trim())
      .filter(Boolean),
  }
}

module.exports = {
  CONFIG_DEFINITIONS,
  CONFIG_KEYS,
  DEFAULT_PLATFORM_NAME,
  DEFAULT_GENERIC_VARIETY_TERMS,
  getPlatformName,
  getPublicConfig,
  getSystemConfigs,
  updateSystemConfigs,
  getSimulationRuntimeConfig,
}

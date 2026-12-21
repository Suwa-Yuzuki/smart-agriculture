'use strict'

/**
 * 智慧农业 2.0 模拟引擎（纯逻辑）。
 *
 * 本模块不访问数据库、不读写文件、不依赖当前时间或 Math.random。
 * 所有随机量均由 seed 与业务维度经 HMAC-SHA256 派生，相同入参必然得到相同结果。
 *
 * 主要约定：
 * - 日期一律使用 YYYY-MM-DD（Date 对象按北京时间 +08:00 取日期）。
 * - 种植方式分为外部环境（open_field / protected_cultivation）与受控环境
 *   （climate_controlled / hydroponics / aeroponics / substrate）。
 * - 冬季 = 当年 12 月 1 日至次年 2 月末；“季节-年份”以冬季开始的年份标记，
 *   因此 1、2 月的数据属于上一年冬季。
 * - 自然灾害概率 p 为“该季至少发生一次”的概率（0-100 百分数）。
 * - 气候快照中的气压按 kPa 解释；若数值 > 200（源数据为 hPa）会自动除以 10。
 */

const crypto = require('node:crypto')

const ALGORITHM_VERSION = 'sim-2.1.0'

const SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter'])
const SEASON_SET = new Set(SEASONS)
const SEASON_LABELS = Object.freeze({
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
})
const SEASON_MONTHS = Object.freeze({
  spring: Object.freeze([3, 4, 5]),
  summer: Object.freeze([6, 7, 8]),
  autumn: Object.freeze([9, 10, 11]),
  winter: Object.freeze([12, 1, 2]),
})

const HAZARD_TYPES = Object.freeze([
  'typhoon',
  'drought',
  'heavy_rain',
  'heavy_snow',
  'sandstorm',
  'haze',
])
const HAZARD_LABELS = Object.freeze({
  typhoon: '台风',
  drought: '干旱',
  heavy_rain: '强降雨',
  heavy_snow: '强降雪',
  sandstorm: '沙尘暴',
  haze: '雾霾',
})
const HAZARD_SUGGESTIONS = Object.freeze({
  typhoon: '加固棚舍与设施，清理排水沟，暂停户外作业并做好作物支撑固定。',
  drought: '及时灌溉补水，覆盖保墒，优先保障关键生育期用水。',
  heavy_rain: '疏通排水沟渠，加固设施，及时抢排积水并检查作物倒伏。',
  heavy_snow: '加固棚室并清除积雪，做好保温防冻与设施承重检查。',
  sandstorm: '加固设施与覆盖物，减少露天作业，及时清理积沙并检查作物受损。',
  haze: '减少通风与户外作业，加强设施补光，做好作物病害巡查。',
})
const METRIC_SUGGESTIONS = Object.freeze({
  temperature: '根据温度阈值调整通风、保温或降温措施。',
  humidity: '根据湿度阈值调整通风、除湿或加湿措施。',
  light: '根据光照阈值补光或遮阴。',
  oxygen: '检查通风与气体交换条件。',
  co2: '根据二氧化碳阈值调整通风或补气。',
  pressure: '检查设施密闭与气压调节情况。',
  ph: '检查水土酸碱度并按建议调整。',
  wind_speed: '检查通风、防护与作物支撑措施。',
  rainfall: '关注排水与防涝，必要时采取覆盖保护。',
})
const HAZARD_LEAD_DAYS = 5
const HAZARD_SEVERITY_HIGH_MIN_PCT = 60
const HAZARD_SEVERITY_MEDIUM_MIN_PCT = 30

const EXTERNAL_METHODS = Object.freeze(['open_field', 'protected_cultivation'])
const CONTROLLED_METHODS = Object.freeze([
  'climate_controlled',
  'hydroponics',
  'aeroponics',
  'substrate',
])
const SOILLESS_METHODS = Object.freeze(['hydroponics', 'aeroponics', 'substrate'])
const METHOD_ENVIRONMENT_TYPES = Object.freeze({
  open_field: 'external',
  protected_cultivation: 'external',
  climate_controlled: 'controlled',
  hydroponics: 'controlled',
  aeroponics: 'controlled',
  substrate: 'controlled',
})
const METHOD_ENVIRONMENT_TYPE_SET = new Set(Object.keys(METHOD_ENVIRONMENT_TYPES))
const NATURAL_HAZARD_METHOD_SET = new Set(EXTERNAL_METHODS)

const METRIC_KEYS = Object.freeze([
  'temperature',
  'humidity',
  'light',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
  'rainfall',
])
const METRIC_KEY_SET = new Set(METRIC_KEYS)
const EXTERNAL_METRICS = Object.freeze([
  'temperature',
  'wind_speed',
  'pressure',
  'oxygen',
  'co2',
  'ph',
  'rainfall',
])
const CONTROLLED_METRICS = Object.freeze([
  'temperature',
  'humidity',
  'light',
  'oxygen',
  'co2',
  'pressure',
  'ph',
  'wind_speed',
])
const EXTERNAL_METRIC_SET = new Set(EXTERNAL_METRICS)
const CONTROLLED_METRIC_SET = new Set(CONTROLLED_METRICS)
const METRIC_UNITS = Object.freeze({
  temperature: '℃',
  humidity: '%',
  light: 'lx',
  oxygen: '%',
  co2: 'ppm',
  pressure: 'kPa',
  ph: '',
  wind_speed: 'm/s',
  rainfall: 'mm',
})

const PHYSICAL_RANGES = Object.freeze({
  temperature: Object.freeze([-90, 70]),
  humidity: Object.freeze([0, 100]),
  light: Object.freeze([0, 200000]),
  oxygen: Object.freeze([0, 100]),
  co2: Object.freeze([0, 10000]),
  pressure: Object.freeze([50, 120]),
  ph: Object.freeze([0, 14]),
  wind_speed: Object.freeze([0, 80]),
  rainfall: Object.freeze([0, 100000]),
})

// 外部环境在季节基准上的噪声幅度（均匀分布，±幅度）。
const EXTERNAL_NOISE = Object.freeze({
  temperature: 1.5,
  wind_speed: 0.6,
  pressure: 0.4,
  oxygen: 0.1,
  co2: 12,
  ph: 0.12,
})

// 受控环境缺少阈值/作物范围时的默认目标（center 为中心，half 为半宽）。
const CONTROLLED_DEFAULTS = Object.freeze({
  temperature: Object.freeze({ center: 22, half: 5 }),
  humidity: Object.freeze({ center: 65, half: 10 }),
  light: Object.freeze({ center: 20000, half: 5000 }),
  oxygen: Object.freeze({ center: 20.9, half: 0.3 }),
  co2: Object.freeze({ center: 600, half: 150 }),
  pressure: Object.freeze({ center: 101, half: 2 }),
  ph: Object.freeze({ center: 6.5, half: 0.5 }),
  wind_speed: Object.freeze({ center: 1.5, half: 0.4 }),
})
// 受控环境噪声幅度 = 目标半宽 × 1.1，使默认阈值下也存在小概率越界，
// 从而可以触发受控指标的阈值预警（设计未给出阈值预警的触发频率）。
const CONTROLLED_NOISE_FACTOR = 1.1

const DEFAULT_CONSECUTIVE_DAYS = 3
const DEFAULT_YIELD_CONFIG = Object.freeze({
  handledLossMinPct: 10,
  handledLossMaxPct: 30,
  unhandledLossMinPct: 50,
  unhandledLossMaxPct: 70,
  yieldFluctuationPct: 10,
})
const DEFAULT_AUTO_HANDLING_PROBABILITY_PCT = 50
// 设计 6.5 未定义阈值预警的严重度分级，此处给中性默认值，调用方可覆盖。
const THRESHOLD_WARNING_DEFAULT_SEVERITY = 'medium'

const METRIC_KEY_FIELDS = [
  'metricKey',
  'metric_key',
  'conditionKey',
  'condition_key',
  'metric',
  'key',
]
const THRESHOLD_LOWER_FIELDS = [
  'lower',
  'lowerLimit',
  'lower_limit',
  'lowerValue',
  'lower_value',
  'lowerLimitValue',
  'min',
  'minimum',
]
const THRESHOLD_UPPER_FIELDS = [
  'upper',
  'upperLimit',
  'upper_limit',
  'upperValue',
  'upper_value',
  'upperLimitValue',
  'max',
  'maximum',
]
const CROP_LOWER_FIELDS = [
  'minValue',
  'min_value',
  'min',
  'lowerValue',
  'lower_value',
  'lower',
  'minimum',
]
const CROP_UPPER_FIELDS = [
  'maxValue',
  'max_value',
  'max',
  'upperValue',
  'upper_value',
  'upper',
  'maximum',
]
const ALERT_ENABLED_FIELDS = [
  'alertEnabled',
  'alert_enabled',
  'isAlertEnabled',
  'is_alert_enabled',
  'warningEnabled',
  'warning_enabled',
]
const AFFECTS_YIELD_FIELDS = ['affectsYield', 'affects_yield']

const DAY_DATE_FIELDS = [
  'date',
  'simDate',
  'sim_date',
  'currentDate',
  'current_date',
  'targetDate',
  'target_date',
  'day',
]
const DAY_CONTAINER_FIELDS = ['metrics', 'observations', 'values', 'data']

const SEASON_TEMPERATURE_FIELDS = ['avg_temperature', 'avgTemperature', 'temperature', 'temp']
const SEASON_RAINFALL_FIELDS = [
  'precipitation',
  'avg_precipitation',
  'avgPrecipitation',
  'rainfall',
  'precip',
]
const SEASON_WIND_FIELDS = ['avg_wind_speed', 'avgWindSpeed', 'windSpeed', 'wind_speed', 'wind']
const SEASON_PRESSURE_FIELDS = ['pressure_avg', 'pressureAvg', 'pressure', 'avg_pressure']
const SEASON_OXYGEN_FIELDS = ['oxygen_pct', 'oxygenPct', 'oxygen', 'o2', 'o2_pct', 'O2_pct']
const SEASON_CO2_FIELDS = ['co2_ppm', 'co2Ppm', 'co2', 'CO2']
const SEASON_PH_FIELDS = ['ph', 'pH']

const HAZARD_FIELD_ALIASES = Object.freeze({
  typhoon: Object.freeze(['typhoon_pct', 'typhoonPct', 'typhoon', 'typhoonProbabilityPct']),
  drought: Object.freeze(['drought_pct', 'droughtPct', 'drought', 'droughtProbabilityPct']),
  heavy_rain: Object.freeze([
    'heavy_rain_pct',
    'heavyRainPct',
    'heavyRain',
    'heavy_rain',
    'heavyRainProbabilityPct',
  ]),
  heavy_snow: Object.freeze([
    'heavy_snow_pct',
    'heavySnowPct',
    'heavySnow',
    'heavy_snow',
    'heavySnowProbabilityPct',
  ]),
  sandstorm: Object.freeze(['sandstorm_pct', 'sandstormPct', 'sandstorm']),
  haze: Object.freeze(['haze_pct', 'hazePct', 'haze']),
})
const HAZARD_CONTAINER_FIELDS = [
  'hazards',
  'hazardProfile',
  'hazard_profile',
  'hazardProfiles',
  'hazard_profiles',
  'hazard',
]

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function isObject(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  )
}

function firstDefined(source, fields) {
  if (!isObject(source)) return undefined
  for (const field of fields) {
    const value = source[field]
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : null
}

function firstFiniteNumber(source, fields) {
  if (!isObject(source)) return null
  for (const field of fields) {
    const number = toFiniteNumber(source[field])
    if (number !== null) return number
  }
  return null
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function round2(value) {
  const rounded = Math.round((Number(value) + Number.EPSILON) * 100) / 100
  return Object.is(rounded, -0) ? 0 : rounded
}

function parseBooleanFlag(value) {
  if (value === true || value === 1) return true
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    return normalized === '1' || normalized === 'true' || normalized === 'yes'
  }
  return false
}

// ---------------------------------------------------------------------------
// 日期工具
// ---------------------------------------------------------------------------

function padNumber(value, length = 2) {
  return String(value).padStart(length, '0')
}

function formatDateParts(year, month, day) {
  return `${padNumber(year, 4)}-${padNumber(month)}-${padNumber(day)}`
}

function isValidDateParts(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

function toDateOnly(value, label = 'date') {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new TypeError(`${label} 不是有效日期`)
    // 设计统一使用 UTC+08:00，Date 对象按北京时间取日期。
    const shifted = new Date(value.getTime() + 8 * 60 * 60 * 1000)
    return formatDateParts(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth() + 1,
      shifted.getUTCDate(),
    )
  }
  if (typeof value === 'string') {
    const text = value.trim()
    const match = DATE_ONLY_PATTERN.exec(text.slice(0, 10))
    if (match && (text.length === 10 || text[10] === 'T' || text[10] === ' ')) {
      const year = Number(match[1])
      const month = Number(match[2])
      const day = Number(match[3])
      if (!isValidDateParts(year, month, day)) throw new TypeError(`${label} 不是有效日期: ${value}`)
      return text.slice(0, 10)
    }
  }
  throw new TypeError(`${label} 必须为 YYYY-MM-DD 格式日期`)
}

function addDays(value, amount) {
  const days = Number(amount)
  if (!Number.isInteger(days)) throw new TypeError('addDays 的 amount 必须为整数')
  const date = toDateOnly(value, 'date')
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  const shifted = new Date(Date.UTC(year, month - 1, day + days))
  return formatDateParts(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  )
}

function daysBetween(startDate, endDate) {
  const start = toDateOnly(startDate, 'startDate')
  const end = toDateOnly(endDate, 'endDate')
  const startUtc = Date.UTC(
    Number(start.slice(0, 4)),
    Number(start.slice(5, 7)) - 1,
    Number(start.slice(8, 10)),
  )
  const endUtc = Date.UTC(
    Number(end.slice(0, 4)),
    Number(end.slice(5, 7)) - 1,
    Number(end.slice(8, 10)),
  )
  return Math.round((endUtc - startUtc) / 86400000)
}

function lastDayOfMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

// ---------------------------------------------------------------------------
// 随机数派生
// ---------------------------------------------------------------------------

function normalizeSeed(seed) {
  if (seed === undefined || seed === null || seed === '') {
    throw new TypeError('seed 不能为空')
  }
  if (typeof seed === 'string') return seed
  if (typeof seed === 'number') {
    if (!Number.isFinite(seed)) throw new TypeError('seed 必须为有限数值或字符串')
    return String(seed)
  }
  if (typeof seed === 'bigint') return seed.toString()
  throw new TypeError('seed 必须为字符串或数字')
}

function flattenRngParts(parts) {
  const flattened = []
  for (const part of parts) {
    if (Array.isArray(part)) {
      flattened.push(...flattenRngParts(part))
    } else {
      flattened.push(part)
    }
  }
  return flattened
}

function canonicalRngPart(value) {
  if (value === undefined || value === null) return ''
  if (value instanceof Date) return toDateOnly(value, 'rng part')
  const type = typeof value
  if (type === 'string') return value
  if (type === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('RNG 派生参数不支持 NaN/Infinity')
    return String(value)
  }
  if (type === 'bigint') return value.toString()
  if (type === 'boolean') return value ? 'true' : 'false'
  throw new TypeError('RNG 派生参数仅支持 string/number/boolean/Date/null')
}

function serializeRngParts(parts) {
  return parts
    .map((part) => {
      const text = canonicalRngPart(part)
      return `${Buffer.byteLength(text, 'utf8')}:${text}`
    })
    .join('|')
}

/**
 * 由 seed 与若干业务维度派生无符号 32 位整数。
 * HMAC-SHA256(key = seed, message = 带长度前缀的 parts)，取摘要前 4 字节。
 * 支持直接传数组维度：deriveUint32(seed, ['purpose', farmId, ...])。
 */
function deriveUint32(seed, ...parts) {
  const seedText = normalizeSeed(seed)
  const flattened = flattenRngParts(parts)
  if (flattened.length === 0) throw new TypeError('RNG 派生至少需要一个维度字段')
  const digest = crypto
    .createHmac('sha256', seedText)
    .update(serializeRngParts(flattened))
    .digest()
  return digest.readUInt32BE(0)
}

/**
 * 由 seed 派生的 [0, 1) 均匀分布浮点数。
 */
function deriveUnit(seed, ...parts) {
  return deriveUint32(seed, ...parts) / 0x100000000
}

/**
 * 便捷 RNG 工厂：createRng(seed).unit('purpose', ...)。
 */
function createRng(seed) {
  normalizeSeed(seed)
  return {
    seed,
    uint32: (...parts) => deriveUint32(seed, ...parts),
    unit: (...parts) => deriveUnit(seed, ...parts),
  }
}

// ---------------------------------------------------------------------------
// 季节映射
// ---------------------------------------------------------------------------

function seasonOfMonth(month) {
  const value = Number(month)
  if (!Number.isInteger(value) || value < 1 || value > 12) {
    throw new RangeError('month 必须为 1-12 的整数')
  }
  if (value >= 3 && value <= 5) return 'spring'
  if (value >= 6 && value <= 8) return 'summer'
  if (value >= 9 && value <= 11) return 'autumn'
  return 'winter'
}

function seasonOfDate(value) {
  const date = toDateOnly(value)
  return seasonOfMonth(Number(date.slice(5, 7)))
}

function normalizeSeasonYear(value) {
  const year = Number(value)
  if (!Number.isInteger(year) || year < 1 || year > 9998) {
    throw new RangeError('季节年份必须为 1-9998 的整数')
  }
  return year
}

/**
 * 返回某季节-年份的起止日期（含首尾）。
 * 冬季从 seasonYear 年 12 月 1 日至次年 2 月末。
 */
function getSeasonWindow(season, seasonYear) {
  if (!SEASON_SET.has(season)) throw new TypeError(`未知季节: ${String(season)}`)
  const year = normalizeSeasonYear(seasonYear)
  const startMonth = { spring: 3, summer: 6, autumn: 9, winter: 12 }[season]
  const endMonth = { spring: 5, summer: 8, autumn: 11, winter: 2 }[season]
  const endYear = season === 'winter' ? year + 1 : year
  const startDate = formatDateParts(year, startMonth, 1)
  const endDate = formatDateParts(endYear, endMonth, lastDayOfMonth(endYear, endMonth))
  return {
    season,
    seasonYear: year,
    label: SEASON_LABELS[season],
    startDate,
    endDate,
    days: daysBetween(startDate, endDate) + 1,
  }
}

/**
 * 返回日期所属季节及其季节-年份（1、2 月属于上一年冬季）。
 */
function getSeasonOccurrence(value) {
  const date = toDateOnly(value)
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const season = seasonOfMonth(month)
  const seasonYear = season === 'winter' && (month === 1 || month === 2) ? year - 1 : year
  return {
    date,
    ...getSeasonWindow(season, seasonYear),
  }
}

// ---------------------------------------------------------------------------
// 气候快照与灾害概率
// ---------------------------------------------------------------------------

function collectSeasonRecords(container) {
  const records = {}
  if (Array.isArray(container)) {
    for (const row of container) {
      if (!isObject(row)) continue
      const season = row.season
      if (SEASON_SET.has(season)) records[season] = row
    }
    return records
  }
  if (isObject(container)) {
    for (const season of SEASONS) {
      const record = container[season]
      if (isObject(record)) records[season] = record
    }
  }
  return records
}

function firstNonEmptySeasonRecordMap(candidates) {
  for (const candidate of candidates) {
    const records = collectSeasonRecords(candidate)
    if (Object.keys(records).length > 0) return records
  }
  return {}
}

function extractSeasonRecordMap(snapshot) {
  if (!isObject(snapshot)) return {}
  const roots = []
  if (isObject(snapshot.climate)) roots.push(snapshot.climate)
  roots.push(snapshot)
  for (const root of roots) {
    if (!isObject(root)) continue
    const records = firstNonEmptySeasonRecordMap([
      root.seasons,
      root.seasonProfiles,
      root.season_profiles,
    ])
    if (Object.keys(records).length > 0) return records
    const topLevel = collectSeasonRecords(root)
    if (Object.keys(topLevel).length > 0) return topLevel
    if (SEASON_SET.has(root.season)) return { [root.season]: root }
  }
  return {}
}

function extractHazardRecordMap(snapshot) {
  if (!isObject(snapshot)) return {}
  const roots = []
  if (isObject(snapshot.climate)) roots.push(snapshot.climate)
  roots.push(snapshot)
  for (const root of roots) {
    if (!isObject(root)) continue
    const records = firstNonEmptySeasonRecordMap([
      root.hazards,
      root.hazardProfiles,
      root.hazard_profiles,
    ])
    if (Object.keys(records).length > 0) return records
  }
  return {}
}

function hazardSourcesFor(seasonRecord, hazardRecord) {
  const sources = []
  if (isObject(seasonRecord)) {
    for (const field of HAZARD_CONTAINER_FIELDS) {
      const candidate = seasonRecord[field]
      if (isObject(candidate)) sources.push(candidate)
    }
  }
  if (isObject(hazardRecord)) sources.push(hazardRecord)
  if (isObject(seasonRecord)) sources.push(seasonRecord)
  return sources
}

function extractHazardProbability(sources, hazardType) {
  const fields = HAZARD_FIELD_ALIASES[hazardType]
  for (const source of sources) {
    const value = toFiniteNumber(firstDefined(source, fields))
    if (value !== null) return clamp(value, 0, 100)
  }
  return 0
}

function extractNormalizedPressure(record) {
  const raw = firstFiniteNumber(record, SEASON_PRESSURE_FIELDS)
  if (raw === null) return null
  const unitText = firstDefined(record, ['pressure_unit', 'pressureUnit'])
  if (unitText !== undefined && /hpa/i.test(String(unitText))) return raw / 10
  // 源文档为 hPa、设计统一 kPa；超过 200 视为 hPa。
  return raw > 200 ? raw / 10 : raw
}

/**
 * 将气候快照归一化为按季节索引的结构：
 * { spring: { season, temperature, rainfall, windSpeed, pressure, oxygen, co2, ph,
 *             hazards: { typhoon, drought, heavy_rain, heavy_snow, sandstorm, haze } }, ... }
 *
 * 接受的输入形态：
 * 1) { seasons: { spring: { avgTemperature, precipitation, avgWindSpeed, pressure, oxygen, co2, ph,
 *                          hazards: { typhoon, ... } }, ... } }
 * 2) { seasons: [{ season: 'spring', avg_temperature, precipitation, pressure_avg, ...,
 *                  typhoon_pct, ... }, ...] }
 * 3) { seasonProfiles: [...], hazardProfiles: [...] }（数据库行形态）
 * 4) 顶层 { spring: {...}, summer: {...}, ... }
 * 5) 单个季节对象 { season: 'summer', ... }
 * 缺失的季节不会出现在返回值中。
 */
function normalizeClimateSnapshot(snapshot) {
  if (!isObject(snapshot)) throw new TypeError('climateSnapshot 必须为对象')
  const seasonRecords = extractSeasonRecordMap(snapshot)
  const hazardRecords = extractHazardRecordMap(snapshot)
  const normalized = {}
  for (const season of SEASONS) {
    const record = seasonRecords[season]
    if (!isObject(record)) continue
    const sources = hazardSourcesFor(record, hazardRecords[season])
    const hazards = {}
    for (const hazardType of HAZARD_TYPES) {
      hazards[hazardType] = round2(extractHazardProbability(sources, hazardType))
    }
    normalized[season] = {
      season,
      temperature: firstFiniteNumber(record, SEASON_TEMPERATURE_FIELDS),
      rainfall: firstFiniteNumber(record, SEASON_RAINFALL_FIELDS),
      windSpeed: firstFiniteNumber(record, SEASON_WIND_FIELDS),
      pressure: extractNormalizedPressure(record),
      oxygen: firstFiniteNumber(record, SEASON_OXYGEN_FIELDS),
      co2: firstFiniteNumber(record, SEASON_CO2_FIELDS),
      ph: firstFiniteNumber(record, SEASON_PH_FIELDS),
      hazards,
    }
  }
  if (Object.keys(normalized).length === 0) {
    throw new TypeError('climateSnapshot 无法解析出四季数据')
  }
  return normalized
}

function requireSeasonClimateProfile(climate, season) {
  const profile = climate[season]
  if (!profile) throw new Error(`climateSnapshot 缺少 ${season} 季数据`)
  const required = ['temperature', 'windSpeed', 'pressure', 'oxygen', 'co2', 'ph']
  for (const field of required) {
    if (profile[field] === null || profile[field] === undefined) {
      throw new Error(`climateSnapshot.${season} 缺少 ${field}`)
    }
  }
  return profile
}

function computeAnnualRainfall(climate) {
  let total = 0
  for (const season of SEASONS) {
    const profile = climate[season]
    if (!profile || profile.rainfall === null || profile.rainfall === undefined) {
      throw new Error(`climateSnapshot 缺少 ${season} 季降水数据，无法计算年降水量`)
    }
    total += profile.rainfall
  }
  return total
}

/**
 * 自然灾害严重度：p>=60 high，p>=30 medium，其余 low。
 */
function hazardSeverity(probabilityPct) {
  const value = toFiniteNumber(probabilityPct)
  if (value === null) return null
  if (value >= HAZARD_SEVERITY_HIGH_MIN_PCT) return 'high'
  if (value >= HAZARD_SEVERITY_MEDIUM_MIN_PCT) return 'medium'
  return 'low'
}

// ---------------------------------------------------------------------------
// 自然灾害季节事件预采样
// ---------------------------------------------------------------------------

function seasonWindowForYear(season, seasonYear) {
  return getSeasonWindow(season, seasonYear)
}

/**
 * 对某“季节-年份”的六类灾害各抽样一次。
 * 干旱/台风等 p 是“该季至少一次”的概率；发生后在季节内均匀抽 event_date，
 * warning_date = event_date - 5 天。返回 6 条抽样（含 occurred=false 的未发生项）。
 */
function sampleSeasonHazards(options = {}) {
  const seed = normalizeSeed(options.seed)
  const season = options.season
  if (!SEASON_SET.has(season)) throw new TypeError(`未知季节: ${String(season)}`)
  const seasonYear = normalizeSeasonYear(
    firstDefined(options, ['seasonYear', 'season_year', 'year']),
  )
  const farmId = firstDefined(options, ['farmId', 'farm_id'])
  const farmIdPart = farmId === undefined ? '' : farmId
  const climateSnapshot = firstDefined(options, ['climateSnapshot', 'climate_snapshot', 'climate'])
  const climate = normalizeClimateSnapshot(climateSnapshot)
  if (!climate[season]) throw new Error(`climateSnapshot 缺少 ${season} 季数据`)
  const window = seasonWindowForYear(season, seasonYear)
  const probabilities = climate[season].hazards

  return HAZARD_TYPES.map((hazardType) => {
    const probabilityPct = round2(clamp(Number(probabilities[hazardType] || 0), 0, 100))
    const occurred =
      probabilityPct > 0 &&
      deriveUnit(seed, 'hazard-occurrence', farmIdPart, season, hazardType, seasonYear) * 100 <
        probabilityPct
    let eventDate = null
    let warningDate = null
    let severity = null
    if (occurred) {
      const draw = deriveUnit(
        seed,
        'hazard-event-date',
        farmIdPart,
        season,
        hazardType,
        seasonYear,
      )
      const offset = Math.min(window.days - 1, Math.floor(draw * window.days))
      eventDate = addDays(window.startDate, offset)
      warningDate = addDays(eventDate, -HAZARD_LEAD_DAYS)
      severity = hazardSeverity(probabilityPct)
    }
    return {
      farmId: farmId === undefined ? null : farmId,
      season,
      seasonYear,
      hazardType,
      probabilityPct,
      occurred,
      eventDate,
      warningDate,
      leadDays: occurred ? HAZARD_LEAD_DAYS : null,
      severity,
    }
  })
}

/**
 * 预采样某季节-年份的四季全部灾害（4 季 × 6 害 = 24 条抽样，含未发生项）。
 * year 表示季节-年份；其冬季为 year 年 12 月至 year+1 年 2 月。
 */
function sampleHazardEvents(options = {}) {
  const seed = normalizeSeed(options.seed)
  const seasonYear = normalizeSeasonYear(
    firstDefined(options, ['year', 'seasonYear', 'season_year']),
  )
  const farmId = firstDefined(options, ['farmId', 'farm_id'])
  const climateSnapshot = firstDefined(options, ['climateSnapshot', 'climate_snapshot', 'climate'])
  const climate = normalizeClimateSnapshot(climateSnapshot)
  const events = []
  for (const season of SEASONS) {
    if (!climate[season]) throw new Error(`climateSnapshot 缺少 ${season} 季数据`)
    events.push(
      ...sampleSeasonHazards({
        seed,
        farmId,
        season,
        seasonYear,
        climateSnapshot: climate,
      }),
    )
  }
  return events
}

/**
 * 预采样与日期范围相交的全部季节-年份的灾害事件（仍返回全部抽样，含未发生项）。
 * 便于启动运行时一次性缓存，例如 2027-01 开始的运行会包含 2026 年冬季。
 */
function sampleHazardEventsForRange(options = {}) {
  const seed = normalizeSeed(options.seed)
  const farmId = firstDefined(options, ['farmId', 'farm_id'])
  const climateSnapshot = firstDefined(options, ['climateSnapshot', 'climate_snapshot', 'climate'])
  const climate = normalizeClimateSnapshot(climateSnapshot)
  const startDate = toDateOnly(firstDefined(options, ['startDate', 'start_date']), 'startDate')
  const endDate = toDateOnly(firstDefined(options, ['endDate', 'end_date']), 'endDate')
  if (endDate < startDate) throw new RangeError('endDate 不能早于 startDate')
  const startYear = Number(startDate.slice(0, 4))
  const endYear = Number(endDate.slice(0, 4))
  const events = []
  for (let year = Math.max(1, startYear - 1); year <= endYear; year += 1) {
    for (const season of SEASONS) {
      const window = getSeasonWindow(season, year)
      if (window.endDate < startDate || window.startDate > endDate) continue
      if (!climate[season]) throw new Error(`climateSnapshot 缺少 ${season} 季数据`)
      events.push(
        ...sampleSeasonHazards({
          seed,
          farmId,
          season,
          seasonYear: year,
          climateSnapshot: climate,
        }),
      )
    }
  }
  return events
}

// ---------------------------------------------------------------------------
// 阈值、作物条件与观测归一化
// ---------------------------------------------------------------------------

function pickMetricKey(source) {
  if (!isObject(source)) return null
  const value = firstDefined(source, METRIC_KEY_FIELDS)
  if (typeof value !== 'string') return null
  const metric = value.trim()
  return metric === '' ? null : metric
}

function normalizeThresholds(input) {
  const result = new Map()
  const addEntry = (metricValue, raw) => {
    const metric = typeof metricValue === 'string' ? metricValue.trim() : pickMetricKey(raw)
    if (!metric) return
    let source = raw
    if (Array.isArray(raw)) source = { lower: raw[0], upper: raw[1] }
    if (!isObject(source)) return
    const lower = firstFiniteNumber(source, THRESHOLD_LOWER_FIELDS)
    const upper = firstFiniteNumber(source, THRESHOLD_UPPER_FIELDS)
    if (lower === null && upper === null) return
    const unitValue = firstDefined(source, ['unit', 'unitName', 'unit_name'])
    const sourceValue = firstDefined(source, ['source', 'thresholdSource', 'threshold_source'])
    const alertValue = firstDefined(source, ALERT_ENABLED_FIELDS)
    result.set(metric, {
      metric,
      lower,
      upper,
      unit: unitValue === undefined ? METRIC_UNITS[metric] || '' : String(unitValue),
      source: sourceValue === undefined ? null : String(sourceValue),
      alertEnabled: parseBooleanFlag(alertValue),
    })
  }

  if (Array.isArray(input)) {
    for (const row of input) {
      if (isObject(row)) addEntry(pickMetricKey(row), row)
    }
    return result
  }
  if (input instanceof Map) {
    for (const [key, value] of input) addEntry(key, value)
    return result
  }
  if (isObject(input)) {
    if (pickMetricKey(input) && firstFiniteNumber(input, THRESHOLD_LOWER_FIELDS.concat(THRESHOLD_UPPER_FIELDS)) !== null) {
      addEntry(pickMetricKey(input), input)
      return result
    }
    for (const [key, value] of Object.entries(input)) addEntry(key, value)
  }
  return result
}

function normalizeCropConditions(input) {
  const result = new Map()
  const addEntry = (metricValue, raw) => {
    const metric = typeof metricValue === 'string' ? metricValue.trim() : pickMetricKey(raw)
    if (!metric) return
    let source = raw
    if (Array.isArray(raw)) source = { minValue: raw[0], maxValue: raw[1] }
    if (!isObject(source)) return
    const lower = firstFiniteNumber(source, CROP_LOWER_FIELDS)
    const upper = firstFiniteNumber(source, CROP_UPPER_FIELDS)
    if (lower === null && upper === null) return
    result.set(metric, { metric, lower, upper })
  }

  if (Array.isArray(input)) {
    for (const row of input) {
      if (isObject(row)) addEntry(pickMetricKey(row), row)
    }
    return result
  }
  if (input instanceof Map) {
    for (const [key, value] of input) addEntry(key, value)
    return result
  }
  if (isObject(input)) {
    if (pickMetricKey(input) && firstFiniteNumber(input, CROP_LOWER_FIELDS.concat(CROP_UPPER_FIELDS)) !== null) {
      addEntry(pickMetricKey(input), input)
      return result
    }
    for (const [key, value] of Object.entries(input)) addEntry(key, value)
  }
  return result
}

function resolvePlantingMethod(options) {
  const region = isObject(options.region) ? options.region : null
  let method = firstDefined(options, ['method', 'plantingMethod', 'planting_method'])
  if (method === undefined && region) {
    method = firstDefined(region, ['plantingMethod', 'planting_method', 'method'])
  }
  if (typeof method !== 'string' || !METHOD_ENVIRONMENT_TYPE_SET.has(method)) {
    throw new TypeError(`不支持的种植方式: ${String(method)}`)
  }
  return method
}

// ---------------------------------------------------------------------------
// 环境观测生成
// ---------------------------------------------------------------------------

function resolveControlledBand(metric, thresholdBand, cropBand) {
  const fallback = CONTROLLED_DEFAULTS[metric]
  let thresholdLower = thresholdBand ? thresholdBand.lower : null
  let thresholdUpper = thresholdBand ? thresholdBand.upper : null
  let cropLower = cropBand ? cropBand.lower : null
  let cropUpper = cropBand ? cropBand.upper : null
  if (thresholdLower !== null && thresholdUpper !== null && thresholdUpper <= thresholdLower) {
    thresholdLower = null
    thresholdUpper = null
  }
  if (cropLower !== null && cropUpper !== null && cropUpper <= cropLower) {
    cropLower = null
    cropUpper = null
  }
  const hasThresholdBand =
    thresholdLower !== null && thresholdUpper !== null && thresholdUpper > thresholdLower
  const hasCropBand = cropLower !== null && cropUpper !== null && cropUpper > cropLower
  if (hasThresholdBand) {
    return {
      center: (thresholdLower + thresholdUpper) / 2,
      half: (thresholdUpper - thresholdLower) / 2,
      source: 'threshold',
    }
  }
  if (hasCropBand) {
    return {
      center: (cropLower + cropUpper) / 2,
      half: (cropUpper - cropLower) / 2,
      source: 'crop',
    }
  }
  if (thresholdLower !== null) {
    return { center: thresholdLower + fallback.half, half: fallback.half, source: 'threshold' }
  }
  if (thresholdUpper !== null) {
    return { center: thresholdUpper - fallback.half, half: fallback.half, source: 'threshold' }
  }
  if (cropLower !== null) {
    return { center: cropLower + fallback.half, half: fallback.half, source: 'crop' }
  }
  if (cropUpper !== null) {
    return { center: cropUpper - fallback.half, half: fallback.half, source: 'crop' }
  }
  return { center: fallback.center, half: fallback.half, source: 'default' }
}

/**
 * 生成某区域某模拟日的环境观测。
 *
 * 外部方式（open_field / protected_cultivation）：
 *   读取 climateSnapshot 当季基准（年降水量取四季合计）加种子噪声，
 *   只生成 temperature、wind_speed、pressure、oxygen、co2、ph、rainfall，
 *   不生成 humidity、light。
 * 受控方式（climate_controlled / hydroponics / aeroponics / substrate）：
 *   不读取城市气候；按阈值（优先）或作物范围的中值加种子噪声生成
 *   temperature、humidity、light、oxygen、co2、pressure、ph、wind_speed，
 *   不生成 rainfall。
 *
 * 入参日期可用 date，id 可用 regionId/batchId/farmId；method 可由 region.plantingMethod 提供。
 * 阈值行接受 simulation_config_metrics 形态（condition_key/lower_value/upper_value/
 * alert_enabled/source/unit）；作物条件接受 crop_conditions 形态（min_value/max_value）。
 *
 * 返回：{ date, season, seasonYear, method, environmentType, metrics: [{ key, value, unit }] }
 */
function generateEnvironmentObservations(options = {}) {
  const seed = normalizeSeed(options.seed)
  const date = toDateOnly(firstDefined(options, ['date', 'currentDate', 'current_date', 'simDate', 'sim_date']), 'date')
  const method = resolvePlantingMethod(options)
  const region = isObject(options.region) ? options.region : null
  const farmIdValue = firstDefined(options, ['farmId', 'farm_id'])
  const regionIdValue = firstDefined(options, ['regionId', 'region_id']) ?? (region ? region.id : undefined)
  const farmIdPart = farmIdValue === undefined ? '' : farmIdValue
  const regionIdPart = regionIdValue === undefined ? '' : regionIdValue
  const occurrence = getSeasonOccurrence(date)
  const environmentType = METHOD_ENVIRONMENT_TYPES[method]

  if (environmentType === 'external') {
    const climateSnapshot = firstDefined(options, ['climateSnapshot', 'climate_snapshot', 'climate'])
    const climate = normalizeClimateSnapshot(climateSnapshot)
    const profile = requireSeasonClimateProfile(climate, occurrence.season)
    const annualRainfall = computeAnnualRainfall(climate)
    const baseByMetric = {
      temperature: profile.temperature,
      wind_speed: profile.windSpeed,
      pressure: profile.pressure,
      oxygen: profile.oxygen,
      co2: profile.co2,
      ph: profile.ph,
    }
    const metrics = []
    for (const metric of EXTERNAL_METRICS) {
      if (metric === 'rainfall') {
        metrics.push({
          key: metric,
          value: round2(annualRainfall),
          unit: METRIC_UNITS[metric],
        })
        continue
      }
      const base = baseByMetric[metric]
      const amplitude = EXTERNAL_NOISE[metric]
      const draw = deriveUnit(
        seed,
        'environment',
        'external',
        farmIdPart,
        regionIdPart,
        date,
        metric,
      )
      const rawValue = base + (draw * 2 - 1) * amplitude
      const [minimum, maximum] = PHYSICAL_RANGES[metric]
      metrics.push({
        key: metric,
        value: round2(clamp(rawValue, minimum, maximum)),
        unit: METRIC_UNITS[metric],
      })
    }
    return {
      date,
      season: occurrence.season,
      seasonYear: occurrence.seasonYear,
      method,
      environmentType,
      metrics,
    }
  }

  const thresholds = normalizeThresholds(
    firstDefined(options, ['thresholds', 'configMetrics', 'config_metrics', 'metrics']),
  )
  const cropConditions = normalizeCropConditions(
    firstDefined(options, ['cropConditions', 'crop_conditions', 'conditions', 'cropRanges']),
  )
  const metrics = CONTROLLED_METRICS.map((metric) => {
    const band = resolveControlledBand(metric, thresholds.get(metric), cropConditions.get(metric))
    const draw = deriveUnit(
      seed,
      'environment',
      'controlled',
      farmIdPart,
      regionIdPart,
      date,
      metric,
    )
    const rawValue = band.center + (draw * 2 - 1) * band.half * CONTROLLED_NOISE_FACTOR
    const [minimum, maximum] = PHYSICAL_RANGES[metric]
    return {
      key: metric,
      value: round2(clamp(rawValue, minimum, maximum)),
      unit: METRIC_UNITS[metric],
    }
  })
  return {
    date,
    season: occurrence.season,
    seasonYear: occurrence.seasonYear,
    method,
    environmentType,
    metrics,
  }
}

// ---------------------------------------------------------------------------
// 观测历史归一化
// ---------------------------------------------------------------------------

function observationValue(raw) {
  if (isObject(raw)) {
    return toFiniteNumber(firstDefined(raw, ['value', 'metricValue', 'metric_value', 'val']))
  }
  return toFiniteNumber(raw)
}

function addObservationDay(history, dateValue, metricsSource) {
  if (dateValue === undefined || dateValue === null || metricsSource === undefined) return
  const date = toDateOnly(dateValue, 'observation date')
  let source = metricsSource
  if (isObject(source)) {
    const nested = firstDefined(source, DAY_CONTAINER_FIELDS)
    if (nested !== undefined) source = nested
  }
  if (!Array.isArray(source) && !isObject(source)) return
  let day = history.get(date)
  if (!day) {
    day = new Map()
    history.set(date, day)
  }
  if (Array.isArray(source)) {
    for (const item of source) {
      if (!isObject(item)) continue
      const metric = pickMetricKey(item)
      if (!metric || !METRIC_KEY_SET.has(metric)) continue
      const value = observationValue(item)
      if (value !== null) day.set(metric, value)
    }
    return
  }
  for (const [metric, raw] of Object.entries(source)) {
    if (!METRIC_KEY_SET.has(metric)) continue
    const value = observationValue(raw)
    if (value !== null) day.set(metric, value)
  }
}

function directMetricValues(dayObject) {
  const values = {}
  let hasValue = false
  for (const metric of METRIC_KEYS) {
    if (dayObject[metric] === undefined) continue
    const value = observationValue(dayObject[metric])
    if (value !== null) {
      values[metric] = value
      hasValue = true
    }
  }
  return hasValue ? values : null
}

/**
 * 将多种观测历史输入归一化为 Map<date, Map<metric, value>>。
 * 接受：
 * - generateEnvironmentObservations 返回对象组成的数组；
 * - { date: metrics } 映射；
 * - 平铺行数组/对象（date/sim_date + metric_key/metric + value）；
 * - 按日期键控的对象，值为指标对象或指标数组；
 * - Map<date, metrics>。
 */
function normalizeObservationHistory(input) {
  if (input === undefined || input === null) throw new TypeError('observations 不能为空')
  const history = new Map()

  const consumeItem = (item) => {
    if (!isObject(item)) return
    const dateValue = firstDefined(item, DAY_DATE_FIELDS)
    const container = firstDefined(item, DAY_CONTAINER_FIELDS)
    if (dateValue !== undefined && container !== undefined) {
      addObservationDay(history, dateValue, container)
      return
    }
    if (dateValue !== undefined) {
      const direct = directMetricValues(item)
      if (direct) {
        addObservationDay(history, dateValue, direct)
        return
      }
      const metric = pickMetricKey(item)
      if (metric) {
        const value = observationValue(item)
        if (value !== null) addObservationDay(history, dateValue, { [metric]: value })
      }
    }
  }

  if (Array.isArray(input)) {
    for (const item of input) consumeItem(item)
  } else if (input instanceof Map) {
    for (const [key, value] of input) {
      if (typeof key === 'string' && DATE_ONLY_PATTERN.test(key)) {
        addObservationDay(history, key, value)
      }
    }
  } else if (isObject(input)) {
    const dateKeys = Object.keys(input).filter((key) => DATE_ONLY_PATTERN.test(key))
    if (dateKeys.length > 0) {
      for (const dateKey of dateKeys) addObservationDay(history, dateKey, input[dateKey])
    } else {
      consumeItem(input)
    }
  }
  if (history.size === 0) throw new TypeError('observations 中未解析到有效观测')
  return history
}

// ---------------------------------------------------------------------------
// 阈值连续越限判定
// ---------------------------------------------------------------------------

function thresholdDirection(value, lower, upper) {
  if (upper !== null && upper !== undefined && value > upper) return 'high'
  if (lower !== null && lower !== undefined && value < lower) return 'low'
  return null
}

function countExceedanceStreak(history, targetDate, metric, direction, lower, upper) {
  let streak = 0
  let cursor = targetDate
  while (true) {
    const day = history.get(cursor)
    if (!day) break
    const value = day.get(metric)
    if (value === undefined) break
    if (thresholdDirection(value, lower, upper) !== direction) break
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

/**
 * 环境阈值连续越限判定。
 *
 * @param {object} options
 * @param {string} options.date                  判定日（缺省取观测中的最新日期）
 * @param {string} options.method                种植方式（或 region.plantingMethod）
 * @param {Array|object} options.observations    观测历史，见 normalizeObservationHistory 注释
 * @param {Array|object} options.thresholds      阈值行/映射（condition_key/lower_value/upper_value/alert_enabled/source/unit）
 * @param {number} [options.consecutiveDays=3]   连续天数 N
 * @returns {{ date: string, consecutiveDays: number, method: string,
 *             alerts: object[], checks: object[] }}
 *
 * 仅当某方向连续 N 天严格越限、且连续段首次达到 N 天时产生一条 alert。
 * 为判断“首次”，历史中应包含判定日及之前共 N+1 天；若只给 N 天，
 * 连续段第 N+1 天会被误判为新的连续段（调用方需自行用已生成预警兜底）。
 * 人工气候/无土只评估受控 8 项指标；外部方式只评估外部有数据的 7 项指标。
 */
function evaluateThresholdWarnings(options = {}) {
  const method = resolvePlantingMethod(options)
  const environmentType = METHOD_ENVIRONMENT_TYPES[method]
  const supportedMetrics = environmentType === 'controlled' ? CONTROLLED_METRIC_SET : EXTERNAL_METRIC_SET
  const region = isObject(options.region) ? options.region : null
  const thresholdsInput =
    firstDefined(options, ['thresholds', 'configMetrics', 'config_metrics']) ??
    (region
      ? firstDefined(region, ['thresholds', 'configMetrics', 'config_metrics'])
      : undefined)
  const thresholds = normalizeThresholds(thresholdsInput)
  const history = normalizeObservationHistory(
    firstDefined(options, ['observations', 'history']),
  )
  const consecutiveRaw = firstDefined(options, [
    'consecutiveDays',
    'consecutive_days',
    'envWarningConsecutiveDays',
    'env_warning_consecutive_days',
  ])
  const consecutiveDays =
    consecutiveRaw === undefined ? DEFAULT_CONSECUTIVE_DAYS : Number(consecutiveRaw)
  if (!Number.isInteger(consecutiveDays) || consecutiveDays < 1) {
    throw new RangeError('consecutiveDays 必须为正整数')
  }
  const requestedDate = firstDefined(options, [
    'date',
    'currentDate',
    'current_date',
    'targetDate',
    'target_date',
  ])
  const sortedDates = Array.from(history.keys()).sort()
  const targetDate =
    requestedDate === undefined ? sortedDates[sortedDates.length - 1] : toDateOnly(requestedDate, 'date')
  const targetDay = history.get(targetDate)
  const farmId = firstDefined(options, ['farmId', 'farm_id']) ?? (region ? region.farmId : undefined)
  const regionId =
    firstDefined(options, ['regionId', 'region_id']) ?? (region ? region.id : undefined)
  const batchId = firstDefined(options, ['batchId', 'batch_id'])

  const alerts = []
  const checks = []
  if (!targetDay) {
    return { date: targetDate, consecutiveDays, method, alerts, checks }
  }

  for (const [metric, threshold] of thresholds) {
    if (!supportedMetrics.has(metric)) continue
    if (threshold.lower === null && threshold.upper === null) continue
    if (
      threshold.lower !== null &&
      threshold.upper !== null &&
      threshold.lower >= threshold.upper
    ) {
      continue
    }
    const value = targetDay.get(metric)
    if (value === undefined) continue
    const direction = thresholdDirection(value, threshold.lower, threshold.upper)
    const streakDays =
      direction === null
        ? 0
        : countExceedanceStreak(
            history,
            targetDate,
            metric,
            direction,
            threshold.lower,
            threshold.upper,
          )
    const exceeded = direction !== null && streakDays >= consecutiveDays
    const firstTrigger =
      exceeded && streakDays === consecutiveDays && threshold.alertEnabled === true
    checks.push({
      metric,
      alertEnabled: threshold.alertEnabled,
      value,
      direction,
      streakDays,
      exceeded,
      firstTrigger,
      lower: threshold.lower,
      upper: threshold.upper,
      unit: threshold.unit,
    })
    if (!firstTrigger) continue
    alerts.push({
      warningType: 'environment_threshold',
      farmId: farmId === undefined ? null : farmId,
      regionId: regionId === undefined ? null : regionId,
      batchId: batchId === undefined ? null : batchId,
      metric,
      direction,
      firstTrigger: true,
      severity: THRESHOLD_WARNING_DEFAULT_SEVERITY,
      triggerValue: value,
      eventDate: targetDate,
      warningDate: targetDate,
      leadDays: 0,
      unit: threshold.unit,
      thresholdSnapshot: {
        lower: threshold.lower,
        upper: threshold.upper,
        unit: threshold.unit,
        consecutiveDays,
        source: threshold.source,
      },
      streakDays,
    })
  }
  return { date: targetDate, consecutiveDays, method, alerts, checks }
}

// ---------------------------------------------------------------------------
// 自然灾害预警判定
// ---------------------------------------------------------------------------

/**
 * 在 warningDate 当天，为已采样的灾害事件筛选应预警的 run_batches。
 *
 * @param {object} options
 * @param {Array} options.events          sampleHazardEvents / sampleSeasonHazards 的结果
 * @param {Array} options.runBatches      运行批次快照（batchId、regionId、plantingDate、expectedHarvestDate、
 *                                        plantingMethod、growthStatus、area 等；支持 snake_case）
 * @param {string} options.warningDate    当前预警日
 * @param {string} options.baseDate       运行基准日（warningDate < baseDate 不预警）
 * @returns {object[]} 预警对象（含 severity、leadDays=5 等）
 *
 * 规则：仅未收割（growthStatus !== 'harvested'）、种植方式为露天或设施、
 * 且 eventDate 落在 [plantingDate, expectedHarvestDate]（含端点）的批次。
 * 人工气候/无土不预警。只处理 warningDate === 当前日的已发生事件。
 */
function evaluateNaturalHazardWarnings(options = {}) {
  const warningDateRaw = firstDefined(options, [
    'warningDate',
    'warning_date',
    'date',
    'currentDate',
    'current_date',
  ])
  if (warningDateRaw === undefined) throw new TypeError('warningDate 不能为空')
  const warningDate = toDateOnly(warningDateRaw, 'warningDate')
  const baseDateRaw = firstDefined(options, ['baseDate', 'base_date'])
  if (baseDateRaw === undefined) throw new TypeError('baseDate 不能为空')
  const baseDate = toDateOnly(baseDateRaw, 'baseDate')
  if (warningDate < baseDate) return []

  const eventsInput = firstDefined(options, ['events', 'hazardEvents', 'hazard_events'])
  const batchesInput = firstDefined(options, ['runBatches', 'run_batches', 'batches'])
  const events = Array.isArray(eventsInput) ? eventsInput : []
  const batches = Array.isArray(batchesInput) ? batchesInput : []
  if (events.length === 0 || batches.length === 0) return []
  const farmIdOption = firstDefined(options, ['farmId', 'farm_id'])

  const candidateEvents = []
  for (const event of events) {
    if (!isObject(event)) continue
    const occurredRaw = firstDefined(event, ['occurred', 'isOccurred', 'is_occurred', 'happened'])
    const eventDateRaw = firstDefined(event, ['eventDate', 'event_date'])
    const occurred =
      occurredRaw === undefined ? eventDateRaw !== undefined : parseBooleanFlag(occurredRaw)
    if (!occurred || eventDateRaw === undefined) continue
    const eventDate = toDateOnly(eventDateRaw, 'eventDate')
    const eventWarningRaw = firstDefined(event, ['warningDate', 'warning_date'])
    const eventWarningDate =
      eventWarningRaw === undefined
        ? addDays(eventDate, -HAZARD_LEAD_DAYS)
        : toDateOnly(eventWarningRaw, 'warningDate')
    if (eventWarningDate !== warningDate) continue
    if (eventWarningDate < baseDate) continue
    const hazardRaw = firstDefined(event, ['hazardType', 'hazard_type', 'hazard'])
    if (!HAZARD_TYPES.includes(hazardRaw)) {
      throw new TypeError(`未知灾害类型: ${String(hazardRaw)}`)
    }
    const probabilityPct = toFiniteNumber(
      firstDefined(event, ['probabilityPct', 'probability_pct', 'probability', 'p']),
    )
    const severityRaw = firstDefined(event, ['severity'])
    let severity = null
    if (probabilityPct !== null) {
      severity = hazardSeverity(probabilityPct)
    } else if (severityRaw === 'low' || severityRaw === 'medium' || severityRaw === 'high') {
      severity = severityRaw
    } else {
      severity = 'low'
    }
    const seasonRaw = firstDefined(event, ['season'])
    const seasonYearRaw = firstDefined(event, ['seasonYear', 'season_year'])
    candidateEvents.push({
      farmId: firstDefined(event, ['farmId', 'farm_id']) ?? farmIdOption ?? null,
      season: typeof seasonRaw === 'string' ? seasonRaw : null,
      seasonYear: toFiniteNumber(seasonYearRaw),
      hazardType: hazardRaw,
      probabilityPct: probabilityPct === null ? null : round2(probabilityPct),
      severity,
      eventDate,
      warningDate: eventWarningDate,
    })
  }
  if (candidateEvents.length === 0) return []

  const warnings = []
  for (const batch of batches) {
    if (!isObject(batch)) continue
    const region = isObject(batch.region) ? batch.region : null
    const batchId = firstDefined(batch, ['batchId', 'batch_id', 'plantingBatchId', 'planting_batch_id'])
    if (batchId === undefined) {
      throw new TypeError('runBatch 缺少 batchId，无法生成自然灾害预警')
    }
    const regionId =
      firstDefined(batch, ['regionId', 'region_id']) ?? (region ? region.id : undefined) ?? null
    const growthStatus = firstDefined(batch, ['growthStatus', 'growth_status', 'status']) ?? null
    const harvestedFlag = parseBooleanFlag(
      firstDefined(batch, ['harvested', 'isHarvested', 'is_harvested']),
    )
    if (growthStatus === 'harvested' || harvestedFlag) continue
    let method = firstDefined(batch, ['plantingMethod', 'planting_method', 'method'])
    if (method === undefined && region) {
      method = firstDefined(region, ['plantingMethod', 'planting_method', 'method'])
    }
    if (typeof method !== 'string' || !METHOD_ENVIRONMENT_TYPE_SET.has(method)) {
      throw new TypeError(`runBatch(${batchId}) 缺少有效种植方式: ${String(method)}`)
    }
    if (!NATURAL_HAZARD_METHOD_SET.has(method)) continue
    const plantingDateRaw = firstDefined(batch, ['plantingDate', 'planting_date'])
    const expectedHarvestRaw = firstDefined(batch, [
      'expectedHarvestDate',
      'expected_harvest_date',
    ])
    if (plantingDateRaw === undefined || expectedHarvestRaw === undefined) {
      throw new TypeError(`runBatch(${batchId}) 缺少 plantingDate 或 expectedHarvestDate`)
    }
    const plantingDate = toDateOnly(plantingDateRaw, 'plantingDate')
    const expectedHarvestDate = toDateOnly(expectedHarvestRaw, 'expectedHarvestDate')
    const area = toFiniteNumber(firstDefined(batch, ['area']))
    const batchFarmId = firstDefined(batch, ['farmId', 'farm_id']) ?? null
    for (const event of candidateEvents) {
      if (event.eventDate < plantingDate || event.eventDate > expectedHarvestDate) continue
      warnings.push({
        farmId: farmIdOption ?? batchFarmId ?? event.farmId,
        regionId,
        batchId,
        area,
        growthStatus,
        plantingMethod: method,
        warningType: 'natural_hazard',
        hazardType: event.hazardType,
        season: event.season,
        seasonYear: event.seasonYear,
        probabilityPct: event.probabilityPct,
        severity: event.severity,
        eventDate: event.eventDate,
        warningDate: event.warningDate,
        leadDays: HAZARD_LEAD_DAYS,
      })
    }
  }
  return warnings
}

// ---------------------------------------------------------------------------
// 产量计算
// ---------------------------------------------------------------------------

function parsePercentage(value, fallback, label) {
  if (value === undefined || value === null || value === '') return fallback
  const number = toFiniteNumber(value)
  if (number === null || number < 0 || number > 100) {
    throw new RangeError(`${label} 必须在 0-100 之间`)
  }
  return number
}

function readYieldConfig(options) {
  const config = isObject(options.config) ? options.config : {}
  const readConfigNumber = (fields, fallback, label) => {
    let raw = firstDefined(config, fields)
    if (raw === undefined) raw = firstDefined(options, fields)
    return parsePercentage(raw, fallback, label)
  }
  const handledMinPct = readConfigNumber(
    ['handledLossMinPct', 'handled_loss_min_pct', 'handledLossMin', 'handledMinPct'],
    DEFAULT_YIELD_CONFIG.handledLossMinPct,
    '已处理减产下限',
  )
  const handledMaxPct = readConfigNumber(
    ['handledLossMaxPct', 'handled_loss_max_pct', 'handledLossMax', 'handledMaxPct'],
    DEFAULT_YIELD_CONFIG.handledLossMaxPct,
    '已处理减产上限',
  )
  if (handledMinPct > handledMaxPct) throw new RangeError('已处理减产下限不能大于上限')
  const minPct = readConfigNumber(
    ['unhandledLossMinPct', 'unhandled_loss_min_pct', 'unhandledLossMin', 'lossMinPct'],
    DEFAULT_YIELD_CONFIG.unhandledLossMinPct,
    '未处理减产下限',
  )
  const maxPct = readConfigNumber(
    ['unhandledLossMaxPct', 'unhandled_loss_max_pct', 'unhandledLossMax', 'lossMaxPct'],
    DEFAULT_YIELD_CONFIG.unhandledLossMaxPct,
    '未处理减产上限',
  )
  if (minPct > maxPct) throw new RangeError('未处理减产下限不能大于上限')
  const fluctuationPct = readConfigNumber(
    ['yieldFluctuationPct', 'yield_fluctuation_pct', 'fluctuationPct', 'fluctuation_pct'],
    DEFAULT_YIELD_CONFIG.yieldFluctuationPct,
    '产量浮动百分比',
  )
  return { handledMinPct, handledMaxPct, minPct, maxPct, fluctuationPct }
}

function warningRngKey(warning, batchId) {
  const warningId = firstDefined(warning, ['warningId', 'warning_id', 'id'])
  if (warningId !== undefined) return `id:${String(warningId)}`
  const fingerprint = [
    firstDefined(warning, ['warningType', 'warning_type', 'type']) ?? '',
    firstDefined(warning, ['hazardType', 'hazard_type', 'hazard']) ?? '',
    firstDefined(warning, ['metric', 'metricKey', 'metric_key']) ?? '',
    firstDefined(warning, ['direction']) ?? '',
    firstDefined(warning, ['eventDate', 'event_date', 'warningDate', 'warning_date']) ?? '',
    batchId === undefined ? '' : batchId,
  ].join('~')
  return `fp:${fingerprint}`
}

/**
 * 计算单批次模拟产量。
 *
 * 规则（设计 6.6）：
 * - expectedYield = round2(expectedYieldPerMu × area)；
 * - 存在 status=unhandled 且 affectsYield=1 的预警时：为每条预警按 seed 在
 *   [minPct, maxPct] 内派生一个减产率，取最大值（不叠加、不累乘），
 *   adjustedYield = round2(expectedYield × (1 - lossRate/100))；
 * - 否则按 ±yieldFluctuationPct 派生浮动：adjustedYield = expectedYield × (1 + delta/100)，
 *   lossRate = -delta（gain 时为负）。
 * - pending 预警不计入；运行结束时应先 finalizePendingWarnings 把 pending 转 unhandled。
 * - 只处理属于本批次（warning.batchId 与 batchId 一致，或无 batchId）的预警。
 *
 * @param {object} options
 * @param {number|string} options.seed
 * @param {number} options.expectedYieldPerMu  预计亩产（kg/亩）
 * @param {number} options.area                面积（亩）
 * @param {Array} [options.warnings=[]]        本批次预警
 * @param {object} [options.config]            未处理减产区间/浮动百分比配置
 * @returns {{ expectedYieldPerMu: number, area: number, expectedYield: number,
 *             adjustedYield: number, lossRate: number,
 *             mode: 'handled_loss'|'unhandled_loss'|'fluctuation',
 *             unhandledWarningCount: number, handledYieldWarningCount: number,
 *             unhandledYieldWarningCount: number }}
 */
function computeBatchYield(options = {}) {
  const seed = normalizeSeed(options.seed)
  const batch = isObject(options.batch) ? options.batch : null
  const batchId = firstDefined(options, ['batchId', 'batch_id']) ?? (batch ? firstDefined(batch, ['id', 'batchId', 'batch_id']) : undefined)
  const farmId = firstDefined(options, ['farmId', 'farm_id']) ?? (batch ? firstDefined(batch, ['farmId', 'farm_id']) : undefined)
  const regionId = firstDefined(options, ['regionId', 'region_id']) ?? (batch ? firstDefined(batch, ['regionId', 'region_id']) : undefined)
  const perMuRaw =
    firstDefined(options, ['expectedYieldPerMu', 'expected_yield_per_mu']) ??
    (batch ? firstDefined(batch, ['expectedYieldPerMu', 'expected_yield_per_mu']) : undefined)
  const areaRaw = firstDefined(options, ['area']) ?? (batch ? firstDefined(batch, ['area']) : undefined)
  const expectedYieldRaw = firstDefined(options, ['expectedYield', 'expected_yield'])
  const perMu = toFiniteNumber(perMuRaw)
  const area = toFiniteNumber(areaRaw)

  let expectedYield
  if (perMu !== null && area !== null) {
    if (perMu < 0) throw new RangeError('expectedYieldPerMu 不能为负数')
    if (area <= 0) throw new RangeError('area 必须大于 0')
    expectedYield = round2(perMu * area)
  } else if (expectedYieldRaw !== undefined) {
    expectedYield = toFiniteNumber(expectedYieldRaw)
    if (expectedYield === null || expectedYield < 0) {
      throw new RangeError('expectedYield 必须为非负数值')
    }
    expectedYield = round2(expectedYield)
  } else {
    throw new TypeError('缺少 expectedYieldPerMu/area 或 expectedYield')
  }

  const config = readYieldConfig(options)
  const warnings = Array.isArray(options.warnings) ? options.warnings : []
  let unhandledWarningCount = 0
  let handledYieldWarningCount = 0
  let unhandledYieldWarningCount = 0
  const qualifying = []
  for (const warning of warnings) {
    if (!isObject(warning)) continue
    const warningBatchId = firstDefined(warning, ['batchId', 'batch_id'])
    if (
      batchId !== undefined &&
      warningBatchId !== undefined &&
      String(warningBatchId) !== String(batchId)
    ) {
      continue
    }
    const status = String(warning.status)
    if (status === 'unhandled') unhandledWarningCount += 1
    if (
      (status === 'handled' || status === 'unhandled') &&
      parseBooleanFlag(firstDefined(warning, AFFECTS_YIELD_FIELDS))
    ) {
      qualifying.push(warning)
      if (status === 'handled') handledYieldWarningCount += 1
      else unhandledYieldWarningCount += 1
    }
  }

  const farmIdPart = farmId === undefined ? '' : farmId
  const regionIdPart = regionId === undefined ? '' : regionId
  const batchIdPart = batchId === undefined ? '' : batchId

  if (qualifying.length > 0) {
    let maxLoss = 0
    for (const warning of qualifying) {
      const identity = warningRngKey(warning, batchId)
      const draw = deriveUnit(
        seed,
        'yield-loss',
        farmIdPart,
        regionIdPart,
        batchIdPart,
        identity,
        firstDefined(warning, ['metric', 'metricKey', 'metric_key']) ?? '',
        firstDefined(warning, ['hazardType', 'hazard_type', 'hazard']) ?? '',
        firstDefined(warning, ['eventDate', 'event_date', 'warningDate', 'warning_date']) ?? '',
      )
      const handled = String(warning.status) === 'handled'
      const minPct = handled ? config.handledMinPct : config.minPct
      const maxPct = handled ? config.handledMaxPct : config.maxPct
      const loss = minPct + draw * (maxPct - minPct)
      if (loss > maxLoss) maxLoss = loss
    }
    const lossRate = round2(maxLoss)
    return {
      expectedYieldPerMu: perMu === null ? null : perMu,
      area: area === null ? null : area,
      expectedYield,
      adjustedYield: round2(expectedYield * (1 - lossRate / 100)),
      lossRate,
      mode: unhandledYieldWarningCount > 0 ? 'unhandled_loss' : 'handled_loss',
      unhandledWarningCount,
      handledYieldWarningCount,
      unhandledYieldWarningCount,
      yieldWarningCount: qualifying.length,
    }
  }

  const fluctuationDraw = deriveUnit(
    seed,
    'yield-fluctuation',
    farmIdPart,
    regionIdPart,
    batchIdPart,
  )
  const deltaPct = round2((fluctuationDraw * 2 - 1) * config.fluctuationPct)
  return {
    expectedYieldPerMu: perMu === null ? null : perMu,
    area: area === null ? null : area,
    expectedYield,
    adjustedYield: round2(expectedYield * (1 + deltaPct / 100)),
    lossRate: round2(-deltaPct),
    mode: 'fluctuation',
    unhandledWarningCount,
    handledYieldWarningCount,
    unhandledYieldWarningCount: 0,
    yieldWarningCount: 0,
  }
}

// ---------------------------------------------------------------------------
// 自动处理与运行结束辅助
// ---------------------------------------------------------------------------

/**
 * 新建预警时决定自动处理结果。
 * mode !== 'auto' 返回 'pending'；否则按 autoHandlingProbabilityPct 用 seed 派生
 * 决定 'handled' 或 'unhandled'。
 */
function decideAutoWarningStatus(options = {}) {
  const mode = firstDefined(options, ['mode', 'runMode', 'run_mode'])
  if (mode !== 'auto') return 'pending'
  const seed = normalizeSeed(options.seed)
  const probabilityPct = parsePercentage(
    firstDefined(options, ['autoHandlingProbabilityPct', 'auto_handling_probability_pct']),
    DEFAULT_AUTO_HANDLING_PROBABILITY_PCT,
    '自动处理概率',
  )
  if (probabilityPct <= 0) return 'unhandled'
  if (probabilityPct >= 100) return 'handled'
  const dateRaw = firstDefined(options, [
    'date',
    'currentDate',
    'current_date',
    'warningDate',
    'warning_date',
  ])
  if (dateRaw === undefined) throw new TypeError('date 不能为空')
  const date = toDateOnly(dateRaw, 'date')
  const farmId = firstDefined(options, ['farmId', 'farm_id'])
  const regionId = firstDefined(options, ['regionId', 'region_id'])
  const batchId = firstDefined(options, ['batchId', 'batch_id'])
  const warningType = firstDefined(options, ['warningType', 'warning_type']) ?? ''
  const hazardOrMetric =
    firstDefined(options, ['hazardType', 'hazard_type', 'metric', 'metricKey', 'metric_key']) ?? ''
  const warningId = firstDefined(options, ['warningId', 'warning_id', 'id']) ?? ''
  const draw = deriveUnit(
    seed,
    'auto-handling',
    farmId === undefined ? '' : farmId,
    regionId === undefined ? '' : regionId,
    batchId === undefined ? '' : batchId,
    date,
    warningType,
    hazardOrMetric,
    warningId,
  )
  return draw * 100 < probabilityPct ? 'handled' : 'unhandled'
}

/**
 * 运行结束：把 pending 预警转为 unhandled（handlingMode=auto，handlingAction 注明运行结束）。
 * 不修改原数组/原对象；已 handled/unhandled 的项原样返回。
 */
function finalizePendingWarnings(warnings, options = {}) {
  if (!Array.isArray(warnings)) throw new TypeError('warnings 必须为数组')
  const action =
    firstDefined(options, ['handlingAction', 'handling_action']) ??
    '运行结束：系统自动转为未处理'
  const handledAt = firstDefined(options, ['handledAt', 'handled_at']) ?? null
  const handledBy = firstDefined(options, ['handledBy', 'handled_by']) ?? null
  return warnings.map((warning) => {
    if (!isObject(warning) || warning.status !== 'pending') return warning
    const existingAction = firstDefined(warning, ['handlingAction', 'handling_action'])
    return {
      ...warning,
      status: 'unhandled',
      handlingMode: 'auto',
      handlingAction: existingAction ? `${existingAction}；${action}` : action,
      handledAt: firstDefined(warning, ['handledAt', 'handled_at']) ?? handledAt,
      handledBy: firstDefined(warning, ['handledBy', 'handled_by']) ?? handledBy,
    }
  })
}

function warningSuggestion({ warningType, hazardType, metric } = {}) {
  if (warningType === 'natural_hazard') {
    return HAZARD_SUGGESTIONS[hazardType] || '及时关注灾害预警，按照农场防灾预案采取防护措施。'
  }
  return (
    METRIC_SUGGESTIONS[metric] ||
    '检查环境调控与作物状态，按阈值要求采取相应措施。'
  )
}

module.exports = {
  ALGORITHM_VERSION,
  SEASONS,
  SEASON_LABELS,
  SEASON_MONTHS,
  HAZARD_TYPES,
  HAZARD_LABELS,
  HAZARD_SUGGESTIONS,
  METRIC_SUGGESTIONS,
  HAZARD_LEAD_DAYS,
  EXTERNAL_METHODS,
  CONTROLLED_METHODS,
  SOILLESS_METHODS,
  METRIC_KEYS,
  METRIC_UNITS,
  EXTERNAL_METRICS,
  CONTROLLED_METRICS,
  DEFAULT_CONSECUTIVE_DAYS,
  DEFAULT_YIELD_CONFIG,
  DEFAULT_AUTO_HANDLING_PROBABILITY_PCT,
  deriveUint32,
  deriveUnit,
  createRng,
  seasonOfMonth,
  seasonOfDate,
  getSeasonWindow,
  getSeasonOccurrence,
  normalizeClimateSnapshot,
  hazardSeverity,
  sampleSeasonHazards,
  sampleHazardEvents,
  sampleHazardEventsForRange,
  generateEnvironmentObservations,
  generateDayObservations: generateEnvironmentObservations,
  evaluateThresholdWarnings,
  evaluateNaturalHazardWarnings,
  evaluateHazardWarnings: evaluateNaturalHazardWarnings,
  computeBatchYield,
  calculateBatchYield: computeBatchYield,
  decideAutoWarningStatus,
  finalizePendingWarnings,
  warningSuggestion,
}

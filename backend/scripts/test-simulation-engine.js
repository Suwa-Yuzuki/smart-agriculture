'use strict'

/**
 * simulationEngine 纯逻辑自测脚本（无需数据库、无需安装依赖）。
 * 运行：node backend/scripts/test-simulation-engine.js
 */

const assert = require('node:assert/strict')
const path = require('node:path')

const engine = require(path.join(__dirname, '..', 'services', 'simulationEngine.js'))

const {
  ALGORITHM_VERSION,
  SEASONS,
  HAZARD_TYPES,
  EXTERNAL_METRICS,
  CONTROLLED_METRICS,
  METRIC_UNITS,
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
  evaluateThresholdWarnings,
  evaluateNaturalHazardWarnings,
  computeBatchYield,
  decideAutoWarningStatus,
  finalizePendingWarnings,
} = engine

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`PASS  ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL  ${name}`)
    console.error(error && error.stack ? error.stack : error)
  }
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function shiftDate(dateText, days) {
  const year = Number(dateText.slice(0, 4))
  const month = Number(dateText.slice(5, 7))
  const day = Number(dateText.slice(8, 10))
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

function day(date, values) {
  return {
    date,
    metrics: Object.entries(values).map(([key, value]) => ({ key, value, unit: '' })),
  }
}

function weatherSnapshot() {
  return {
    locationId: 13,
    name: '海口',
    seasonProfiles: [
      {
        season: 'spring',
        avg_temperature: 25.5,
        precipitation: 300,
        avg_wind_speed: 2.4,
        pressure_avg: 1010.2,
        oxygen_pct: 20.95,
        co2_ppm: 410,
        ph: 6.2,
      },
      {
        season: 'summer',
        avg_temperature: 29.2,
        precipitation: 600,
        avg_wind_speed: 2.1,
        pressure_avg: 1005.5,
        oxygen_pct: 20.9,
        co2_ppm: 400,
        ph: 6.1,
      },
      {
        season: 'autumn',
        avg_temperature: 25.8,
        precipitation: 250,
        avg_wind_speed: 1.9,
        pressure_avg: 1011.1,
        oxygen_pct: 20.95,
        co2_ppm: 410,
        ph: 6.0,
      },
      {
        season: 'winter',
        avg_temperature: 19.2,
        precipitation: 60,
        avg_wind_speed: 2.2,
        pressure_avg: 1015.3,
        oxygen_pct: 20.95,
        co2_ppm: 415,
        ph: 6.1,
      },
    ],
    hazardProfiles: [
      {
        season: 'spring',
        typhoon_pct: 0,
        drought_pct: 0,
        heavy_rain_pct: 0,
        heavy_snow_pct: 0,
        sandstorm_pct: 0,
        haze_pct: 0,
      },
      {
        season: 'summer',
        typhoon_pct: 100,
        drought_pct: 0,
        heavy_rain_pct: 0,
        heavy_snow_pct: 0,
        sandstorm_pct: 0,
        haze_pct: 0,
      },
      {
        season: 'autumn',
        typhoon_pct: 0,
        drought_pct: 0,
        heavy_rain_pct: 0,
        heavy_snow_pct: 0,
        sandstorm_pct: 0,
        haze_pct: 0,
      },
      {
        season: 'winter',
        typhoon_pct: 0,
        drought_pct: 0,
        heavy_rain_pct: 0,
        heavy_snow_pct: 0,
        sandstorm_pct: 0,
        haze_pct: 0,
      },
    ],
  }
}

const SEED = 20261220
const CLIMATE = weatherSnapshot()
const ANNUAL_RAINFALL = 300 + 600 + 250 + 60

function makeBatch(overrides) {
  return {
    batchId: 1,
    regionId: 11,
    plantingMethod: 'open_field',
    plantingDate: '2027-01-01',
    expectedHarvestDate: '2027-12-31',
    growthStatus: 'growing',
    area: 2,
    ...overrides,
  }
}

// ---------------------------------------------------------------------------
// 1. RNG 派生
// ---------------------------------------------------------------------------

test('RNG：相同 seed/维度可复现，数组与展开参数等价', () => {
  assert.equal(ALGORITHM_VERSION, 'sim-2.1.0')
  const a = deriveUint32(SEED, 'environment', 1, 11, '2027-07-15', 'temperature')
  const b = deriveUint32(SEED, ['environment', 1, 11, '2027-07-15', 'temperature'])
  assert.equal(a, b)
  assert.ok(Number.isInteger(a) && a >= 0 && a <= 0xffffffff)
  assert.equal(deriveUnit(SEED, 'p', 'x'), deriveUnit(SEED, 'p', 'x'))
  assert.ok(deriveUnit(SEED, 'p', 'x') >= 0 && deriveUnit(SEED, 'p', 'x') < 1)
  assert.equal(deriveUnit(SEED, 'p', 'x'), deriveUint32(SEED, 'p', 'x') / 0x100000000)
  assert.equal(createRng(SEED).unit('p', 'x'), deriveUnit(SEED, 'p', 'x'))
  assert.equal(createRng(SEED).uint32('p', 'x'), deriveUint32(SEED, 'p', 'x'))
})

test('RNG：不同 seed、不同 purpose、不同顺序得到不同结果', () => {
  assert.notEqual(
    deriveUint32(SEED, 'environment', 1, 11, '2027-07-15', 'temperature'),
    deriveUint32(SEED + 1, 'environment', 1, 11, '2027-07-15', 'temperature'),
  )
  assert.notEqual(
    deriveUint32(SEED, 'environment', 1, 11, '2027-07-15', 'temperature'),
    deriveUint32(SEED, 'yield-loss', 1, 11, '2027-07-15', 'temperature'),
  )
  assert.notEqual(
    deriveUint32(SEED, 'a', 'b'),
    deriveUint32(SEED, 'b', 'a'),
  )
})

// ---------------------------------------------------------------------------
// 2. 季节映射
// ---------------------------------------------------------------------------

test('季节：月份映射正确，冬季只含 12/1/2 月', () => {
  const expected = {
    3: 'spring',
    4: 'spring',
    5: 'spring',
    6: 'summer',
    7: 'summer',
    8: 'summer',
    9: 'autumn',
    10: 'autumn',
    11: 'autumn',
    12: 'winter',
    1: 'winter',
    2: 'winter',
  }
  for (const month of Object.keys(expected).map(Number)) {
    assert.equal(seasonOfMonth(month), expected[month], `month=${month}`)
  }
  assert.equal(seasonOfMonth(12), 'winter')
  assert.equal(seasonOfDate('2027-01-15'), 'winter')
  assert.equal(seasonOfDate('2027-12-15'), 'winter')
  assert.equal(seasonOfDate('2027-07-15'), 'summer')
  assert.equal(seasonOfDate('2027-04-15'), 'spring')
  assert.equal(seasonOfDate('2027-10-15'), 'autumn')
  assert.equal(SEASONS.length, 4)
})

test('季节：冬季跨年窗口与季节-年份归属', () => {
  const winter2027 = getSeasonWindow('winter', 2027)
  assert.equal(winter2027.startDate, '2027-12-01')
  assert.equal(winter2027.endDate, '2028-02-29') // 2028 是闰年
  assert.equal(winter2027.days, 91)
  const spring = getSeasonWindow('spring', 2027)
  assert.deepEqual(
    { startDate: spring.startDate, endDate: spring.endDate, days: spring.days },
    { startDate: '2027-03-01', endDate: '2027-05-31', days: 92 },
  )
  const early2027 = getSeasonOccurrence('2027-02-10')
  assert.equal(early2027.season, 'winter')
  assert.equal(early2027.seasonYear, 2026)
  assert.equal(early2027.startDate, '2026-12-01')
  assert.equal(early2027.endDate, '2027-02-28')
  const late2027 = getSeasonOccurrence('2027-12-10')
  assert.equal(late2027.season, 'winter')
  assert.equal(late2027.seasonYear, 2027)
  const summer = getSeasonOccurrence('2027-07-15')
  assert.equal(summer.seasonYear, 2027)
})

// ---------------------------------------------------------------------------
// 3. 气候快照归一化与严重度
// ---------------------------------------------------------------------------

test('气候快照：兼容数据库行形态、嵌套形态并把 hPa 转 kPa', () => {
  const normalized = normalizeClimateSnapshot(CLIMATE)
  assert.equal(normalized.summer.rainfall, 600)
  assert.equal(normalized.summer.temperature, 29.2)
  assert.equal(normalized.summer.pressure, 100.55)
  assert.equal(normalized.summer.oxygen, 20.9)
  assert.equal(normalized.summer.co2, 400)
  assert.equal(normalized.summer.ph, 6.1)
  assert.deepEqual(normalized.summer.hazards, {
    typhoon: 100,
    drought: 0,
    heavy_rain: 0,
    heavy_snow: 0,
    sandstorm: 0,
    haze: 0,
  })

  const nested = {
    seasons: {
      spring: {
        avgTemperature: 20,
        precipitation: 100,
        avgWindSpeed: 1.2,
        pressure: 101.2,
        oxygen: 20.9,
        co2: 400,
        ph: 6.5,
        hazards: {
          typhoon: 5,
          drought: 10,
          heavy_rain: 20,
          heavy_snow: 0,
          sandstorm: 0,
          haze: 5,
        },
      },
      summer: { avgTemperature: 30, precipitation: 200, avgWindSpeed: 2, pressure: 100.1, oxygen: 20.9, co2: 400, ph: 6.5 },
      autumn: { avgTemperature: 22, precipitation: 80, avgWindSpeed: 1, pressure: 101.5, oxygen: 20.9, co2: 400, ph: 6.5 },
      winter: { avgTemperature: 5, precipitation: 20, avgWindSpeed: 2, pressure: 102.1, oxygen: 20.9, co2: 400, ph: 6.5 },
    },
  }
  const nestedNormalized = normalizeClimateSnapshot(nested)
  assert.equal(nestedNormalized.spring.pressure, 101.2)
  assert.equal(nestedNormalized.spring.hazards.heavy_rain, 20)
  assert.equal(nestedNormalized.spring.hazards.typhoon, 5)
  assert.equal(nestedNormalized.spring.temperature, 20)
})

test('灾害严重度：p>=60 high，>=30 medium，其余 low', () => {
  assert.equal(hazardSeverity(100), 'high')
  assert.equal(hazardSeverity(60), 'high')
  assert.equal(hazardSeverity(59.99), 'medium')
  assert.equal(hazardSeverity(30), 'medium')
  assert.equal(hazardSeverity(29.99), 'low')
  assert.equal(hazardSeverity(1), 'low')
})

// ---------------------------------------------------------------------------
// 4. 自然灾害抽样
// ---------------------------------------------------------------------------

test('灾害抽样：海口夏季台风概率100%必发生，日期在夏季内且提前5天预警', () => {
  const events = sampleSeasonHazards({ seed: SEED, farmId: 1, season: 'summer', seasonYear: 2027, climateSnapshot: CLIMATE })
  assert.equal(events.length, 6)
  assert.deepEqual(events.map((event) => event.hazardType), HAZARD_TYPES)
  const typhoon = events.find((event) => event.hazardType === 'typhoon')
  assert.equal(typhoon.probabilityPct, 100)
  assert.equal(typhoon.occurred, true)
  assert.equal(typhoon.severity, 'high')
  assert.equal(typhoon.leadDays, 5)
  assert.ok(typhoon.eventDate >= '2027-06-01' && typhoon.eventDate <= '2027-08-31')
  assert.equal(typhoon.warningDate, shiftDate(typhoon.eventDate, -5))
  for (const event of events) {
    if (event.hazardType === 'typhoon') continue
    assert.equal(event.occurred, false)
    assert.equal(event.eventDate, null)
    assert.equal(event.warningDate, null)
  }
})

test('灾害抽样：同 seed 可复现、不同 seed 产生不同事件日期；未发生概率不触发', () => {
  const a = sampleHazardEvents({ seed: SEED, farmId: 1, year: 2027, climateSnapshot: CLIMATE })
  const b = sampleHazardEvents({ seed: SEED, farmId: 1, year: 2027, climateSnapshot: CLIMATE })
  assert.deepEqual(a, b)
  assert.equal(a.length, 24)
  const occurred = a.filter((event) => event.occurred)
  assert.equal(occurred.length, 1)
  assert.equal(occurred[0].season, 'summer')
  assert.equal(occurred[0].hazardType, 'typhoon')
  const other = sampleHazardEvents({ seed: SEED + 1, farmId: 1, year: 2027, climateSnapshot: CLIMATE })
  assert.notDeepEqual(
    a.filter((event) => event.occurred).map((event) => event.eventDate),
    other.filter((event) => event.occurred).map((event) => event.eventDate),
  )
  // 每季 6 类灾害各抽一次
  for (const season of SEASONS) {
    assert.equal(a.filter((event) => event.season === season).length, 6)
  }
})

test('灾害抽样：跨年冬季与范围采样', () => {
  const rangeEvents = sampleHazardEventsForRange({
    seed: SEED,
    farmId: 1,
    startDate: '2027-01-01',
    endDate: '2027-12-31',
    climateSnapshot: CLIMATE,
  })
  const seasonKeys = new Set(rangeEvents.map((event) => `${event.seasonYear}:${event.season}`))
  assert.ok(seasonKeys.has('2026:winter')) // 2027 年 1-2 月属于 2026 冬季
  assert.ok(seasonKeys.has('2027:spring'))
  assert.ok(seasonKeys.has('2027:summer'))
  assert.ok(seasonKeys.has('2027:autumn'))
  assert.ok(seasonKeys.has('2027:winter'))
  assert.ok(!seasonKeys.has('2026:summer'))
})

// ---------------------------------------------------------------------------
// 5. 环境观测
// ---------------------------------------------------------------------------

const CONTROLLED_THRESHOLDS = [
  { condition_key: 'temperature', lower_value: 18, upper_value: 28, unit: '℃', source: 'crop', alert_enabled: 1 },
  { condition_key: 'humidity', lower_value: 60, upper_value: 80, unit: '%', source: 'crop', alert_enabled: 1 },
  { condition_key: 'light', lower_value: 20000, upper_value: 40000, unit: 'lx', source: 'crop', alert_enabled: 1 },
  { condition_key: 'oxygen', lower_value: 20, upper_value: 21, unit: '%', source: 'crop', alert_enabled: 1 },
  { condition_key: 'co2', lower_value: 400, upper_value: 1000, unit: 'ppm', source: 'crop', alert_enabled: 1 },
  { condition_key: 'pressure', lower_value: 96, upper_value: 103, unit: 'kPa', source: 'crop', alert_enabled: 1 },
  { condition_key: 'ph', lower_value: 5.5, upper_value: 7, unit: '', source: 'crop', alert_enabled: 1 },
  { condition_key: 'wind_speed', lower_value: 0.5, upper_value: 3, unit: 'm/s', source: 'crop', alert_enabled: 1 },
]

test('环境观测：外部仅7项，不含湿度/光照；降雨量为四季合计且恒定', () => {
  const result = generateEnvironmentObservations({
    seed: SEED,
    farmId: 1,
    regionId: 11,
    date: '2027-07-15',
    method: 'open_field',
    climateSnapshot: CLIMATE,
  })
  assert.equal(result.environmentType, 'external')
  assert.equal(result.season, 'summer')
  assert.equal(result.seasonYear, 2027)
  assert.deepEqual(result.metrics.map((metric) => metric.key), EXTERNAL_METRICS)
  assert.equal(result.metrics.length, 7)
  const keys = new Set(result.metrics.map((metric) => metric.key))
  assert.ok(!keys.has('humidity'))
  assert.ok(!keys.has('light'))
  const byKey = Object.fromEntries(result.metrics.map((metric) => [metric.key, metric]))
  for (const metric of result.metrics) {
    assert.equal(metric.unit, METRIC_UNITS[metric.key])
    assert.equal(typeof metric.value, 'number')
    assert.ok(Number.isFinite(metric.value))
  }
  assert.equal(byKey.rainfall.unit, 'mm')
  assert.equal(byKey.rainfall.value, ANNUAL_RAINFALL)
  assert.equal(byKey.pressure.unit, 'kPa')
  assert.ok(byKey.pressure.value > 99 && byKey.pressure.value < 102) // 1005.5 hPa -> 100.55 kPa ± 0.4
  assert.equal(byKey.ph.unit, '')
  assert.ok(byKey.temperature.value > 27 && byKey.temperature.value < 31)

  const winterResult = generateEnvironmentObservations({
    seed: SEED,
    farmId: 1,
    regionId: 11,
    date: '2027-01-15',
    method: 'protected_cultivation',
    climateSnapshot: CLIMATE,
  })
  assert.equal(winterResult.environmentType, 'external')
  assert.equal(winterResult.season, 'winter')
  assert.equal(winterResult.metrics.find((metric) => metric.key === 'rainfall').value, ANNUAL_RAINFALL)
  assert.equal(winterResult.metrics.length, 7)
})

test('环境观测：同 seed 可复现，不同 seed 数值不同', () => {
  const options = {
    seed: SEED,
    farmId: 1,
    regionId: 11,
    date: '2027-07-15',
    method: 'open_field',
    climateSnapshot: CLIMATE,
  }
  const a = generateEnvironmentObservations(options)
  const b = generateEnvironmentObservations(options)
  assert.deepEqual(a, b)
  const c = generateEnvironmentObservations({ ...options, seed: SEED + 1 })
  assert.notDeepEqual(a.metrics, c.metrics)
})

test('环境观测：受控方式仅8项、不含降雨，数值在目标区间±10%内', () => {
  const bandHalf = {
    temperature: 5,
    humidity: 10,
    light: 10000,
    oxygen: 0.5,
    co2: 300,
    pressure: 3.5,
    ph: 0.75,
    wind_speed: 1.25,
  }
  const bandCenter = {
    temperature: 23,
    humidity: 70,
    light: 30000,
    oxygen: 20.5,
    co2: 700,
    pressure: 99.5,
    ph: 6.25,
    wind_speed: 1.75,
  }
  for (const method of ['climate_controlled', 'hydroponics', 'aeroponics', 'substrate']) {
    const result = generateEnvironmentObservations({
      seed: SEED,
      farmId: 1,
      regionId: 12,
      date: '2027-07-15',
      method,
      thresholds: CONTROLLED_THRESHOLDS,
    })
    assert.equal(result.environmentType, 'controlled')
    assert.deepEqual(result.metrics.map((metric) => metric.key), CONTROLLED_METRICS)
    assert.equal(result.metrics.length, 8)
    const keys = result.metrics.map((metric) => metric.key)
    assert.ok(!keys.includes('rainfall'))
    for (const metric of result.metrics) {
      const amplitude = bandHalf[metric.key] * 1.1
      assert.ok(
        metric.value >= bandCenter[metric.key] - amplitude - 0.011 &&
          metric.value <= bandCenter[metric.key] + amplitude + 0.011,
        `${method} ${metric.key}=${metric.value} 超出目标区间`,
      )
      assert.equal(metric.unit, METRIC_UNITS[metric.key])
    }
    // 受控环境不受外部气候快照影响
    const withClimate = generateEnvironmentObservations({
      seed: SEED,
      farmId: 1,
      regionId: 12,
      date: '2027-07-15',
      method,
      thresholds: CONTROLLED_THRESHOLDS,
      climateSnapshot: CLIMATE,
    })
    assert.deepEqual(result, withClimate)
  }
})

test('环境观测：受控方式可回退到作物条件中值', () => {
  const cropConditions = [
    { condition_key: 'temperature', min_value: 10, max_value: 20, raw_value: '10～20 ℃' },
    { condition_key: 'ph', min_value: 5, max_value: 7, raw_value: '5～7' },
  ]
  const result = generateEnvironmentObservations({
    seed: SEED,
    farmId: 1,
    regionId: 15,
    date: '2027-07-15',
    method: 'climate_controlled',
    cropConditions,
  })
  const temperature = result.metrics.find((metric) => metric.key === 'temperature')
  const ph = result.metrics.find((metric) => metric.key === 'ph')
  assert.ok(temperature.value >= 15 - 5.5 - 0.011 && temperature.value <= 15 + 5.5 + 0.011)
  assert.ok(ph.value >= 6 - 1.1 - 0.011 && ph.value <= 6 + 1.1 + 0.011)
  assert.equal(result.metrics.filter((metric) => metric.key === 'rainfall').length, 0)
})

// ---------------------------------------------------------------------------
// 6. 阈值连续越限
// ---------------------------------------------------------------------------

function temperatureThreshold(extra = {}) {
  return {
    condition_key: 'temperature',
    lower_value: 10,
    upper_value: 30,
    unit: '℃',
    source: 'manual',
    alert_enabled: 1,
    ...extra,
  }
}

test('阈值判定：连续3天越限仅首次触发一次，恢复后新连续段再触发', () => {
  const values = [31, 32, 33, 34, 20, 31, 32, 33]
  const observations = values.map((value, index) =>
    day(`2027-01-0${index + 1}`, { temperature: value }),
  )
  const thresholds = [temperatureThreshold()]

  const day3 = evaluateThresholdWarnings({
    date: '2027-01-03',
    method: 'open_field',
    observations,
    thresholds,
    consecutiveDays: 3,
  })
  assert.equal(day3.alerts.length, 1)
  const alert = day3.alerts[0]
  assert.equal(alert.metric, 'temperature')
  assert.equal(alert.direction, 'high')
  assert.equal(alert.firstTrigger, true)
  assert.equal(alert.streakDays, 3)
  assert.equal(alert.leadDays, 0)
  assert.equal(alert.eventDate, '2027-01-03')
  assert.equal(alert.warningDate, '2027-01-03')
  assert.equal(alert.triggerValue, 33)
  assert.deepEqual(alert.thresholdSnapshot, {
    lower: 10,
    upper: 30,
    unit: '℃',
    consecutiveDays: 3,
    source: 'manual',
  })
  assert.equal(alert.warningType, 'environment_threshold')

  const day4 = evaluateThresholdWarnings({
    date: '2027-01-04',
    method: 'open_field',
    observations,
    thresholds,
    consecutiveDays: 3,
  })
  assert.equal(day4.alerts.length, 0)
  assert.equal(day4.checks.length, 1)
  assert.equal(day4.checks[0].exceeded, true)
  assert.equal(day4.checks[0].firstTrigger, false)
  assert.equal(day4.checks[0].streakDays, 4)

  const day8 = evaluateThresholdWarnings({
    date: '2027-01-08',
    method: 'open_field',
    observations,
    thresholds,
    consecutiveDays: 3,
  })
  assert.equal(day8.alerts.length, 1)
  assert.equal(day8.alerts[0].streakDays, 3)
  assert.equal(day8.alerts[0].direction, 'high')

  let totalAlerts = 0
  for (let index = 0; index < observations.length; index += 1) {
    const result = evaluateThresholdWarnings({
      date: observations[index].date,
      method: 'open_field',
      observations,
      thresholds,
      consecutiveDays: 3,
    })
    totalAlerts += result.alerts.length
  }
  assert.equal(totalAlerts, 2)
})

test('阈值判定：低方向、严格大于/小于、缺日不连续', () => {
  const thresholds = [temperatureThreshold()]
  const lowObservations = [9, 8, 7].map((value, index) =>
    day(`2027-02-0${index + 1}`, { temperature: value }),
  )
  const low = evaluateThresholdWarnings({
    date: '2027-02-03',
    method: 'open_field',
    observations: lowObservations,
    thresholds,
  })
  assert.equal(low.alerts.length, 1)
  assert.equal(low.alerts[0].direction, 'low')

  const equalObservations = [30, 30, 30].map((value, index) =>
    day(`2027-02-1${index + 1}`, { temperature: value }),
  )
  const equal = evaluateThresholdWarnings({
    date: '2027-02-13',
    method: 'open_field',
    observations: equalObservations,
    thresholds,
  })
  assert.equal(equal.alerts.length, 0)
  assert.equal(equal.checks[0].direction, null)
  const equalLow = evaluateThresholdWarnings({
    date: '2027-02-13',
    method: 'open_field',
    observations: [10, 10, 10].map((value, index) =>
      day(`2027-02-1${index + 1}`, { temperature: value }),
    ),
    thresholds,
  })
  assert.equal(equalLow.alerts.length, 0)

  const gapObservations = [
    day('2027-03-01', { temperature: 31 }),
    day('2027-03-02', { temperature: 31 }),
    day('2027-03-04', { temperature: 31 }),
  ]
  const gap = evaluateThresholdWarnings({
    date: '2027-03-04',
    method: 'open_field',
    observations: gapObservations,
    thresholds,
  })
  assert.equal(gap.alerts.length, 0)
  assert.equal(gap.checks[0].streakDays, 1)
})

test('阈值判定：开关关闭、缺阈值/无效阈值不触发', () => {
  const observations = ['2027-04-01', '2027-04-02', '2027-04-03'].map((date) =>
    day(date, { temperature: 35 }),
  )
  const disabled = evaluateThresholdWarnings({
    date: '2027-04-03',
    method: 'open_field',
    observations,
    thresholds: [temperatureThreshold({ alert_enabled: 0 })],
  })
  assert.equal(disabled.alerts.length, 0)
  assert.equal(disabled.checks[0].alertEnabled, false)
  assert.equal(disabled.checks[0].exceeded, true)
  assert.equal(disabled.checks[0].firstTrigger, false)

  const invalid = evaluateThresholdWarnings({
    date: '2027-04-03',
    method: 'open_field',
    observations,
    thresholds: [temperatureThreshold({ lower_value: 30, upper_value: 10 })],
  })
  assert.equal(invalid.alerts.length, 0)
  assert.equal(invalid.checks.length, 0)
})

test('阈值判定：人工气候/无土只判受控指标；外部按数据源判断', () => {
  const observations = ['2027-05-01', '2027-05-02', '2027-05-03'].map((date) =>
    day(date, { humidity: 80, rainfall: 500 }),
  )
  const thresholds = [
    {
      condition_key: 'humidity',
      lower_value: 50,
      upper_value: 70,
      unit: '%',
      source: 'manual',
      alert_enabled: 1,
    },
    {
      condition_key: 'rainfall',
      lower_value: 0,
      upper_value: 400,
      unit: 'mm',
      source: 'manual',
      alert_enabled: 1,
    },
  ]
  const controlled = evaluateThresholdWarnings({
    date: '2027-05-03',
    method: 'climate_controlled',
    observations,
    thresholds,
  })
  assert.deepEqual(controlled.alerts.map((alert) => alert.metric), ['humidity'])
  assert.equal(controlled.alerts[0].direction, 'high')

  const external = evaluateThresholdWarnings({
    date: '2027-05-03',
    method: 'open_field',
    observations,
    thresholds,
  })
  assert.deepEqual(external.alerts.map((alert) => alert.metric), ['rainfall'])
})

test('阈值判定：支持平铺观测行与 DB 字段别名', () => {
  const rows = []
  for (const date of ['2027-06-01', '2027-06-02', '2027-06-03']) {
    rows.push({ sim_date: date, metric_key: 'temperature', value: 35, unit: '℃' })
    rows.push({ sim_date: date, metric_key: 'humidity', value: 80, unit: '%' })
  }
  const result = evaluateThresholdWarnings({
    date: '2027-06-03',
    method: 'protected_cultivation',
    observations: rows,
    thresholds: [
      {
        conditionKey: 'temperature',
        lowerLimit: 10,
        upperLimit: 30,
        alertEnabled: true,
        source: 'manual',
        unit: '℃',
      },
    ],
  })
  assert.equal(result.alerts.length, 1)
  assert.equal(result.alerts[0].metric, 'temperature')
  assert.equal(result.alerts[0].direction, 'high')
})

// ---------------------------------------------------------------------------
// 7. 自然灾害预警
// ---------------------------------------------------------------------------

test('灾害预警：海口夏季台风100%时露天/设施预警、人工气候/无土不预警', () => {
  const yearEvents = sampleHazardEvents({ seed: SEED, farmId: 1, year: 2027, climateSnapshot: CLIMATE })
  const typhoon = yearEvents.find((event) => event.occurred)
  assert.ok(typhoon)
  const eventDate = typhoon.eventDate
  const warningDate = typhoon.warningDate
  const baseDate = shiftDate(warningDate, -30)

  const batches = [
    makeBatch({ batchId: 1, regionId: 11, plantingMethod: 'open_field', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 2, regionId: 12, plantingMethod: 'protected_cultivation', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 3, regionId: 13, plantingMethod: 'climate_controlled', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 4, regionId: 14, plantingMethod: 'hydroponics', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 5, regionId: 15, plantingMethod: 'aeroponics', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 6, regionId: 16, plantingMethod: 'substrate', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 7, regionId: 17, growthStatus: 'harvested', plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 8, regionId: 18, plantingDate: shiftDate(eventDate, 1), expectedHarvestDate: shiftDate(eventDate, 20) }),
    makeBatch({ batchId: 9, regionId: 19, plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: shiftDate(eventDate, -1) }),
    makeBatch({ batchId: 10, regionId: 20, plantingDate: shiftDate(eventDate, -20), expectedHarvestDate: eventDate }),
    makeBatch({ batchId: 11, regionId: 21, plantingDate: eventDate, expectedHarvestDate: shiftDate(eventDate, 20) }),
  ]
  const warnings = evaluateNaturalHazardWarnings({
    events: yearEvents,
    runBatches: batches,
    warningDate,
    baseDate,
    farmId: 1,
  })
  assert.deepEqual(
    warnings.map((warning) => warning.batchId).sort((a, b) => a - b),
    [1, 2, 10, 11],
  )
  for (const warning of warnings) {
    assert.equal(warning.warningType, 'natural_hazard')
    assert.equal(warning.hazardType, 'typhoon')
    assert.equal(warning.severity, 'high')
    assert.equal(warning.probabilityPct, 100)
    assert.equal(warning.eventDate, eventDate)
    assert.equal(warning.warningDate, warningDate)
    assert.equal(warning.leadDays, 5)
    assert.equal(warning.season, 'summer')
    assert.equal(warning.seasonYear, 2027)
    assert.equal(warning.farmId, 1)
  }
  // 人工气候/无土批次即使日期命中也不会出现
  const warnedIds = new Set(warnings.map((warning) => warning.batchId))
  for (const id of [3, 4, 5, 6]) assert.ok(!warnedIds.has(id))

  // warningDate < baseDate 不预警；非 5 天窗口日不预警
  assert.deepEqual(
    evaluateNaturalHazardWarnings({
      events: yearEvents,
      runBatches: batches,
      warningDate,
      baseDate: shiftDate(warningDate, 1),
    }),
    [],
  )
  assert.deepEqual(
    evaluateNaturalHazardWarnings({
      events: yearEvents,
      runBatches: batches,
      warningDate: shiftDate(warningDate, 1),
      baseDate,
    }),
    [],
  )
})

// ---------------------------------------------------------------------------
// 8. 产量计算
// ---------------------------------------------------------------------------

const YIELD_BASE = {
  seed: SEED,
  farmId: 1,
  regionId: 3,
  batchId: 7,
  expectedYieldPerMu: 1000,
  area: 2.5,
  config: { unhandledLossMinPct: 50, unhandledLossMaxPct: 60, yieldFluctuationPct: 10 },
}

function warning(overrides) {
  return {
    id: 1,
    batchId: 7,
    status: 'unhandled',
    affectsYield: 1,
    warningType: 'natural_hazard',
    hazardType: 'typhoon',
    eventDate: '2027-07-15',
    warningDate: '2027-07-10',
    ...overrides,
  }
}

test('产量：无预警按±10%浮动，结果可复现', () => {
  const a = computeBatchYield({ ...YIELD_BASE, warnings: [] })
  const b = computeBatchYield({ ...YIELD_BASE, warnings: [] })
  assert.deepEqual(a, b)
  assert.equal(a.expectedYield, 2500)
  assert.equal(a.mode, 'fluctuation')
  assert.ok(a.lossRate >= -10 && a.lossRate <= 10)
  assert.ok(a.adjustedYield >= 2250 - 0.01 && a.adjustedYield <= 2750 + 0.01)
  assert.equal(a.adjustedYield, round2(a.expectedYield * (1 + -a.lossRate / 100)))
  assert.equal(a.unhandledWarningCount, 0)
  assert.equal(a.unhandledYieldWarningCount, 0)
})

test('产量：已处理按10%-30%减产，pending、affects_yield=0 不计减产', () => {
  const base = computeBatchYield({ ...YIELD_BASE, warnings: [] })
  const handled = computeBatchYield({
    ...YIELD_BASE,
    warnings: [warning({ id: 2, status: 'handled', affectsYield: 1 })],
  })
  assert.equal(handled.mode, 'handled_loss')
  assert.ok(handled.lossRate >= 10 && handled.lossRate <= 30)
  assert.equal(handled.adjustedYield, round2(2500 * (1 - handled.lossRate / 100)))
  assert.equal(handled.handledYieldWarningCount, 1)
  assert.equal(handled.unhandledWarningCount, 0)

  const pending = computeBatchYield({
    ...YIELD_BASE,
    warnings: [warning({ id: 3, status: 'pending', affectsYield: 1 })],
  })
  assert.deepEqual(pending, base)

  const notAffecting = computeBatchYield({
    ...YIELD_BASE,
    warnings: [warning({ id: 4, status: 'unhandled', affectsYield: 0 })],
  })
  assert.equal(notAffecting.mode, 'fluctuation')
  assert.equal(notAffecting.lossRate, base.lossRate)
  assert.equal(notAffecting.adjustedYield, base.adjustedYield)
  assert.equal(notAffecting.unhandledWarningCount, 1)
  assert.equal(notAffecting.unhandledYieldWarningCount, 0)
})

test('产量：未处理减产在50%-70%区间，且同批多条取最大值不叠加', () => {
  const single = computeBatchYield({
    ...YIELD_BASE,
    warnings: [warning({ id: 11 })],
  })
  assert.equal(single.mode, 'unhandled_loss')
  assert.ok(single.lossRate >= 50 && single.lossRate <= 70)
  assert.equal(single.adjustedYield, round2(2500 * (1 - single.lossRate / 100)))
  assert.ok(single.adjustedYield >= 750 && single.adjustedYield <= 1250)
  assert.equal(single.unhandledWarningCount, 1)
  assert.equal(single.unhandledYieldWarningCount, 1)

  const warnings = [warning({ id: 21 }), warning({ id: 22 }), warning({ id: 23 })]
  const combined = computeBatchYield({ ...YIELD_BASE, warnings })
  const individual = warnings.map((item) =>
    computeBatchYield({ ...YIELD_BASE, warnings: [item] }),
  )
  const maxIndividual = Math.max(...individual.map((result) => result.lossRate))
  assert.equal(combined.lossRate, maxIndividual)
  assert.equal(combined.adjustedYield, round2(2500 * (1 - maxIndividual / 100)))
  assert.equal(combined.unhandledWarningCount, 3)
  assert.equal(combined.unhandledYieldWarningCount, 3)
  assert.ok(combined.lossRate < individual.reduce((sum, result) => sum + result.lossRate, 0))
  assert.ok(combined.adjustedYield > 0)
})

test('产量：混合预警时只取未处理且影响产量的最大项；可配置区间与别名', () => {
  const primary = warning({ id: 31 })
  const warnings = [
    primary,
    warning({ id: 32, status: 'handled' }),
    warning({ id: 33, status: 'unhandled', affectsYield: 0 }),
    warning({ id: 34, batchId: 999 }), // 其他批次忽略
  ]
  const result = computeBatchYield({ ...YIELD_BASE, warnings })
  const onlyPrimary = computeBatchYield({ ...YIELD_BASE, warnings: [primary] })
  assert.equal(result.lossRate, onlyPrimary.lossRate)
  assert.equal(result.adjustedYield, onlyPrimary.adjustedYield)
  assert.equal(result.unhandledWarningCount, 2)
  assert.equal(result.unhandledYieldWarningCount, 1)

  const fixed = computeBatchYield({
    ...YIELD_BASE,
    warnings: [primary],
    config: {
      unhandled_loss_min_pct: '40',
      unhandled_loss_max_pct: '40',
      yield_fluctuation_pct: '20',
    },
  })
  assert.equal(fixed.lossRate, 40)
  assert.equal(fixed.adjustedYield, 1500)

  const gain = computeBatchYield({ ...YIELD_BASE, warnings: [], config: { yield_fluctuation_pct: 0 } })
  assert.equal(gain.lossRate, 0)
  assert.equal(gain.adjustedYield, 2500)
})

test('运行结束：pending 转 unhandled 后才能计为未处理减产', () => {
  const pending = warning({ id: 41, status: 'pending' })
  const before = computeBatchYield({ ...YIELD_BASE, warnings: [pending] })
  assert.equal(before.mode, 'fluctuation')
  const finalized = finalizePendingWarnings([pending], { handledAt: '2027-12-31T00:00:00+08:00' })
  assert.equal(pending.status, 'pending') // 不修改原对象
  assert.equal(finalized[0].status, 'unhandled')
  assert.equal(finalized[0].handlingMode, 'auto')
  assert.ok(finalized[0].handlingAction.includes('运行结束'))
  assert.equal(finalized[0].handledAt, '2027-12-31T00:00:00+08:00')
  const after = computeBatchYield({ ...YIELD_BASE, warnings: finalized })
  assert.equal(after.mode, 'unhandled_loss')
  assert.ok(after.lossRate >= 50 && after.lossRate <= 70)
})

test('自动处理：手动模式保持 pending，自动模式按概率端点决定', () => {
  assert.equal(decideAutoWarningStatus({ mode: 'manual', seed: SEED, date: '2027-07-10' }), 'pending')
  assert.equal(
    decideAutoWarningStatus({
      mode: 'auto',
      seed: SEED,
      date: '2027-07-10',
      autoHandlingProbabilityPct: 100,
      warningType: 'natural_hazard',
      hazardType: 'typhoon',
      batchId: 7,
    }),
    'handled',
  )
  assert.equal(
    decideAutoWarningStatus({
      mode: 'auto',
      seed: SEED,
      date: '2027-07-10',
      autoHandlingProbabilityPct: 0,
      warningType: 'natural_hazard',
      hazardType: 'typhoon',
      batchId: 7,
    }),
    'unhandled',
  )
  const options = {
    mode: 'auto',
    seed: SEED,
    date: '2027-07-10',
    autoHandlingProbabilityPct: 50,
    warningType: 'natural_hazard',
    hazardType: 'typhoon',
    batchId: 7,
  }
  const first = decideAutoWarningStatus(options)
  assert.ok(first === 'handled' || first === 'unhandled')
  assert.equal(first, decideAutoWarningStatus(options))
})

// ---------------------------------------------------------------------------
// 汇总
// ---------------------------------------------------------------------------

console.log('')
console.log(`共 ${passed + failed} 项：通过 ${passed}，失败 ${failed}`)
if (failed > 0) {
  process.exitCode = 1
}

const { sequelize, Device, EnvironmentData } = require('../models')
const thresholdService = require('./thresholdService')
const warningService = require('./warningService')
const socket = require('../sockets')
const logger = require('../utils/logger')
const {
  getTimePartsInTimeZone,
  toZonedIsoString,
} = require('../utils/datetime')
const { METRIC_UNITS } = require('../utils/metrics')

const ABNORMAL_RATE = 0.15

const PHYSICAL_RANGES = {
  temperature: [-10, 50],
  humidity: [20, 95],
  light: [300, 40000],
}

const EXTREME_VALUES = {
  temperature: 42,
  humidity: 95,
  light: 40000,
}

function roundTwo(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100
}

function clamp(value, [min, max]) {
  return Math.min(Math.max(value, min), max)
}

function gaussian(random, mean, standardDeviation) {
  const first = Math.max(Number(random()), Number.EPSILON)
  const second = Math.max(Number(random()), Number.EPSILON)
  const normal =
    Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second)
  return mean + standardDeviation * normal
}

function getHourFraction(date) {
  const { hour, minute, second } = getTimePartsInTimeZone(date)
  return hour + minute / 60 + second / 3600
}

function generateNormalValue(type, date, random = Math.random) {
  const phase = Math.sin((2 * Math.PI * (getHourFraction(date) - 9)) / 24)
  let value
  if (type === 'temperature') {
    value = 24 + 6 * phase + gaussian(random, 0, 1.2)
  } else if (type === 'humidity') {
    value = 62 - 8 * phase + gaussian(random, 0, 3)
  } else if (type === 'light') {
    value = 12000 + 5000 * phase + gaussian(random, 0, 1200)
  } else {
    throw new Error(`不支持的设备类型: ${type}`)
  }
  return roundTwo(clamp(value, PHYSICAL_RANGES[type]))
}

function generateAbnormalValue(type, threshold, random = Math.random) {
  const upper =
    threshold?.upperLimit === null || threshold?.upperLimit === undefined
      ? null
      : Number(threshold.upperLimit)
  const lower =
    threshold?.lowerLimit === null || threshold?.lowerLimit === undefined
      ? null
      : Number(threshold.lowerLimit)

  if (upper !== null || lower !== null) {
    let direction
    if (upper !== null && lower !== null) {
      direction = random() < 0.5 ? 'high' : 'low'
    } else if (upper !== null) {
      direction = 'high'
    } else {
      direction = 'low'
    }

    const value =
      direction === 'high'
        ? upper + Math.max(1, 0.05 * Math.abs(upper))
        : lower - Math.max(1, 0.05 * Math.abs(lower))
    return roundTwo(clamp(value, PHYSICAL_RANGES[type]))
  }
  return roundTwo(clamp(EXTREME_VALUES[type], PHYSICAL_RANGES[type]))
}

function generateSampleValue(type, date, threshold, random = Math.random) {
  if (random() < ABNORMAL_RATE) {
    return generateAbnormalValue(type, threshold, random)
  }
  return generateNormalValue(type, date, random)
}

async function processDeviceSample(device, value, collectTime) {
  return sequelize.transaction(async (transaction) => {
    const environmentData = await EnvironmentData.create(
      {
        deviceId: device.id,
        farmId: device.farmId,
        areaId: device.areaId,
        metric: device.type,
        value,
        collectTime,
      },
      { transaction },
    )
    const effective = await thresholdService.getEffectiveThresholdForDevice(
      device,
      { transaction, lock: true },
    )
    let warningResult = null
    if (effective) {
      warningResult = await warningService.processThresholdViolation({
        device,
        envData: environmentData,
        threshold: effective.threshold,
        value,
        collectTime,
        transaction,
      })
    }
    return { environmentData, warningResult }
  })
}

async function runSamplingCycle() {
  const now = new Date()
  const collectTime = new Date(Math.floor(now.getTime() / 1000) * 1000)
  const devices = await Device.findAll({
    where: { status: 'active' },
    attributes: ['id', 'deviceNo', 'type', 'farmId', 'areaId'],
  })
  const summary = {
    deviceCount: devices.length,
    sampleCount: 0,
    warningCount: 0,
    failedCount: 0,
  }
  if (devices.length === 0) return summary

  const candidates = []
  for (const device of devices) {
    try {
      const effective = await thresholdService.getEffectiveThresholdForDevice(device)
      const value = generateSampleValue(
        device.type,
        collectTime,
        effective?.threshold || null,
      )
      candidates.push({ device, value })
    } catch (error) {
      summary.failedCount += 1
      logger.error(
        `环境模拟生成失败 device=${device.deviceNo || device.id}：${error.message}`,
      )
    }
  }

  for (const { device, value } of candidates) {
    try {
      const result = await processDeviceSample(device, value, collectTime)
      summary.sampleCount += 1
      socket.emitEnvironmentNew({
        id: result.environmentData.id,
        deviceId: device.id,
        deviceNo: device.deviceNo,
        farmId: device.farmId,
        areaId: device.areaId,
        metric: device.type,
        value,
        unit: METRIC_UNITS[device.type] || '',
        collectTime: toZonedIsoString(collectTime),
        simulated: true,
      })
      if (result.warningResult) {
        summary.warningCount += 1
        if (result.warningResult.action === 'new') {
          socket.emitWarningNew(result.warningResult.event.payload)
        } else {
          socket.emitWarningUpdate(result.warningResult.event.payload)
        }
      }
    } catch (error) {
      summary.failedCount += 1
      logger.error(
        `环境采样事务失败 device=${device.deviceNo || device.id} metric=${device.type} time=${toZonedIsoString(collectTime)}：${error.message}`,
      )
    }
  }
  return summary
}

module.exports = {
  ABNORMAL_RATE,
  PHYSICAL_RANGES,
  EXTREME_VALUES,
  generateNormalValue,
  generateAbnormalValue,
  generateSampleValue,
  processDeviceSample,
  runSamplingCycle,
}

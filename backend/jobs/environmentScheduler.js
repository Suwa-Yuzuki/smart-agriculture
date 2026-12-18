const configService = require('../services/configService')
const simulationService = require('../services/environmentSimulationService')
const logger = require('../utils/logger')

let timer = null
let started = false
let isRunning = false

async function scheduleNext() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (!started) return
  const config = await configService.getSimulationRuntimeConfig()
  if (!config.simulationEnabled) return
  const intervalMs = config.samplingIntervalSeconds * 1000
  timer = setTimeout(runCycle, intervalMs)
  if (typeof timer.unref === 'function') timer.unref()
}

async function runCycle() {
  timer = null
  if (!started) return
  if (isRunning) {
    logger.warn('环境模拟上一轮仍在执行，本轮跳过')
    await scheduleNext()
    return
  }
  isRunning = true
  try {
    const config = await configService.getSimulationRuntimeConfig()
    if (!config.simulationEnabled) return
    const summary = await simulationService.runSamplingCycle()
    if (summary.sampleCount > 0 || summary.failedCount > 0) {
      logger.info(
        `环境模拟完成：设备 ${summary.deviceCount}，采样 ${summary.sampleCount}，预警 ${summary.warningCount}，失败 ${summary.failedCount}`,
      )
    }
  } catch (error) {
    logger.error(`环境模拟调度轮次失败：${error.message}`)
  } finally {
    isRunning = false
    if (started) await scheduleNext()
  }
}

async function start() {
  if (started) return
  started = true
  await scheduleNext()
}

function stop() {
  started = false
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}

async function reload() {
  if (!started) return
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (isRunning) return
  await scheduleNext()
}

function getStatus() {
  return {
    started,
    isRunning,
    hasTimer: Boolean(timer),
  }
}

module.exports = {
  start,
  stop,
  reload,
  getStatus,
  runCycle,
}

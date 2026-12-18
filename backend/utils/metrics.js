const METRICS = ['temperature', 'humidity', 'light']

const METRIC_UNITS = Object.freeze({
  temperature: '℃',
  humidity: '%',
  light: 'lx',
})

module.exports = {
  METRICS,
  METRIC_UNITS,
}

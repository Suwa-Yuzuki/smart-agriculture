<template>
  <div ref="chartElement" class="echart" :style="{ height }" />
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts'

const props = defineProps({
  option: {
    type: Object,
    default: () => ({}),
  },
  height: {
    type: String,
    default: '320px',
  },
})

const chartElement = ref(null)
let chart = null
let resizeObserver = null

function resizeChart() {
  chart?.resize()
}

onMounted(() => {
  chart = echarts.init(chartElement.value, {
    color: ['#00856b', '#567bd6', '#eca233', '#9369c9', '#dc6257', '#39a9b7'],
    textStyle: { fontFamily: 'Segoe UI, Microsoft YaHei, sans-serif', color: '#55687b' },
    categoryAxis: { axisLine: { lineStyle: { color: '#dce3ec' } } },
    valueAxis: { splitLine: { lineStyle: { color: '#edf1f5', type: 'dashed' } } },
    bar: { itemStyle: { borderRadius: [5, 5, 0, 0] } },
  })
  chart.setOption(props.option || {})
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resizeChart)
    resizeObserver.observe(chartElement.value)
  }
  window.addEventListener('resize', resizeChart)
})

watch(
  () => props.option,
  (option) => {
    chart?.setOption(option || {}, true)
  },
  { deep: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('resize', resizeChart)
  resizeObserver?.disconnect()
  chart?.dispose()
  chart = null
})
</script>

<style scoped>
.echart {
  width: 100%;
  min-height: 180px;
}
</style>

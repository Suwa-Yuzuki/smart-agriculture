<template>
  <div class="metrics">
    <section v-for="group in groups" :key="group.main.label">
      <el-icon class="metric-symbol"><component :is="group.icon" /></el-icon>
      <button
        :disabled="!group.main.to"
        :title="group.main.hint"
        class="primary-metric"
        :class="{ date: group.main.hint !== undefined }"
        @click="visit(group.main)"
      >
        <span>{{ group.main.label }}</span>
        <strong :class="{ attention: group.main.alert }">{{ group.main.value }}</strong>
      </button>
      <div class="related">
        <button
          v-for="stat in group.related"
          :key="stat.label"
          :title="stat.hint"
          :disabled="!stat.to"
          @click="visit(stat)"
        >
          {{ stat.label }} <b :class="{ attention: stat.alert }">{{ stat.value }}</b>
        </button>
        <span v-if="group.related[0]?.hint">{{ group.related[0].hint }}</span>
      </div>
    </section>
  </div>
</template>
<script setup>
import { useRouter } from 'vue-router'
const router = useRouter()
defineProps({ groups: { type: Array, required: true } })
function visit(stat) {
  if (stat.to) router.push(stat.to)
}
</script>
<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
section {
  position: relative;
  padding: 18px 20px;
  border-radius: 15px;
  background: white;
  border: 1px solid var(--line);
  min-width: 0;
  --tint: #def6ee;
  --ink: #008262;
}
section:nth-child(2) {
  --tint: #e9f0ff;
  --ink: #436eca;
}
section:nth-child(3) {
  --tint: #fff2dc;
  --ink: #c36c09;
}
section:nth-child(4) {
  --tint: #efebff;
  --ink: #7656c6;
}
.metric-symbol {
  position: absolute;
  right: 16px;
  top: 16px;
  width: 37px;
  height: 37px;
  border-radius: 12px;
  background: var(--tint);
  color: var(--ink);
  font-size: 21px;
  pointer-events: none;
}
button {
  border: 0;
  background: none;
  font: inherit;
  padding: 0;
  color: #61707f;
  text-align: left;
  overflow-wrap: anywhere;
}
button:enabled {
  cursor: pointer;
}
button:enabled:hover,
button:enabled:hover strong {
  color: var(--el-color-primary);
}
.primary-metric {
  width: 100%;
  display: grid;
  gap: 9px;
  font-size: 14px;
}
.primary-metric span {
  padding-right: 38px;
}
strong {
  color: #15262f;
  font-size: clamp(24px, 2.3vw, 36px);
  letter-spacing: -0.03em;
  line-height: 1.2;
}
.date strong {
  font-size: clamp(20px, 1.85vw, 32px);
}
.related {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 12px;
  font-size: 12px;
  margin-top: 10px;
  min-height: 17px;
}
.related b {
  color: #2d4048;
  margin-left: 3px;
  font-size: 13px;
}
.attention,
.related .attention {
  color: #c4561b;
}
@media (max-width: 1100px) {
  .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
}
@media (max-width: 600px) {
  section {
    padding: 14px;
  }
  .metric-symbol {
    right: 10px;
    top: 10px;
    width: 26px;
    height: 26px;
    font-size: 16px;
    border-radius: 8px;
  }
  .primary-metric {
    font-size: 13px;
  }
  .primary-metric span {
    padding-right: 24px;
  }
}
</style>

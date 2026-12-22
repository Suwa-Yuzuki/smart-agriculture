<template>
  <el-card shadow="never" class="filter-panel">
    <button class="filter-trigger" :aria-expanded="open" @click="open = !open">
      <el-icon><Filter /></el-icon>
      <strong>{{ title }}</strong>
      <span v-if="activeCount">已选 {{ activeCount }} 项</span>
      <small>{{ open ? '收起' : '展开' }}筛选</small>
      <el-icon><ArrowUp v-if="open" /><ArrowDown v-else /></el-icon>
    </button>
    <div v-show="open" class="filter-options"><slot /></div>
  </el-card>
</template>
<script setup>
import { ref, computed } from 'vue'
import { Filter, ArrowUp, ArrowDown } from '@element-plus/icons-vue'
const props = defineProps({ title: String, filters: Object })
const open = ref(!window.matchMedia('(max-width:680px)').matches)
const activeCount = computed(
  () =>
    Object.values(props.filters).filter((v) =>
      Array.isArray(v) ? v.length : v != null && v !== '',
    ).length,
)
</script>
<style scoped>
.filter-trigger {
  display: flex;
  gap: 10px;
  width: 100%;
  align-items: center;
  cursor: pointer;
  color: #192e3c;
  background: none;
  border: none;
  padding: 0;
  font-size: 15px;
}
.filter-trigger .el-icon:first-child {
  color: var(--el-color-primary);
  font-size: 18px;
}
.filter-trigger span {
  font-size: 12px;
  color: var(--el-color-primary);
}
.filter-trigger small {
  margin-left: auto;
  color: #607181;
}
.filter-options {
  margin-top: 16px;
}
.filter-options :deep(.toolbar-left) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
  gap: 12px;
  flex: 1;
}
.filter-options
  :deep(.toolbar-left > :is(.filter-select, .filter-select.wide, .date-range, .keyword-input)) {
  width: 100%;
  min-width: 0;
}
.filter-options :deep(.toolbar-left > .date-range) {
  grid-column: span 2;
}
.filter-options :deep(.toolbar-left > .el-button) {
  margin: 0;
}
@media (max-width: 430px) {
  .filter-options :deep(.toolbar-left) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .filter-options :deep(.keyword-input) {
    grid-column: span 2;
  }
}
</style>

<template>
  <el-card shadow="never" class="module-card">
    <StatisticsPanel />
  </el-card>
</template>

<script setup>
import StatisticsPanel from '@/components/StatisticsPanel.vue'
</script>

<style scoped>
.module-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}
</style>

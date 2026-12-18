<template>
  <el-card shadow="never" class="module-card">
    <ThresholdPanel />
  </el-card>
</template>

<script setup>
import ThresholdPanel from '@/components/ThresholdPanel.vue'
</script>

<style scoped>
.module-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}
</style>

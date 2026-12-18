<template>
  <el-card shadow="never" class="module-card">
    <WarningPanel />
  </el-card>
</template>

<script setup>
import WarningPanel from '@/components/WarningPanel.vue'
</script>

<style scoped>
.module-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}
</style>

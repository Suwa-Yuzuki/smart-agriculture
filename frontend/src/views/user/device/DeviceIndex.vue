<template>
  <el-card shadow="never" class="module-card">
    <DevicePanel />
  </el-card>
</template>

<script setup>
import DevicePanel from '@/components/DevicePanel.vue'
</script>

<style scoped>
.module-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}
</style>

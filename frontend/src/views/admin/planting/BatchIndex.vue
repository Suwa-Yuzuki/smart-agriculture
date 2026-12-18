<template>
  <div class="management-page">
    <el-card shadow="never" class="page-card">
      <PlantingBatchesPanel />
    </el-card>
  </div>
</template>

<script setup>
import PlantingBatchesPanel from '@/components/PlantingBatchesPanel.vue'
</script>

<style scoped>
.management-page {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}
</style>

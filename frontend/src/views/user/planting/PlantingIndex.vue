<template>
  <div class="planting-page">
    <el-card shadow="never" class="page-card">
      <el-tabs v-model="activeTab" class="planting-tabs">
        <el-tab-pane label="种植计划" name="plans" lazy>
          <PlantingPlansPanel />
        </el-tab-pane>
        <el-tab-pane label="种植批次" name="batches" lazy>
          <PlantingBatchesPanel />
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import PlantingBatchesPanel from '@/components/PlantingBatchesPanel.vue'
import PlantingPlansPanel from '@/components/PlantingPlansPanel.vue'

const activeTab = ref('plans')
</script>

<style scoped>
.planting-page {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.planting-tabs :deep(.el-tabs__header) {
  margin-bottom: 18px;
}
</style>

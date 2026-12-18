<template>
  <div class="farming-page">
    <el-card shadow="never" class="page-card">
      <el-tabs v-model="activeTab" class="farming-tabs">
        <el-tab-pane label="农事记录" name="farming" lazy>
          <FarmingRecordsPanel />
        </el-tab-pane>
        <el-tab-pane label="采收记录" name="harvest" lazy>
          <HarvestRecordsPanel />
        </el-tab-pane>
        <el-tab-pane label="批次追溯" name="trace" lazy>
          <PlantingBatchesPanel trace-only />
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import FarmingRecordsPanel from '@/components/FarmingRecordsPanel.vue'
import HarvestRecordsPanel from '@/components/HarvestRecordsPanel.vue'
import PlantingBatchesPanel from '@/components/PlantingBatchesPanel.vue'

const activeTab = ref('farming')
</script>

<style scoped>
.farming-page {
  display: grid;
  gap: 16px;
}

.page-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.farming-tabs :deep(.el-tabs__header) {
  margin-bottom: 18px;
}
</style>

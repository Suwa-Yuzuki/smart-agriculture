<template>
  <el-drawer v-model="visible" size="560px">
    <template #header>
      <div class="drawer-heading">
        <div>
          <span class="drawer-kicker">作物档案</span>
          <h3>{{ crop?.name || '作物详情' }}</h3>
        </div>
        <el-tag v-if="crop" :type="crop.status === 'active' ? 'success' : 'info'">
          {{ crop.status === 'active' ? '启用' : '停用' }}
        </el-tag>
      </div>
    </template>

    <div v-if="crop" class="crop-detail-body">
      <div class="summary-grid">
        <div>
          <span>所属分类</span>
          <strong>{{ crop.categoryName || '-' }}</strong>
        </div>
        <div>
          <span>品种</span>
          <strong>{{ crop.variety || '-' }}</strong>
        </div>
        <div>
          <span>生长周期</span>
          <strong>{{ crop.growthCycleDays ? `${crop.growthCycleDays} 天` : '-' }}</strong>
        </div>
      </div>

      <section class="detail-section">
        <h4>适种条件</h4>
        <div class="condition-grid">
          <div class="condition-item">
            <span>适宜温度</span>
            <strong>
              {{ formatRange(crop.suitableTempMin, crop.suitableTempMax, '℃') }}
            </strong>
          </div>
          <div class="condition-item">
            <span>适宜湿度</span>
            <strong>
              {{ formatRange(crop.suitableHumidityMin, crop.suitableHumidityMax, '%') }}
            </strong>
          </div>
          <div class="condition-item">
            <span>适宜光照</span>
            <strong>
              {{ formatRange(crop.suitableLightMin, crop.suitableLightMax, ' lx') }}
            </strong>
          </div>
        </div>
      </section>

      <section class="detail-section">
        <h4>种植要求</h4>
        <p class="requirements-text">{{ crop.requirements || '暂无种植要求说明' }}</p>
      </section>

      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="仅供参考，不参与预警判断"
        description="环境预警仅使用环境阈值配置中的有效阈值，作物种植要求不参与预警判断。"
      />
    </div>

    <el-empty v-else description="暂无作物信息" :image-size="80" />
  </el-drawer>
</template>

<script setup>
import { computed } from 'vue'
import { formatRange } from '@/utils/format'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  crop: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:modelValue'])

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})
</script>

<style scoped>
.drawer-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-right: 16px;
}

.drawer-kicker {
  display: block;
  margin-bottom: 5px;
  color: #8fa297;
  font-size: 12px;
  letter-spacing: 1px;
}

.drawer-heading h3 {
  margin: 0;
  color: #203d2e;
  font-size: 20px;
}

.crop-detail-body {
  display: grid;
  gap: 22px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.summary-grid > div {
  padding: 14px;
  border-radius: 12px;
  background: #f5f9f6;
}

.summary-grid span,
.condition-item span {
  display: block;
  margin-bottom: 6px;
  color: #8a9d92;
  font-size: 12px;
}

.summary-grid strong {
  color: #254736;
  font-size: 14px;
  word-break: break-word;
}

.detail-section h4 {
  margin: 0 0 12px;
  color: #254736;
  font-size: 15px;
}

.condition-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
}

.condition-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 12px 14px;
  border: 1px solid #e7efea;
  border-radius: 10px;
  background: #ffffff;
}

.condition-item span {
  margin: 0;
}

.condition-item strong {
  color: #2f7d4f;
  font-size: 14px;
  text-align: right;
}

.requirements-text {
  margin: 0;
  padding: 14px;
  border-radius: 10px;
  background: #f7faf8;
  color: #53685c;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-wrap;
}

@media (max-width: 560px) {
  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>

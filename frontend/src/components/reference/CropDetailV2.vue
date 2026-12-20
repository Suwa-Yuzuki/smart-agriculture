<template>
  <el-drawer
    :model-value="modelValue"
    size="700px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template #header>
      <div class="drawer-header">
        <div>
          <span class="kicker">作物档案</span>
          <h3>{{ crop?.name || '作物详情' }}<template v-if="crop?.variety">（{{ crop.variety }}）</template></h3>
        </div>
        <div class="header-tags">
          <el-tag v-if="crop" :type="crop.status === 'active' ? 'success' : 'info'" size="small">
            {{ crop.status === 'active' ? '启用' : '停用' }}
          </el-tag>
          <el-tag v-if="referenceVersion" type="info" size="small" effect="plain">
            {{ referenceVersion }}
          </el-tag>
        </div>
      </div>
    </template>

    <div v-loading="loading" class="detail-body">
      <template v-if="crop">
        <div class="summary-grid">
          <div>
            <span>所属分类</span>
            <strong>{{ crop.categoryName || '-' }}</strong>
          </div>
          <div>
            <span>品种 / 类型</span>
            <strong>{{ crop.variety || '-' }}</strong>
          </div>
          <div>
            <span>生长周期</span>
            <strong>{{ crop.growthCycleDays ? `${crop.growthCycleDays} 天` : '-' }}</strong>
          </div>
          <div>
            <span>预计亩产</span>
            <strong>{{ yieldText }}</strong>
          </div>
        </div>

        <section class="detail-section">
          <h4>12项适种条件</h4>
          <div class="condition-grid">
            <div v-for="item in conditionRows" :key="item.key" class="condition-item">
              <span>{{ item.label }}</span>
              <strong>{{ item.text }}</strong>
            </div>
          </div>
          <p class="note">
            数值型条件（温度、湿度、光照、氧气、二氧化碳、气压、pH、风速、降雨量）用于受控环境阈值自动带入；水分、土壤、养分仅保存文字说明。降雨量为年降水量。
          </p>
        </section>

        <section class="detail-section">
          <h4>种植要求</h4>
          <p class="requirements-text">{{ crop.requirements || '暂无种植要求说明' }}</p>
        </section>

        <section class="detail-section">
          <h4>适用种植方式（4类6种）</h4>
          <div v-if="plantingMethodGroups.length > 0" class="method-groups">
            <div v-for="group in plantingMethodGroups" :key="group.label" class="method-group">
              <span>{{ group.label }}</span>
              <div class="method-tags">
                <el-tag
                  v-for="method in group.methods"
                  :key="method.methodCode"
                  size="small"
                  effect="plain"
                  type="success"
                >
                  {{ plantingMethodLabel(method.methodCode) }}
                </el-tag>
              </div>
            </div>
          </div>
          <el-empty v-else description="暂无种植方式推荐数据" :image-size="60" />

          <template v-if="cityRecommendations.length > 0">
            <div class="sub-title">城市推荐</div>
            <div class="city-list">
              <div v-for="city in cityRecommendations" :key="city.city" class="city-item">
                <strong>{{ city.city }}</strong>
                <span>
                  {{ city.methods.map((method) => plantingMethodLabel(method)).join('、') }}
                </span>
              </div>
            </div>
          </template>
        </section>

        <section class="detail-section">
          <h4>B农事模板（docB）</h4>
          <el-table
            v-if="templates.length > 0"
            :data="templates"
            size="small"
            border
            empty-text="暂无农事模板"
          >
            <el-table-column label="日序" width="72">
              <template #default="{ row }">{{ row.dayOffset ?? '-' }}</template>
            </el-table-column>
            <el-table-column label="农事类型" width="96">
              <template #default="{ row }">
                <el-tag :type="farmingOperationTag(row.operationType)" size="small">
                  {{ farmingOperationLabel(row.operationType) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="作业内容" min-width="140" show-overflow-tooltip>
              <template #default="{ row }">{{ row.content || '-' }}</template>
            </el-table-column>
            <el-table-column label="物料" min-width="105">
              <template #default="{ row }">{{ row.material || '-' }}</template>
            </el-table-column>
            <el-table-column label="每亩用量" width="125">
              <template #default="{ row }">{{ templateAmount(row) }}</template>
            </el-table-column>
            <el-table-column label="版本" width="85">
              <template #default="{ row }">{{ row.referenceVersion || '-' }}</template>
            </el-table-column>
          </el-table>
          <el-empty v-else description="暂无B农事模板" :image-size="60" />
          <p class="note">
            模板来自文档B，以种植日期为第0天；播种量在原文档中未提供，不自动推断；除草模板按人工/机械除草 0 kg/亩处理，不生成化学除草剂用量。
          </p>
        </section>
      </template>
      <el-empty v-else-if="!loading" description="暂无作物信息" :image-size="80" />
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as cropsApi from '@/api/crops'
import { formatNumber, listOf, pick } from '@/utils/list'
import { loadClimateOptions } from '@/utils/options'
import {
  CONDITION_KEYS,
  PLANTING_METHOD_OPTIONS,
  farmingOperationLabel,
  farmingOperationTag,
  formatRangeValue,
  isNumericCondition,
  plantingMethodLabel,
} from '@/utils/v2'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  cropSource: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue'])

const loading = ref(false)
const detail = ref(null)
const templates = ref([])
const methodEntries = ref([])
const cityNameMap = ref({})

const currentCrop = computed(() => ({ ...(props.cropSource || {}), ...(detail.value || {}) }))
const crop = computed(() => currentCrop.value)
const referenceVersion = computed(() => currentCrop.value.referenceVersion || '')
const yieldText = computed(() => {
  const item = currentCrop.value
  const mean = item.yieldMean
  const min = item.yieldMin
  const max = item.yieldMax
  if (mean === null || mean === undefined) return '-'
  if (min === null || min === undefined || min === '') return `${formatNumber(mean)} kg/亩`
  if (max === null || max === undefined || max === '') return `${formatNumber(mean)} kg/亩`
  return `${formatNumber(mean)}（${formatNumber(min)}—${formatNumber(max)}）kg/亩`
})

const conditionRows = computed(() => {
  const conditions = listOf(
    detail.value?.conditions || currentCrop.value.conditions || currentCrop.value.cropConditions,
  )
  return CONDITION_KEYS.map((item) => {
    const found = conditions.find(
      (condition) =>
        (condition.conditionKey || condition.condition_key || condition.key) === item.key,
    )
    let text = '-'
    if (found) {
      if (isNumericCondition(item.key)) {
        const min = pick(found, ['minValue', 'min_value', 'lowerValue', 'lower_value'])
        const max = pick(found, ['maxValue', 'max_value', 'upperValue', 'upper_value'])
        text =
          min === undefined && max === undefined
            ? String(found.rawValue ?? found.raw_value ?? '-')
            : formatRangeValue(min, max, found.unit || item.unit)
      } else {
        text = String(found.rawValue ?? found.raw_value ?? found.value ?? '-')
      }
    }
    return { key: item.key, label: item.label, text }
  })
})

const plantingMethodGroups = computed(() => {
  const entries = methodEntries.value
  if (entries.length === 0) return []
  const recommended = entries.filter(
    (entry) => entry.scope !== 'city' && entry.isRecommended !== false && entry.is_recommended !== 0,
  )
  const methodCodes = [...new Set(recommended.map((entry) => entry.methodCode || entry.method).filter(Boolean))]
  if (methodCodes.length === 0) {
    // 未区分 scope 时按通用方法展示。
    const allCodes = [...new Set(entries.map((entry) => entry.methodCode || entry.method).filter(Boolean))]
    return groupMethods(allCodes)
  }
  return groupMethods(methodCodes)
})

const cityRecommendations = computed(() => {
  const entries = methodEntries.value
  const cityEntries = entries.filter((entry) => entry.scope === 'city' && entry.climateLocationId)
  const map = new Map()
  cityEntries.forEach((entry) => {
    const cityName =
      entry.climateLocationName ||
      entry.climateName ||
      entry.cityName ||
      cityNameMap.value[entry.climateLocationId] ||
      `气候场景#${entry.climateLocationId}`
    if (!map.has(cityName)) map.set(cityName, [])
    const code = entry.methodCode || entry.method
    if (code && !map.get(cityName).includes(code)) map.get(cityName).push(code)
  })
  return Array.from(map.entries()).map(([city, methods]) => ({ city, methods }))
})

function groupMethods(codes) {
  const groups = new Map()
  PLANTING_METHOD_OPTIONS.forEach((option) => {
    if (!codes.includes(option.value)) return
    if (!groups.has(option.group)) groups.set(option.group, [])
    groups.get(option.group).push({ methodCode: option.value })
  })
  return Array.from(groups.entries()).map(([label, methods]) => ({ label, methods }))
}

function templateAmount(row) {
  if (row.operationType === 'sowing') {
    return row.amountPerMu === null || row.amountPerMu === undefined || row.amountPerMu === ''
      ? '未提供（手填）'
      : `${formatNumber(row.amountPerMu)} ${row.amountUnit || 'kg/亩'}`
  }
  if (row.operationType === 'weeding') {
    return `0 ${row.amountUnit || 'kg/亩'}（人工/机械）`
  }
  if (row.amountPerMu === null || row.amountPerMu === undefined) return '-'
  return `${formatNumber(row.amountPerMu)} ${row.amountUnit || 'kg/亩'}`
}

async function loadDetail() {
  const source = props.cropSource
  if (!source?.id) return
  loading.value = true
  detail.value = null
  templates.value = []
  methodEntries.value = listOf(source.plantingMethods || source.planting_methods)
  try {
    const [data, templateData, climates] = await Promise.all([
      cropsApi.getCrop(source.id).catch(() => null),
      cropsApi
        .getCropOperationTemplates(source.id)
        .catch(() => null),
      loadClimateOptions().catch(() => []),
    ])
    if (Array.isArray(climates)) {
      cityNameMap.value = Object.fromEntries(climates.map((climate) => [climate.id, climate.name]))
    }
    if (data) {
      const item = data.crop || data
      detail.value = item
      const methods = listOf(item.plantingMethods || item.planting_methods || data.plantingMethods)
      if (methods.length > 0) methodEntries.value = methods
    }
    if (templateData) {
      templates.value = listOf(
        templateData.templates || templateData.operationTemplates || templateData,
      )
    }
  } catch (error) {
    ElMessage.error(error.message || '加载作物详情失败')
  } finally {
    loading.value = false
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) loadDetail()
  },
)
</script>

<style scoped>
.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-right: 12px;
}

.kicker {
  display: block;
  margin-bottom: 5px;
  color: #8fa297;
  font-size: 12px;
  letter-spacing: 1px;
}

.drawer-header h3 {
  margin: 0;
  color: #203d2e;
  font-size: 20px;
}

.header-tags {
  display: flex;
  gap: 6px;
}

.detail-body {
  display: grid;
  gap: 20px;
  min-height: 240px;
  padding-bottom: 18px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.summary-grid > div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 12px;
  border-radius: 10px;
  background: #f5f9f6;
}

.summary-grid span,
.condition-item span {
  color: #8a9d92;
  font-size: 12px;
}

.summary-grid strong {
  color: #254736;
  font-size: 13px;
  word-break: break-word;
}

.detail-section h4 {
  margin: 0 0 10px;
  color: #254736;
  font-size: 15px;
}

.condition-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}

.condition-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 11px;
  border: 1px solid #e7efea;
  border-radius: 8px;
}

.condition-item strong {
  color: #2f7d4f;
  font-size: 13px;
  text-align: right;
  word-break: break-word;
}

.requirements-text {
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f7faf8;
  color: #53685c;
  font-size: 13px;
  line-height: 1.8;
  white-space: pre-wrap;
}

.method-groups {
  display: grid;
  gap: 8px;
}

.method-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.method-group > span {
  flex: 0 0 108px;
  color: #8a9d92;
  font-size: 12px;
}

.method-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.sub-title {
  margin: 14px 0 8px;
  color: #4c6656;
  font-size: 13px;
  font-weight: 600;
}

.city-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 14px;
}

.city-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f6faf7;
}

.city-item strong {
  color: #2b5a3e;
  font-size: 12px;
}

.city-item span {
  color: #7a8d81;
  font-size: 12px;
}

.note {
  margin: 10px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.7;
}

@media (max-width: 700px) {
  .summary-grid,
  .condition-grid,
  .city-list {
    grid-template-columns: 1fr;
  }
}
</style>

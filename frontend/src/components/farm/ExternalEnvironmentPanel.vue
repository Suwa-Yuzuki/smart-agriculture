<template>
  <div v-loading="loading" class="climate-panel">
    <template v-if="climate">
      <div class="climate-head">
        <div>
          <strong>{{ climate.name || '气候场景' }}</strong>
          <p>{{ climate.description || '城市四季气候与灾害概率，仅用于模拟使用。' }}</p>
        </div>
        <div class="climate-tags">
          <el-tag :type="climate.isBuiltin ? 'success' : 'warning'" size="small" effect="plain">
            {{ climate.isBuiltin ? '内置城市' : '自定义场景' }}
          </el-tag>
          <el-tag v-if="climate.status" :type="climate.status === 'active' ? 'success' : 'info'" size="small">
            {{ climate.status === 'active' ? '启用' : '停用' }}
          </el-tag>
        </div>
      </div>

      <div class="meta-line">
        <span>来源：{{ climate.source || (climate.isBuiltin ? '文档A' : '用户自定义') }}</span>
        <span v-if="climate.referenceVersion">参考版本：{{ climate.referenceVersion }}</span>
        <span v-if="climate.ownerUserName">创建人：{{ climate.ownerUserName }}</span>
      </div>

      <template v-if="seasonRows.length > 0">
        <div class="section-title">四季气候指标</div>
        <el-table :data="seasonRows" size="small" border>
          <el-table-column label="季节" width="64" prop="seasonLabel" />
          <el-table-column
            v-for="field in CLIMATE_SEASON_FIELDS"
            :key="field.key"
            :label="`${field.label}${field.unit ? '（' + field.unit + '）' : ''}`"
            width="100"
          >
            <template #default="{ row }">{{ formatNumber(row[field.key]) }}</template>
          </el-table-column>
        </el-table>
      </template>
      <el-empty v-else description="暂无四季气候数据" :image-size="60" />

      <template v-if="hazardRows.length > 0">
        <div class="section-title">六类灾害季节概率（%）</div>
        <el-table :data="hazardRows" size="small" border>
          <el-table-column label="季节" width="64" prop="seasonLabel" />
          <el-table-column
            v-for="field in CLIMATE_HAZARD_FIELDS"
            :key="field.key"
            :label="field.label"
            width="80"
          >
            <template #default="{ row }">{{ formatNumber(row[field.key]) }}</template>
          </el-table-column>
        </el-table>
      </template>
      <el-empty v-else description="暂无灾害概率数据" :image-size="60" />

      <p class="climate-note">
        外部环境与城市灾害概率由时间推进按季节读取，不在此重复录入；人工气候干预种植与无土栽培不受外部环境及城市灾害影响，设施栽培仍受其影响。
        外部环境与设施环境需完成相应模拟侦测器配置后才能监测；露天种植直接使用外部气候侦测器。
      </p>
    </template>
    <el-empty v-else-if="!loading" description="当前农场尚未关联气候场景" :image-size="72" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { formatNumber } from '@/utils/list'
import {
  CLIMATE_HAZARD_FIELDS,
  CLIMATE_SEASON_FIELDS,
  SEASON_OPTIONS,
  labelOf,
} from '@/utils/v2'

const props = defineProps({
  climate: { type: Object, default: null },
  loading: { type: Boolean, default: false },
})

function normalizeRows(source, type) {
  if (!source) return []
  let rows = []
  if (Array.isArray(source)) rows = source
  else if (typeof source === 'object') {
    rows = Object.entries(source).map(([season, value]) => ({
      season,
      ...(typeof value === 'object' && value ? value : {}),
    }))
  } else {
    return []
  }
  return rows.map((row) => ({
    ...row,
    seasonLabel: labelOf(SEASON_OPTIONS, row.season || row.seasonCode || row.name, row.season || '-'),
    type,
  }))
}

const seasonRows = computed(() => {
  const climate = props.climate
  if (!climate) return []
  const source =
    climate.seasons ||
    climate.seasonProfiles ||
    climate.climateSeasons ||
    climate.season_profiles ||
    climate.seasonData
  return normalizeRows(source, 'season')
})

const hazardRows = computed(() => {
  const climate = props.climate
  if (!climate) return []
  const source =
    climate.hazards ||
    climate.hazardProfiles ||
    climate.climateHazards ||
    climate.hazard_profiles ||
    climate.hazardData
  return normalizeRows(source, 'hazard')
})
</script>

<style scoped>
.climate-panel {
  min-height: 120px;
}

.climate-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.climate-head strong {
  color: #234634;
  font-size: 16px;
}

.climate-head p {
  margin: 5px 0 0;
  color: #809188;
  font-size: 12px;
  line-height: 1.6;
}

.climate-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.meta-line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 12px 0;
  color: #8a9c91;
  font-size: 12px;
}

.section-title {
  margin: 14px 0 8px;
  color: #355543;
  font-size: 13px;
  font-weight: 600;
}

.climate-note {
  margin: 14px 0 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f3f8f4;
  color: #74887b;
  font-size: 12px;
  line-height: 1.7;
}
</style>

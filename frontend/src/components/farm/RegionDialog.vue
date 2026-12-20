<template>
  <el-dialog
    :model-value="modelValue"
    :title="region ? '编辑区域' : '新增区域'"
    width="720px"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <div class="form-grid">
        <el-form-item label="一级分类">
          <el-select
            v-model="categoryId"
            clearable
            filterable
            placeholder="按分类筛选作物"
            style="width: 100%"
            @change="handleCategoryChange"
          >
            <el-option
              v-for="category in categories"
              :key="category.id"
              :label="category.name"
              :value="category.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="作物" prop="cropId">
          <el-select
            v-model="form.cropId"
            filterable
            placeholder="搜索并选择作物"
            :loading="cropsLoading"
            style="width: 100%"
            @change="handleCropChange"
          >
            <el-option
              v-for="crop in filteredCrops"
              :key="crop.id"
              :label="`${crop.name}${crop.variety ? `（${crop.variety}）` : ''}`"
              :value="crop.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="面积（亩）" prop="area">
          <el-input-number
            v-model="form.area"
            :min="0.01"
            :max="maxArea"
            :precision="2"
            :step="0.5"
            :value-on-clear="null"
            controls-position="right"
            style="width: 100%"
          />
          <p class="field-hint">
            当前可用面积 {{ formatNumber(availableArea) }} 亩（农场总面积
            {{ formatNumber(totalArea) }} 亩），保存时由服务端再次校验。
          </p>
        </el-form-item>
        <el-form-item label="种植模式" prop="plantingMethod">
          <el-select v-model="form.plantingMethod" placeholder="请选择种植模式" style="width: 100%">
            <el-option-group
              v-for="group in methodGroups"
              :key="group.label"
              :label="group.label"
            >
              <el-option
                v-for="method in group.options"
                :key="method.value"
                :label="method.label"
                :value="method.value"
              />
            </el-option-group>
          </el-select>
        </el-form-item>
        <el-form-item v-if="needsCarrier" label="承载设施" prop="carrierFacility">
          <el-select
            v-model="form.carrierFacility"
            clearable
            placeholder="请选择承载设施"
            style="width: 100%"
          >
            <el-option label="设施大棚" value="protected_cultivation" />
            <el-option label="人工气候室" value="climate_controlled" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="region" label="区域状态" prop="status">
          <el-select v-model="form.status" style="width: 100%">
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
        </el-form-item>
      </div>

      <el-form-item label="种植注意事项" prop="plantingNotes">
        <el-input
          v-model="form.plantingNotes"
          type="textarea"
          :rows="3"
          maxlength="1000"
          show-word-limit
          placeholder="默认带入作物档案中的种植要求，可按实际补充"
        />
      </el-form-item>

      <div v-if="!region && selectedCrop" class="preview-box">
        <div>
          <span>显示名预览</span>
          <strong>{{ displayPreview }}</strong>
        </div>
        <el-alert
          v-if="genericWarning"
          type="warning"
          :closable="false"
          show-icon
          :title="`“${selectedCrop.variety}”为泛化品种词，不进入显示名；保存后卡片将显示泛化警告。`"
        />
        <p class="field-hint">
          最终显示名由服务端生成：同一农场重复选择相同作物时按 [A区]、[B区]… 顺延。
        </p>
      </div>
    </el-form>
    <template #footer>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import * as cropCategoriesApi from '@/api/cropCategories'
import * as cropsApi from '@/api/crops'
import * as farmRegionsApi from '@/api/farmRegions'
import { formatNumber, listOf, loadAllPages } from '@/utils/list'
import {
  GENERIC_VARIETY_TERMS,
  PLANTING_METHOD_OPTIONS,
  isGenericTerm,
  plantingMethodOption,
  previewRegionName,
} from '@/utils/v2'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  farmId: { type: [Number, String], required: true },
  region: { type: Object, default: null },
  remainingArea: { type: Number, default: 0 },
  totalArea: { type: Number, default: 0 },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const formRef = ref()
const saving = ref(false)
const categories = ref([])
const crops = ref([])
const cropsLoading = ref(false)
const categoryId = ref(null)

const form = reactive({
  cropId: null,
  area: null,
  plantingMethod: 'open_field',
  carrierFacility: '',
  plantingNotes: '',
  status: 'active',
})

const rules = {
  cropId: [{ required: true, message: '请选择作物', trigger: 'change' }],
  area: [{ required: true, message: '请输入面积', trigger: ['blur', 'change'] }],
  plantingMethod: [{ required: true, message: '请选择种植模式', trigger: 'change' }],
  carrierFacility: [
    {
      validator: (_rule, value, callback) => {
        if (needsCarrier.value && !value) callback(new Error('无土栽培需指定承载设施'))
        else callback()
      },
      trigger: 'change',
    },
  ],
  plantingNotes: [{ max: 1000, message: '种植注意事项不能超过 1000 个字符', trigger: 'blur' }],
}

const editing = computed(() => Boolean(props.region?.id))
const ownArea = computed(() => Number(props.region?.area || 0))
// 编辑时自身原面积计入可用面积。
const availableArea = computed(() => Number(props.remainingArea || 0) + ownArea.value)
const maxArea = computed(() => Math.max(availableArea.value, 0.01))

const methodGroups = computed(() => {
  const groups = new Map()
  PLANTING_METHOD_OPTIONS.forEach((option) => {
    if (!groups.has(option.group)) groups.set(option.group, [])
    groups.get(option.group).push(option)
  })
  return Array.from(groups.entries()).map(([label, options]) => ({ label, options }))
})

const needsCarrier = computed(() => {
  const option = plantingMethodOption(form.plantingMethod)
  return ['hydroponics', 'aeroponics', 'substrate'].includes(option?.value)
})

const filteredCrops = computed(() => {
  if (!categoryId.value) return crops.value
  return crops.value.filter((crop) => String(crop.categoryId) === String(categoryId.value))
})

const selectedCrop = computed(() => crops.value.find((crop) => crop.id === form.cropId) || null)
const genericWarning = computed(() =>
  Boolean(selectedCrop.value?.variety && isGenericTerm(selectedCrop.value.variety, GENERIC_VARIETY_TERMS)),
)
const displayPreview = computed(() => {
  if (!selectedCrop.value) return '-'
  const base = previewRegionName(selectedCrop.value, GENERIC_VARIETY_TERMS)
  return base || '-'
})

function close() {
  emit('update:modelValue', false)
}

function handleCategoryChange() {
  if (form.cropId && !filteredCrops.value.some((crop) => crop.id === form.cropId)) {
    form.cropId = null
  }
}

function handleCropChange() {
  if (editing.value) return
  const crop = selectedCrop.value
  if (crop) form.plantingNotes = crop.requirements || ''
}

async function loadOptions() {
  cropsLoading.value = true
  try {
    const [categoryData, cropList] = await Promise.all([
      cropCategoriesApi.listCropCategories(),
      loadAllPages((params) => cropsApi.listCrops(params)),
    ])
    categories.value = listOf(categoryData)
    crops.value = cropList
  } catch (error) {
    ElMessage.error(error.message || '加载作物档案失败')
  } finally {
    cropsLoading.value = false
  }
}

function resetForm() {
  const region = props.region
  categoryId.value = null
  Object.assign(form, {
    cropId: region?.cropId ?? null,
    area: region?.area ?? null,
    plantingMethod: region?.plantingMethod || 'open_field',
    carrierFacility: region?.carrierFacility || '',
    plantingNotes: region?.plantingNotes || '',
    status: region?.status || 'active',
  })
  nextTick(() => formRef.value?.clearValidate())
}

async function save() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return
  if (!editing.value && form.area > availableArea.value + 1e-9) {
    ElMessage.error(`面积不能超过可用面积 ${formatNumber(availableArea.value)} 亩`)
    return
  }
  saving.value = true
  try {
    const payload = {
      cropId: form.cropId,
      area: form.area,
      plantingMethod: form.plantingMethod,
      plantingNotes: form.plantingNotes.trim(),
    }
    payload.carrierFacility = needsCarrier.value ? form.carrierFacility : null
    if (editing.value) payload.status = form.status
    let data
    if (editing.value) {
      data = await farmRegionsApi.updateFarmRegion(props.region.id, payload)
      ElMessage.success('区域已更新，将生成新的配置版本')
    } else {
      data = await farmRegionsApi.createFarmRegion(props.farmId, payload)
      const name = data?.displayName || data?.region?.displayName
      ElMessage.success(name ? `区域“${name}”已创建` : '区域已创建')
    }
    emit('saved', data)
    close()
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    saving.value = false
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    resetForm()
    loadOptions()
  },
  { immediate: false },
)
</script>

<style scoped>
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.field-hint {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

.preview-box {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid #e8f0ea;
  border-radius: 10px;
  background: #f7faf7;
}

.preview-box > div {
  display: flex;
  align-items: center;
  gap: 14px;
}

.preview-box span {
  color: #8a9c91;
  font-size: 12px;
}

.preview-box strong {
  color: #2c5a40;
  font-size: 16px;
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

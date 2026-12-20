<template>
  <div class="farm-form-grid">
    <el-form-item label="农场名称" prop="name">
      <el-input
        v-model="form.name"
        maxlength="100"
        show-word-limit
        placeholder="请输入农场名称"
        :disabled="disabled"
      />
    </el-form-item>
    <el-form-item label="地理气候环境" prop="climateLocationId">
      <el-select
        v-model="form.climateLocationId"
        filterable
        clearable
        placeholder="选择内置城市或自定义气候场景"
        :disabled="disabled"
        style="width: 100%"
      >
        <el-option
          v-for="climate in climateOptions"
          :key="climate.id"
          :label="`${climate.name}${climate.isBuiltin ? '（内置城市）' : '（自定义场景）'}`"
          :value="climate.id"
        >
          <span>{{ climate.name }}</span>
          <span class="option-note">
            {{ climate.isBuiltin ? '内置城市' : '自定义场景' }}
            <template v-if="climate.status === 'disabled'"> · 已停用</template>
          </span>
        </el-option>
      </el-select>
    </el-form-item>
    <el-form-item label="总面积（亩）" prop="totalArea">
      <el-input-number
        v-model="form.totalArea"
        :min="0.01"
        :max="9999999999.99"
        :precision="2"
        :step="1"
        :value-on-clear="null"
        controls-position="right"
        :disabled="disabled"
        placeholder="最多两位小数"
        style="width: 100%"
      />
    </el-form-item>
    <el-form-item label="负责人" prop="ownerUserId">
      <el-select
        v-if="showOwnerSelect"
        v-model="form.ownerUserId"
        filterable
        placeholder="请选择已启用的普通用户"
        :loading="usersLoading"
        :disabled="disabled"
        style="width: 100%"
      >
        <el-option
          v-for="user in userOptions"
          :key="user.id"
          :label="`${user.name}（${user.username}）`"
          :value="user.id"
        />
      </el-select>
      <el-input v-else :model-value="currentUserName" disabled />
    </el-form-item>
    <el-form-item label="联系方式" prop="contact">
      <el-input
        v-model="form.contact"
        maxlength="50"
        placeholder="默认负责人手机号，可手填或留空"
        :disabled="disabled"
      />
    </el-form-item>
    <el-form-item label="农场状态">
      <el-select v-model="form.status" disabled style="width: 100%">
        <el-option label="启用" value="active" />
        <el-option label="停用" value="disabled" />
      </el-select>
      <p class="field-hint">农场状态由管理端启停操作维护，新建农场默认启用。</p>
    </el-form-item>
    <el-form-item label="农场简介" prop="description" class="farm-form-full">
      <el-input
        v-model="form.description"
        type="textarea"
        :rows="3"
        maxlength="1000"
        show-word-limit
        placeholder="选填，简要描述种植结构、设施条件等"
        :disabled="disabled"
      />
    </el-form-item>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()

const form = defineModel('form', {
  type: Object,
  required: true,
})

const props = defineProps({
  portal: {
    type: String,
    default: 'user',
  },
  climateOptions: {
    type: Array,
    default: () => [],
  },
  userOptions: {
    type: Array,
    default: () => [],
  },
  usersLoading: {
    type: Boolean,
    default: false,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
})

const showOwnerSelect = computed(() => props.portal === 'admin')
const currentUserName = computed(() => {
  const user = authStore.user
  if (!user) return ''
  return `${user.realName || user.username}（${user.username}）`
})
</script>

<style scoped>
.farm-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 18px;
}

.farm-form-full {
  grid-column: 1 / -1;
}

.option-note {
  float: right;
  margin-left: 16px;
  color: #94a49b;
  font-size: 12px;
}

.field-hint {
  width: 100%;
  margin: 6px 0 0;
  color: #94a49b;
  font-size: 12px;
  line-height: 1.6;
}

@media (max-width: 760px) {
  .farm-form-grid {
    grid-template-columns: 1fr;
  }
}
</style>

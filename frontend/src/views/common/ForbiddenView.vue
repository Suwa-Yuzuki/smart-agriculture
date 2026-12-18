<template>
  <div class="status-page">
    <el-result
      icon="warning"
      title="无权限访问"
      sub-title="当前账号没有访问此页面的权限，或该入口未向当前账号开放。"
    >
      <template #extra>
        <el-button type="primary" @click="goHome">返回首页</el-button>
        <el-button @click="router.back()">返回上一页</el-button>
      </template>
    </el-result>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const router = useRouter()
const authStore = useAuthStore()
const homePath = computed(() => (authStore.isAuthenticated ? authStore.homePath : '/login'))

function goHome() {
  router.push(homePath.value)
}
</script>

<style scoped>
.status-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  box-sizing: border-box;
  background: #f4f7f4;
}
</style>

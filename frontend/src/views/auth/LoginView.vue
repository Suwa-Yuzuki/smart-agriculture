<template>
  <AuthShell heading="欢迎回来">
    <nav aria-label="登录入口">
      <router-link to="/login"
        ><el-icon><User /></el-icon>用户登录</router-link
      >
      <router-link to="/admin/login"
        ><el-icon><Key /></el-icon>管理员登录</router-link
      >
    </nav>
    <el-form
      hide-required-asterisk
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      size="large"
      @keyup.enter="handleLogin"
    >
      <el-form-item label="用户名" prop="username">
        <el-input
          v-model="form.username"
          placeholder="请输入用户名"
          autocomplete="username"
          :prefix-icon="User"
        />
      </el-form-item>
      <el-form-item label="密码" prop="password">
        <el-input
          v-model="form.password"
          type="password"
          show-password
          placeholder="请输入密码"
          autocomplete="current-password"
          :prefix-icon="Lock"
        />
      </el-form-item>
      <el-button type="primary" class="submit-button" :loading="loading" @click="handleLogin">
        {{ isAdmin ? '进入管理端' : '登录平台' }}
      </el-button>
    </el-form>

    <div v-if="!isAdmin" class="auth-links">
      还没有账号？<router-link to="/register">立即注册</router-link>
    </div>
    <p v-if="isAdmin" class="login-tip">系统管理员账号首次登录后会被要求修改密码。</p>
  </AuthShell>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Key, Lock, User } from '@element-plus/icons-vue'
import AuthShell from '@/components/AuthShell.vue'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const formRef = ref()
const loading = ref(false)

const isAdmin = computed(() => route.meta.portal === 'admin')
const form = reactive({
  username: typeof route.query.username === 'string' ? route.query.username : '',
  password: '',
})

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

async function handleLogin() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  loading.value = true
  const portal = isAdmin.value ? 'admin' : 'user'
  try {
    const data = await authStore.login({
      username: form.username.trim(),
      password: form.password,
      portal,
    })

    if (data.mustChangePassword) {
      ElMessage.warning('请先修改初始密码')
      await router.replace(`/${portal}/profile`)
      return
    }

    ElMessage.success('登录成功')
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    const target = redirect && redirect.startsWith(`/${portal}/`) ? redirect : authStore.homePath
    await router.replace(target)
  } catch (error) {
    ElMessage.error(error.message || '登录失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
nav {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: #f1f4f5;
  padding: 4px;
  border-radius: 11px;
  margin-bottom: 26px;
}
nav a {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 11px 0;
  border-radius: 8px;
  font-size: 14px;
  color: #626f75;
}
nav .router-link-active {
  background: #fff;
  color: var(--el-color-primary);
  font-weight: 600;
  box-shadow: 0 1px 5px #16292516;
}
.login-tip {
  color: #687875;
  font-size: 13px;
  margin: 20px 0 0;
}
</style>

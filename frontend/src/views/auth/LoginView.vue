<template>
  <AuthShell
    :badge="isAdmin ? '管理端入口' : '用户端入口'"
    :heading="isAdmin ? '管理端登录' : '用户登录'"
    :subtitle="
      isAdmin
        ? '登录后审核农场申请、配置版本与模拟报告，管理用户与角色权限。首次登录需修改初始密码。'
        : '登录后管理农场与区域、开展种植模拟、处理预警并提交模拟报告。'
    "
  >
    <el-form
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

    <div class="auth-links">
      <router-link v-if="!isAdmin" to="/register">没有账号？立即注册</router-link>
      <router-link :to="isAdmin ? '/login' : '/admin/login'">
        {{ isAdmin ? '返回用户端登录' : '管理端登录' }}
      </router-link>
    </div>
    <p v-if="isAdmin" class="login-tip">系统管理员账号首次登录后会被要求修改密码。</p>
  </AuthShell>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Lock, User } from '@element-plus/icons-vue'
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
.submit-button {
  width: 100%;
  height: 44px;
  margin-top: 6px;
  font-weight: 600;
  letter-spacing: 1px;
}

.auth-links {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 22px;
  font-size: 13px;
}

.auth-links a {
  color: #2f7d4f;
  text-decoration: none;
}

.auth-links a:hover {
  color: #1e5f41;
  text-decoration: underline;
}

.login-tip {
  margin: 16px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: #97a59c;
}
</style>

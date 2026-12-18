<template>
  <AuthShell
    badge="新用户注册"
    heading="创建用户账号"
    subtitle="注册成功后自动获得普通用户角色，可进入用户端使用生产业务功能。"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      size="large"
      @keyup.enter="handleRegister"
    >
      <div class="register-grid">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" placeholder="3-30 位中文、字母、数字或下划线" />
        </el-form-item>
        <el-form-item label="姓名 / 昵称" prop="realName">
          <el-input v-model="form.realName" placeholder="请输入姓名或昵称" />
        </el-form-item>
        <el-form-item label="手机号（选填）" prop="phone">
          <el-input v-model="form.phone" placeholder="请输入 11 位手机号" />
        </el-form-item>
        <el-form-item label="邮箱（选填）" prop="email">
          <el-input v-model="form.email" placeholder="请输入邮箱地址" />
        </el-form-item>
        <el-form-item label="密码" prop="password" class="span-2">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            placeholder="8-32 位，至少包含一个字母和一个数字"
            autocomplete="new-password"
          />
        </el-form-item>
        <el-form-item label="确认密码" prop="confirmPassword" class="span-2">
          <el-input
            v-model="form.confirmPassword"
            type="password"
            show-password
            placeholder="请再次输入密码"
            autocomplete="new-password"
          />
        </el-form-item>
      </div>
      <el-button type="primary" class="submit-button" :loading="loading" @click="handleRegister">
        注册账号
      </el-button>
    </el-form>

    <div class="auth-links">
      <span>已有账号？</span>
      <router-link to="/login">返回登录</router-link>
    </div>
  </AuthShell>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import AuthShell from '@/components/AuthShell.vue'
import * as authApi from '@/api/auth'
import { PHONE_PATTERN, USERNAME_PATTERN, passwordPolicyMessage } from '@/utils/validation'

const router = useRouter()
const formRef = ref()
const loading = ref(false)
const form = reactive({
  username: '',
  realName: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
})

function validatePasswordRule(_rule, value, callback) {
  const message = passwordPolicyMessage(value)
  if (message) callback(new Error(message))
  else callback()
}

function validateConfirmPasswordRule(_rule, value, callback) {
  if (value !== form.password) callback(new Error('两次输入的密码不一致'))
  else callback()
}

const rules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    {
      pattern: USERNAME_PATTERN,
      message: '用户名为 3-30 位字母、数字、下划线或中文',
      trigger: 'blur',
    },
  ],
  realName: [
    { required: true, message: '请输入姓名或昵称', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  phone: [
    {
      pattern: PHONE_PATTERN,
      message: '请输入正确的 11 位手机号',
      trigger: 'blur',
    },
  ],
  email: [{ type: 'email', message: '邮箱格式不正确', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { validator: validatePasswordRule, trigger: 'blur' },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入密码', trigger: 'blur' },
    { validator: validateConfirmPasswordRule, trigger: ['blur', 'change'] },
  ],
}

async function handleRegister() {
  const valid = await formRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  loading.value = true
  try {
    await authApi.register({
      username: form.username.trim(),
      realName: form.realName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      password: form.password,
      confirmPassword: form.confirmPassword,
    })
    ElMessage.success('注册成功，请登录')
    await router.replace({ path: '/login', query: { username: form.username.trim() } })
  } catch (error) {
    ElMessage.error(error.message || '注册失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.register-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.span-2 {
  grid-column: 1 / -1;
}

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
  justify-content: center;
  gap: 6px;
  margin-top: 20px;
  font-size: 13px;
  color: #8a9a90;
}

.auth-links a {
  color: #2f7d4f;
  text-decoration: none;
}

.auth-links a:hover {
  color: #1e5f41;
  text-decoration: underline;
}

@media (max-width: 520px) {
  .register-grid {
    grid-template-columns: 1fr;
  }

  .span-2 {
    grid-column: auto;
  }
}
</style>

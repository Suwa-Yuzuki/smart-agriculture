<template>
  <div class="profile-page">
    <section class="profile-head">
      <div class="profile-avatar">{{ avatarText }}</div>
      <div>
        <h2>{{ authStore.displayName || '个人中心' }}</h2>
        <p>
          {{ authStore.user?.username }}
          <span v-if="roleText" class="divider">·</span>
          {{ roleText }}
        </p>
      </div>
    </section>

    <el-alert
      v-if="authStore.mustChangePassword"
      type="warning"
      :closable="false"
      show-icon
      title="请先修改密码"
      description="首次登录或管理员重置密码后，需要先设置新密码。修改成功后请使用新密码重新登录。"
      class="force-tip"
    />

    <el-alert
      v-if="authStore.mustChangePassword && !canChangePassword"
      type="error"
      :closable="false"
      show-icon
      title="当前账号缺少修改密码权限，请联系管理员处理。"
      class="force-tip"
    />

    <div class="profile-grid" :class="{ single: isPasswordOnly }">
      <el-card v-if="showProfileCard" shadow="never" class="profile-card">
        <template #header>
          <div class="card-header">
            <span class="card-title">个人资料</span>
            <span class="card-hint">修改本人姓名与联系方式</span>
          </div>
        </template>
        <el-form
          ref="profileFormRef"
          :model="profileForm"
          :rules="profileRules"
          label-position="top"
        >
          <el-form-item label="用户名">
            <el-input :model-value="authStore.user?.username" disabled />
          </el-form-item>
          <el-form-item label="姓名 / 昵称" prop="realName">
            <el-input v-model="profileForm.realName" placeholder="请输入姓名或昵称" />
          </el-form-item>
          <div class="form-columns">
            <el-form-item label="手机号（选填）" prop="phone">
              <el-input v-model="profileForm.phone" placeholder="请输入 11 位手机号" />
            </el-form-item>
            <el-form-item label="邮箱（选填）" prop="email">
              <el-input v-model="profileForm.email" placeholder="请输入邮箱地址" />
            </el-form-item>
          </div>
          <el-button type="primary" :loading="savingProfile" @click="saveProfile">
            保存资料
          </el-button>
        </el-form>
      </el-card>

      <el-card v-if="showPasswordCard" shadow="never" class="profile-card">
        <template #header>
          <div class="card-header">
            <span class="card-title">
              {{ authStore.mustChangePassword ? '设置新密码' : '修改密码' }}
            </span>
            <span class="card-hint">修改后需要使用新密码重新登录</span>
          </div>
        </template>
        <el-form
          ref="passwordFormRef"
          :model="passwordForm"
          :rules="passwordRules"
          label-position="top"
        >
          <el-form-item label="原密码" prop="oldPassword">
            <el-input
              v-model="passwordForm.oldPassword"
              type="password"
              show-password
              placeholder="请输入当前密码"
              autocomplete="current-password"
            />
          </el-form-item>
          <el-form-item label="新密码" prop="newPassword">
            <el-input
              v-model="passwordForm.newPassword"
              type="password"
              show-password
              placeholder="8-32 位，至少包含一个字母和一个数字"
              autocomplete="new-password"
            />
          </el-form-item>
          <el-form-item label="确认新密码" prop="confirmPassword">
            <el-input
              v-model="passwordForm.confirmPassword"
              type="password"
              show-password
              placeholder="请再次输入新密码"
              autocomplete="new-password"
            />
          </el-form-item>
          <el-button type="primary" :loading="savingPassword" @click="savePassword">
            {{ authStore.mustChangePassword ? '修改密码并重新登录' : '修改密码' }}
          </el-button>
        </el-form>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import * as authApi from '@/api/auth'
import { useAuthStore } from '@/stores/auth'
import { PHONE_PATTERN, passwordPolicyMessage } from '@/utils/validation'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const profileFormRef = ref()
const passwordFormRef = ref()
const savingProfile = ref(false)
const savingPassword = ref(false)

const profileForm = reactive({
  realName: '',
  phone: '',
  email: '',
})
const passwordForm = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
})

const canUpdateProfile = computed(() => authStore.can('profile:update'))
const canChangePassword = computed(() => authStore.can('profile:password'))
const showProfileCard = computed(() => !authStore.mustChangePassword && canUpdateProfile.value)
const showPasswordCard = computed(() => canChangePassword.value)
const isPasswordOnly = computed(() => authStore.mustChangePassword || !canUpdateProfile.value)

const portal = computed(() => (route.path.startsWith('/admin') ? 'admin' : 'user'))
const avatarText = computed(() => (authStore.displayName || '农').slice(0, 1).toUpperCase())
const roleText = computed(() => {
  const roles = authStore.user?.roles || []
  return roles.map((role) => role.name).join('、')
})

const profileRules = {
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
}

function validateNewPassword(_rule, value, callback) {
  const message = passwordPolicyMessage(value)
  if (message) callback(new Error(message))
  else callback()
}

function validateConfirmPassword(_rule, value, callback) {
  if (value !== passwordForm.newPassword) callback(new Error('两次输入的密码不一致'))
  else callback()
}

const passwordRules = {
  oldPassword: [{ required: true, message: '请输入当前密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { validator: validateNewPassword, trigger: 'blur' },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    { validator: validateConfirmPassword, trigger: ['blur', 'change'] },
  ],
}

function syncProfileForm(user) {
  if (!user) return
  profileForm.realName = user.realName || ''
  profileForm.phone = user.phone || ''
  profileForm.email = user.email || ''
}

watch(
  () => authStore.user,
  (user) => syncProfileForm(user),
  { immediate: true },
)

async function saveProfile() {
  const valid = await profileFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  savingProfile.value = true
  try {
    await authApi.updateProfile({
      realName: profileForm.realName.trim(),
      phone: profileForm.phone.trim(),
      email: profileForm.email.trim(),
    })
    await authStore.fetchMe()
    ElMessage.success('个人资料已保存')
  } catch (error) {
    ElMessage.error(error.message || '保存失败，请稍后重试')
  } finally {
    savingProfile.value = false
  }
}

async function savePassword() {
  const valid = await passwordFormRef.value
    .validate()
    .then(() => true)
    .catch(() => false)
  if (!valid) return

  savingPassword.value = true
  try {
    await authApi.changePassword({
      oldPassword: passwordForm.oldPassword,
      newPassword: passwordForm.newPassword,
      confirmPassword: passwordForm.confirmPassword,
    })
    ElMessage.success('密码修改成功，请使用新密码重新登录')
    authStore.clearSession()
    await router.replace(portal.value === 'admin' ? '/admin/login' : '/login')
  } catch (error) {
    ElMessage.error(error.message || '密码修改失败，请稍后重试')
  } finally {
    savingPassword.value = false
  }
}
</script>

<style scoped>
.profile-page {
  display: grid;
  gap: 18px;
}

.profile-head {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 24px 26px;
  border: 1px solid #e7eee9;
  border-radius: 16px;
  background: #ffffff;
}

.profile-avatar {
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 18px;
  color: #1e5f41;
  background: #e7f4eb;
  font-size: 24px;
  font-weight: 700;
}

.profile-head h2 {
  margin: 0 0 7px;
  color: #1d3c2d;
  font-size: 20px;
}

.profile-head p {
  margin: 0;
  color: #8a9a90;
  font-size: 13px;
}

.divider {
  margin: 0 6px;
}

.force-tip {
  border-radius: 12px;
}

.profile-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  align-items: start;
}

.profile-grid.single {
  grid-template-columns: minmax(0, 560px);
}

.profile-card {
  border: 1px solid #e7eee9;
  border-radius: 14px;
}

.card-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.card-title {
  color: #204434;
  font-size: 15px;
  font-weight: 600;
}

.card-hint {
  color: #93a299;
  font-size: 12px;
}

.form-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}

@media (max-width: 960px) {
  .profile-grid {
    grid-template-columns: 1fr;
  }

  .form-columns {
    grid-template-columns: 1fr;
  }
}
</style>

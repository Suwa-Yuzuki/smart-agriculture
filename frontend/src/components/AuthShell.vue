<template>
  <div class="auth-page">
    <div class="auth-card">
      <section class="auth-hero">
        <div class="hero-brand">
          <div class="brand-icon">
            <el-icon :size="28"><Sunny /></el-icon>
          </div>
          <span>{{ platformName }}</span>
        </div>

        <div class="hero-copy">
          <span class="hero-kicker">SMART AGRICULTURE</span>
          <h1>让每一块农田<br />都有数据可依</h1>
          <p>环境监测、智能预警、种植追溯与数据统计，一站式管理农业生产全过程。</p>
        </div>

        <div class="hero-points">
          <div class="hero-point">
            <span>01</span>
            <div>
              <strong>实时感知</strong>
              <small>模拟设备持续采集温湿度与光照</small>
            </div>
          </div>
          <div class="hero-point">
            <span>02</span>
            <div>
              <strong>智能预警</strong>
              <small>阈值判断与预警处理留痕</small>
            </div>
          </div>
          <div class="hero-point">
            <span>03</span>
            <div>
              <strong>全程追溯</strong>
              <small>从种植批次到采收记录完整可查</small>
            </div>
          </div>
        </div>
      </section>

      <section class="auth-form">
        <div class="auth-form-inner">
          <span class="auth-badge">{{ badge }}</span>
          <h2>{{ heading }}</h2>
          <p class="auth-subtitle">{{ subtitle }}</p>
          <slot />
        </div>
      </section>
    </div>
    <p class="auth-copyright">智慧农业信息管理平台 · 专科毕业设计</p>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { Sunny } from '@element-plus/icons-vue'
import { getPublicConfig } from '@/api/system'

defineProps({
  badge: {
    type: String,
    default: '',
  },
  heading: {
    type: String,
    default: '',
  },
  subtitle: {
    type: String,
    default: '',
  },
})

const platformName = ref('智慧农业信息管理平台')

onMounted(async () => {
  try {
    const data = await getPublicConfig()
    if (data?.platformName) platformName.value = data.platformName
  } catch {
    // 公开配置读取失败时保留默认名称，不影响登录页面使用。
  }
})
</script>

<style scoped>
.auth-page {
  min-height: 100vh;
  padding: 32px 20px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at 15% 15%, rgba(125, 193, 153, 0.28), transparent 30%),
    radial-gradient(circle at 88% 85%, rgba(92, 159, 127, 0.2), transparent 28%),
    linear-gradient(135deg, #0e2c20 0%, #17402e 46%, #245c42 100%);
}

.auth-card {
  width: min(1060px, 100%);
  display: grid;
  grid-template-columns: minmax(330px, 0.92fr) minmax(420px, 1.08fr);
  overflow: hidden;
  border-radius: 26px;
  background: #ffffff;
  box-shadow: 0 28px 80px rgba(2, 23, 15, 0.42);
}

.auth-hero {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 48px 44px;
  color: #ecf7ee;
  background:
    linear-gradient(155deg, rgba(9, 37, 25, 0.94), rgba(28, 84, 58, 0.82)),
    radial-gradient(circle at top right, #6fc392, transparent 45%);
}

.auth-hero::after {
  content: '';
  position: absolute;
  right: -76px;
  bottom: -96px;
  width: 280px;
  height: 280px;
  border: 1px solid rgba(204, 241, 216, 0.17);
  border-radius: 50%;
  box-shadow:
    0 0 0 34px rgba(204, 241, 216, 0.04),
    0 0 0 72px rgba(204, 241, 216, 0.035);
}

.hero-brand {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 1px;
}

.brand-icon {
  width: 46px;
  height: 46px;
  display: grid;
  place-items: center;
  border-radius: 14px;
  color: #1e5f41;
  background: #eef9f1;
}

.hero-copy {
  position: relative;
  z-index: 1;
  margin: 44px 0 34px;
}

.hero-kicker {
  display: inline-block;
  margin-bottom: 16px;
  font-size: 11px;
  letter-spacing: 3px;
  color: #a9dfb9;
}

.hero-copy h1 {
  margin: 0 0 18px;
  font-size: clamp(30px, 3vw, 40px);
  line-height: 1.32;
  font-weight: 700;
  letter-spacing: 1px;
}

.hero-copy p {
  max-width: 330px;
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
  color: rgba(236, 247, 238, 0.7);
}

.hero-points {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 14px;
}

.hero-point {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.hero-point > span {
  min-width: 28px;
  padding-top: 3px;
  font-size: 12px;
  font-weight: 700;
  color: #a9dfb9;
}

.hero-point strong {
  display: block;
  margin-bottom: 4px;
  font-size: 13px;
  font-weight: 600;
}

.hero-point small {
  font-size: 12px;
  color: rgba(236, 247, 238, 0.58);
}

.auth-form {
  display: flex;
  align-items: center;
  padding: 48px 56px;
  background: #ffffff;
}

.auth-form-inner {
  width: 100%;
  margin: 0 auto;
}

.auth-badge {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #2f7d4f;
  background: #eaf6ee;
}

.auth-form h2 {
  margin: 16px 0 8px;
  font-size: 26px;
  color: #173729;
}

.auth-subtitle {
  margin: 0 0 24px;
  font-size: 13px;
  line-height: 1.7;
  color: #7a8d82;
}

.auth-form :deep(.el-button--primary) {
  --el-button-bg-color: #2f7d4f;
  --el-button-border-color: #2f7d4f;
  --el-button-hover-bg-color: #256640;
  --el-button-hover-border-color: #256640;
}

.auth-copyright {
  margin: 22px 0 0;
  font-size: 12px;
  color: rgba(231, 244, 234, 0.44);
}

@media (max-width: 900px) {
  .auth-card {
    grid-template-columns: 1fr;
    max-width: 520px;
  }

  .auth-hero {
    display: none;
  }

  .auth-form {
    padding: 40px 32px;
  }
}

@media (max-width: 520px) {
  .auth-page {
    padding: 18px 12px;
  }

  .auth-form {
    padding: 32px 22px;
  }
}
</style>

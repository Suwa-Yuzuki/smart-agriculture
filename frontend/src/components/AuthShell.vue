<template>
  <main class="auth">
    <img class="scene" :src="scenes[index].src" alt="" />
    <header><img src="/favicon.svg" alt="" width="43" height="43" />{{ platformName }}</header>
    <section class="album" aria-label="切换背景">
      <div class="caption">
        <span>0{{ index + 1 }}</span
        ><i />{{ scenes[index].name }}
      </div>
      <div class="previews">
        <button
          v-for="(scene, i) in scenes"
          :key="scene.name"
          :aria-pressed="index === i"
          :aria-label="scene.name"
          @click="index = i"
        >
          <img :src="scene.src" alt="" />
        </button>
      </div>
    </section>
    <section class="paper">
      <h1>{{ heading }}</h1>
      <p v-if="subtitle">{{ subtitle }}</p>
      <slot />
    </section>
  </main>
</template>
<script setup>
import { ref, onMounted } from 'vue'
import { loadPlatformName, platformName } from '@/utils/platform'
import tea from '@/tea.svg'
import rice from '@/rice.svg'
import harvest from '@/harvest.svg'
defineProps({ heading: String, subtitle: String })
const scenes = [
  { name: '晨光茶山', src: tea },
  { name: '云间梯田', src: rice },
  { name: '金色麦浪', src: harvest },
]
const index = ref(0)
onMounted(() => loadPlatformName())
</script>
<style scoped>
.auth {
  min-height: 100dvh;
  box-sizing: border-box;
  padding: clamp(32px, 6vh, 72px) 9vw clamp(32px, 7vh, 80px) 5vw;
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: 1fr minmax(400px, 440px);
  gap: 32px;
  align-items: center;
  background: #edf2eb;
}
.scene,
.auth:after {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 26% 50%;
  z-index: -2;
}
.auth:after {
  content: '';
  z-index: -1;
  background: linear-gradient(
    180deg,
    rgba(255, 255, 255, 0.55),
    transparent 25%,
    transparent 63%,
    rgba(3, 26, 22, 0.65)
  );
}
header {
  display: flex;
  align-items: center;
  gap: 13px;
  align-self: start;
  font-size: clamp(19px, 1.6vw, 26px);
  letter-spacing: 0.03em;
  font-weight: 700;
  color: #102f28;
}
.paper {
  grid-area: 1/2/3/3;
  box-sizing: border-box;
  background: #fff;
  padding: 42px;
  border-radius: 24px;
  box-shadow: 0 16px 70px #00241830;
  min-width: 0;
}
.paper:has(.register-grid) {
  padding: 30px;
}
h1 {
  margin: 0 0 24px;
  font-size: 28px;
  color: #122d28;
}
p {
  margin: -12px 0 24px;
  color: #647370;
  font-size: 14px;
}
.album {
  align-self: end;
  color: white;
}
.caption,
.previews {
  display: flex;
  align-items: center;
  gap: 12px;
}
.caption {
  font-size: 18px;
  font-weight: 500;
  letter-spacing: 0.12em;
  margin-bottom: 18px;
}
.caption span {
  font: italic 28px Georgia;
}
.caption i {
  width: 48px;
  border-top: 1px solid #fffc;
}
button {
  padding: 3px;
  width: 82px;
  height: 56px;
  background: transparent;
  border: 2px solid transparent;
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.18s;
}
button[aria-pressed='true'],
button:hover {
  border-color: white;
}
button img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 7px;
}
.paper :deep(.el-input__wrapper) {
  min-height: 46px;
  box-sizing: border-box;
  border-radius: 10px;
}
.paper :deep(.el-form-item__label) {
  font-weight: 500;
  color: #263838;
}
.paper :deep(.submit-button) {
  width: 100%;
  height: 48px;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 600;
  margin-top: 6px;
}
.paper :deep(.auth-links) {
  display: flex;
  justify-content: center;
  gap: 6px;
  margin-top: 22px;
  color: #677675;
  font-size: 14px;
}
.paper :deep(a) {
  color: var(--el-color-primary);
  text-decoration: none;
}
.paper :deep(a:hover) {
  text-decoration: underline;
}
@media (max-width: 850px) {
  .auth {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding: 32px 18px;
    gap: 30px;
  }
  header,
  .album {
    align-self: center;
  }
  .paper {
    width: min(440px, 100%);
    padding: 30px 24px;
  }
  .album {
    order: 3;
  }
  .caption {
    display: none;
  }
}
</style>

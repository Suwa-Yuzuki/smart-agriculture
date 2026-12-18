import { ref } from 'vue'
import { getPublicConfig } from '@/api/system'

export const DEFAULT_PLATFORM_NAME = '智慧农业信息管理平台'
export const platformName = ref(DEFAULT_PLATFORM_NAME)

let loaded = false
let pending = null

export async function loadPlatformName({ force = false } = {}) {
  if (loaded && !force) return platformName.value
  if (pending && !force) return pending
  pending = getPublicConfig()
    .then((data) => {
      if (data?.platformName) {
        platformName.value = data.platformName
        loaded = true
      }
      return platformName.value
    })
    .catch(() => platformName.value)
    .finally(() => {
      pending = null
    })
  return pending
}

export function setPlatformName(name) {
  if (typeof name !== 'string' || !name.trim()) return
  platformName.value = name.trim()
  loaded = true
}

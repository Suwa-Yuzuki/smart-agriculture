import * as climateLocationsApi from '@/api/climateLocations'
import * as cropsApi from '@/api/crops'
import * as farmsApi from '@/api/farms'
import * as farmRegionsApi from '@/api/farmRegions'
import * as plantingBatchesApi from '@/api/plantingBatches'
import * as usersApi from '@/api/users'
import { useAuthStore } from '@/stores/auth'
import { loadAllPages, listOf } from '@/utils/list'

export async function loadCropOptions(params = {}) {
  return loadAllPages((query) => cropsApi.listCrops(query), params)
}

export async function loadFarmOptions(params = {}) {
  return loadAllPages((query) => farmsApi.listFarms(query), params)
}

export async function loadBatchOptions(params = {}) {
  return loadAllPages((query) => plantingBatchesApi.listPlantingBatches(query), params)
}

export async function loadRegionOptions(farmId) {
  if (!farmId) return []
  const data = await farmRegionsApi.listFarmRegions({ farmId, page: 1, pageSize: 200 })
  return listOf(data)
}

export async function loadClimateOptions(params = {}) {
  return loadAllPages((query) => climateLocationsApi.listClimateLocations(query), params)
}

function mapUser(user) {
  const roles = Array.isArray(user.roles) ? user.roles : []
  return {
    ...user,
    id: user.id,
    username: user.username,
    name: user.realName || user.username || `用户#${user.id}`,
    roles,
  }
}

export function isAdminUser(user) {
  return Array.isArray(user.roles) && user.roles.some((role) => role.code === 'admin')
}

// 获取已启用普通用户作为负责人/作业人/采收人选项。
// 2.0 优先调用 /users/options；不可用时管理员回退 /users，普通用户降级为当前用户。
export async function loadUserOptions({ includeAdmin = false } = {}) {
  try {
    const data = await usersApi.listUserOptions(includeAdmin ? { includeAdmin: true } : undefined)
    const options = listOf(data).map(mapUser)
    if (options.length > 0) return options
  } catch {
    // 接口未上线或不可用时继续走回退逻辑。
  }
  try {
    const users = await loadAllPages((query) => usersApi.listUsers(query), {
      status: 'active',
      pageSize: 100,
    })
    const mapped = users.map(mapUser).filter((user) => user.status !== 'disabled')
    const filtered = includeAdmin ? mapped : mapped.filter((user) => !isAdminUser(user))
    return filtered.length > 0 ? filtered : mapped
  } catch {
    const authStore = useAuthStore()
    const current = authStore.user
    return current ? [mapUser(current)] : []
  }
}

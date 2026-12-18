import * as devicesApi from '@/api/devices'
import * as farmAreasApi from '@/api/farmAreas'

async function loadAllPages(loader) {
  const list = []
  let page = 1
  while (page <= 100) {
    const data = await loader({ page, pageSize: 100 })
    const current = data.list || []
    list.push(...current)
    const total = Number(data.total || 0)
    if (current.length === 0 || !total || list.length >= total) break
    page += 1
  }
  return list
}

export async function loadDeviceOptions() {
  return loadAllPages((params) => devicesApi.listDevices(params))
}

export async function loadAreaOptions(farmId) {
  if (!farmId) return []
  const data = await farmAreasApi.listFarmAreas({ farmId })
  return data.list || []
}

export async function loadAllAreaOptions(farmIds) {
  const groups = await Promise.all(farmIds.map((farmId) => loadAreaOptions(farmId)))
  return groups.flat()
}

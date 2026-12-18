import * as cropsApi from '@/api/crops'
import * as farmsApi from '@/api/farms'
import * as plantingBatchesApi from '@/api/plantingBatches'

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

export async function loadCropOptions() {
  return loadAllPages((params) => cropsApi.listCrops(params))
}

export async function loadFarmOptions() {
  return loadAllPages((params) => farmsApi.listFarms(params))
}

export async function loadBatchOptions() {
  return loadAllPages((params) => plantingBatchesApi.listPlantingBatches(params))
}

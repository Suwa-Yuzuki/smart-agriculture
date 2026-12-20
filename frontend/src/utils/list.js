// 2.0 响应兼容工具：列表接口可能返回 {list,total,page,pageSize}，参考数据接口也可能直接返回数组。
export function listOf(data) {
  if (Array.isArray(data)) return data
  if (data && Array.isArray(data.list)) return data.list
  if (data && Array.isArray(data.items)) return data.items
  return []
}

export function pageOf(data, fallbackPage = 1, fallbackPageSize = 10) {
  if (Array.isArray(data)) {
    return { list: data, total: data.length, page: fallbackPage, pageSize: data.length }
  }
  const list = listOf(data)
  return {
    list,
    total: Number(data?.total ?? list.length ?? 0),
    page: Number(data?.page ?? fallbackPage),
    pageSize: Number(data?.pageSize ?? fallbackPageSize),
  }
}

export async function loadAllPages(loader, params = {}) {
  const list = []
  const pageSize = Number(params.pageSize || 100)
  let page = 1
  while (page <= 50) {
    const data = await loader({ ...params, page, pageSize })
    const current = listOf(data)
    list.push(...current)
    const total = Array.isArray(data) ? current.length : Number(data?.total || 0)
    if (current.length === 0 || !total || list.length >= total || current.length < pageSize) break
    page += 1
  }
  return list
}

export function pick(obj, keys, fallback = undefined) {
  if (!obj || typeof obj !== 'object') return fallback
  for (const key of keys) {
    const value = obj[key]
    if (value !== undefined && value !== null && value !== '') return value
  }
  return fallback
}

export function toNumber(value, fallback = 0) {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

export function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || value === '') return '-'
  const num = Number(value)
  if (!Number.isFinite(num)) return '-'
  return Number.isInteger(num) ? String(num) : num.toFixed(digits)
}

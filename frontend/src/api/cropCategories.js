import request from './request'

export async function listCropCategories() {
  const { data } = await request.get('/crop-categories')
  return data
}

export async function createCropCategory(payload) {
  const { data } = await request.post('/crop-categories', payload)
  return data
}

export async function updateCropCategory(id, payload) {
  const { data } = await request.put(`/crop-categories/${id}`, payload)
  return data
}

export async function deleteCropCategory(id) {
  await request.delete(`/crop-categories/${id}`)
}

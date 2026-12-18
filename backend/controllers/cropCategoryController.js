const cropCategoryService = require('../services/cropCategoryService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listCropCategories(req, res) {
  const data = await cropCategoryService.listCropCategories()
  sendSuccess(res, data)
}

async function createCropCategory(req, res) {
  const category = await cropCategoryService.createCropCategory(req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '新增作物分类',
    targetType: 'crop_category',
    targetId: category.id,
    detail: `新增作物分类 ${category.name}`,
    result: 'success',
  })
  sendSuccess(res, { category })
}

async function updateCropCategory(req, res) {
  const category = await cropCategoryService.updateCropCategory(
    req.params.id,
    req.body,
  )
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '编辑作物分类',
    targetType: 'crop_category',
    targetId: category.id,
    detail: `编辑作物分类 ${category.name}`,
    result: 'success',
  })
  sendSuccess(res, { category })
}

async function deleteCropCategory(req, res) {
  const deleted = await cropCategoryService.deleteCropCategory(req.params.id)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '删除作物分类',
    targetType: 'crop_category',
    targetId: deleted.id,
    detail: `删除作物分类 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listCropCategories,
  createCropCategory,
  updateCropCategory,
  deleteCropCategory,
}

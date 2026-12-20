const cropService = require('../services/cropService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listCropCategories(req, res) {
  const data = await cropService.listCropCategories(req.query)
  sendSuccess(res, data)
}

async function createCropCategory(req, res) {
  const category = await cropService.createCropCategory(req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '新增作物分类',
    targetType: 'crop_category',
    targetId: category.id,
    detail: `新增作物分类 ${category.name}`,
    result: 'success',
  })
  sendSuccess(res, category)
}

async function updateCropCategory(req, res) {
  const category = await cropService.updateCropCategory(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '编辑作物分类',
    targetType: 'crop_category',
    targetId: category.id,
    detail: `编辑作物分类 ${category.name}（参考版本 ${category.referenceVersion}）`,
    result: 'success',
  })
  sendSuccess(res, category)
}

async function deleteCropCategory(req, res) {
  const deleted = await cropService.deleteCropCategory(req.params.id)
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

async function listCrops(req, res) {
  const data = await cropService.listCrops(req.query)
  sendSuccess(res, data)
}

async function getCrop(req, res) {
  const crop = await cropService.getCrop(req.params.id)
  sendSuccess(res, crop)
}

async function createCrop(req, res) {
  const crop = await cropService.createCrop(req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '新增作物',
    targetType: 'crop',
    targetId: crop.id,
    detail: `新增作物 ${crop.name}（${crop.categoryName || '未分类'}，参考版本 ${crop.referenceVersion}）`,
    result: 'success',
  })
  sendSuccess(res, crop)
}

async function updateCrop(req, res) {
  const crop = await cropService.updateCrop(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '编辑作物',
    targetType: 'crop',
    targetId: crop.id,
    detail: `编辑作物 ${crop.name}（参考版本 ${crop.referenceVersion}）`,
    result: 'success',
  })
  sendSuccess(res, crop)
}

async function deleteCrop(req, res) {
  const deleted = await cropService.deleteCrop(req.params.id)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '删除作物',
    targetType: 'crop',
    targetId: deleted.id,
    detail: `删除作物 ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

async function listCropOperationTemplates(req, res) {
  const data = await cropService.listCropOperationTemplates(req.params.id, req.query)
  sendSuccess(res, data)
}

async function updateCropConditions(req, res) {
  const result = await cropService.updateCropConditions(req.params.id, req.body)
  const crop = await cropService.getCrop(req.params.id)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '更新作物适种条件',
    targetType: 'crop',
    targetId: crop.id,
    detail: `更新作物 ${crop.name} 适种条件，保留 ${result.conditions.length} 项，参考版本 ${result.referenceVersion}`,
    result: 'success',
  })
  sendSuccess(res, result)
}

async function resetCropConditions(req, res) {
  const result = await cropService.resetCropConditions(req.params.id)
  const crop = await cropService.getCrop(req.params.id)
  await operationLogService.logRequest(req, {
    module: '作物档案',
    action: '重置作物适种条件',
    targetType: 'crop',
    targetId: crop.id,
    detail: `重置作物 ${crop.name} 适种条件数值（保留 12 项结构），参考版本 ${result.referenceVersion}`,
    result: 'success',
  })
  sendSuccess(res, result)
}

module.exports = {
  listCropCategories,
  createCropCategory,
  updateCropCategory,
  deleteCropCategory,
  listCrops,
  getCrop,
  createCrop,
  updateCrop,
  deleteCrop,
  listCropOperationTemplates,
  updateCropConditions,
  resetCropConditions,
}

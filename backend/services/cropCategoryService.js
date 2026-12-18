const { Op, QueryTypes } = require('sequelize')
const { sequelize, CropCategory, Crop } = require('../models')
const AppError = require('../utils/AppError')
const {
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeCropCategory } = require('../utils/serializers')

async function getCropCounts() {
  const rows = await sequelize.query(
    'SELECT category_id, COUNT(*) AS total FROM crops GROUP BY category_id',
    { type: QueryTypes.SELECT },
  )
  return new Map(rows.map((row) => [String(row.category_id), Number(row.total)]))
}

async function findCategoryOrThrow(id) {
  const category = await CropCategory.findByPk(id)
  if (!category) throw new AppError(40401, '作物分类不存在', 404)
  return category
}

function normalizeSort(value) {
  const sort = Number(value)
  if (!Number.isInteger(sort) || sort < 0 || sort > 999999999) {
    throw new AppError(40001, '排序号格式不正确', 400)
  }
  return sort
}

async function listCropCategories() {
  const categories = await CropCategory.findAll({
    order: [
      ['sort', 'ASC'],
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  const cropCounts = await getCropCounts()
  return {
    list: categories.map((category) =>
      serializeCropCategory({
        ...category.toJSON(),
        cropCount: cropCounts.get(String(category.id)) || 0,
      }),
    ),
  }
}

async function createCropCategory(payload) {
  const name = normalizeRequiredString(payload.name)
  if (!name) throw new AppError(40001, '分类名称不能为空', 400)

  const duplicate = await CropCategory.findOne({ where: { name } })
  if (duplicate) throw new AppError(40901, '作物分类名称已存在', 409)

  const category = await CropCategory.create({
    name,
    description: normalizeOptionalString(payload.description),
    sort: payload.sort === undefined || payload.sort === null ? 0 : normalizeSort(payload.sort),
  })
  return serializeCropCategory({ ...category.toJSON(), cropCount: 0 })
}

async function updateCropCategory(id, payload) {
  const category = await findCategoryOrThrow(id)
  const updates = {}

  if (payload.name !== undefined) {
    const name = normalizeRequiredString(payload.name)
    if (!name) throw new AppError(40001, '分类名称不能为空', 400)
    updates.name = name
  }
  if (payload.description !== undefined) {
    updates.description = normalizeOptionalString(payload.description)
  }
  if (payload.sort !== undefined) {
    updates.sort = normalizeSort(payload.sort)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  if (updates.name) {
    const duplicate = await CropCategory.findOne({
      where: {
        id: { [Op.ne]: category.id },
        name: updates.name,
      },
    })
    if (duplicate) throw new AppError(40901, '作物分类名称已存在', 409)
  }

  await category.update(updates)
  const cropCount = await Crop.count({ where: { categoryId: category.id } })
  return serializeCropCategory({ ...category.toJSON(), cropCount })
}

async function deleteCropCategory(id) {
  const category = await findCategoryOrThrow(id)
  const cropCount = await Crop.count({ where: { categoryId: category.id } })
  if (cropCount > 0) {
    throw new AppError(40901, '该作物分类下存在作物档案，不能删除', 409)
  }

  const result = { id: category.id, name: category.name }
  await category.destroy()
  return result
}

module.exports = {
  listCropCategories,
  createCropCategory,
  updateCropCategory,
  deleteCropCategory,
}

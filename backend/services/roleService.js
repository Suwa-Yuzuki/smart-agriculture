const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  Role,
  Permission,
  UserRole,
  RolePermission,
} = require('../models')
const AppError = require('../utils/AppError')
const { ROLE_CODE_PATTERN, normalizeOptionalString } = require('../utils/validators')
const { serializeRole } = require('../utils/serializers')

async function getRoleCounts() {
  const [userCounts, permissionCounts] = await Promise.all([
    sequelize.query(
      'SELECT role_id, COUNT(*) AS total FROM user_roles GROUP BY role_id',
      { type: QueryTypes.SELECT },
    ),
    sequelize.query(
      'SELECT role_id, COUNT(*) AS total FROM role_permissions GROUP BY role_id',
      { type: QueryTypes.SELECT },
    ),
  ])
  return {
    userCounts: new Map(userCounts.map((row) => [String(row.role_id), Number(row.total)])),
    permissionCounts: new Map(
      permissionCounts.map((row) => [String(row.role_id), Number(row.total)]),
    ),
  }
}

async function listRoles({ keyword, status } = {}) {
  const where = {}
  const keywordText = normalizeOptionalString(keyword)
  if (keywordText) {
    where[Op.or] = [
      { name: { [Op.like]: `%${keywordText}%` } },
      { code: { [Op.like]: `%${keywordText}%` } },
      { description: { [Op.like]: `%${keywordText}%` } },
    ]
  }
  if (status) where.status = status

  const roles = await Role.findAll({
    where,
    order: [['id', 'ASC']],
  })
  const { userCounts, permissionCounts } = await getRoleCounts()

  return roles.map((role) => ({
    ...serializeRole(role),
    userCount: userCounts.get(String(role.id)) || 0,
    permissionCount: permissionCounts.get(String(role.id)) || 0,
  }))
}

async function findRole(id) {
  const role = await Role.findByPk(id)
  if (!role) throw new AppError(40401, '角色不存在', 404)
  return role
}

async function getRole(id) {
  const role = await findRole(id)
  const { userCounts, permissionCounts } = await getRoleCounts()
  return {
    ...serializeRole(role),
    userCount: userCounts.get(String(role.id)) || 0,
    permissionCount: permissionCounts.get(String(role.id)) || 0,
  }
}

function normalizeRoleName(name) {
  const value = String(name || '').trim()
  if (!value) throw new AppError(40001, '角色名称不能为空', 400)
  if (value.length > 50) throw new AppError(40001, '角色名称不能超过 50 个字符', 400)
  return value
}

function normalizeRoleCode(code) {
  const value = String(code || '').trim()
  if (!ROLE_CODE_PATTERN.test(value)) {
    throw new AppError(40001, '角色编码需以字母开头，由 2-50 位字母、数字、下划线或短横线组成', 400)
  }
  return value
}

async function createRole({ name, code, description, status = 'active' }) {
  const normalizedName = normalizeRoleName(name)
  const normalizedCode = normalizeRoleCode(code)
  const normalizedDescription = normalizeOptionalString(description)

  const duplicate = await Role.findOne({
    where: { [Op.or]: [{ name: normalizedName }, { code: normalizedCode }] },
  })
  if (duplicate) {
    throw new AppError(40901, '角色名称或角色编码已存在', 409)
  }

  const role = await Role.create({
    name: normalizedName,
    code: normalizedCode,
    description: normalizedDescription,
    status,
    isSystem: 0,
  })
  return serializeRole(role)
}

async function updateRole(id, payload) {
  const role = await findRole(id)
  const updates = {}

  if (payload.name !== undefined) {
    const name = normalizeRoleName(payload.name)
    if (role.isSystem && name !== role.name) {
      throw new AppError(40901, '内置角色的名称不能修改', 409)
    }
    updates.name = name
  }
  if (payload.code !== undefined) {
    const code = normalizeRoleCode(payload.code)
    if (code !== role.code) {
      throw new AppError(40001, '角色编码创建后不可修改', 400)
    }
  }
  if (payload.description !== undefined) {
    updates.description = normalizeOptionalString(payload.description)
  }
  if (payload.status !== undefined) {
    if (role.isSystem && payload.status === 'disabled') {
      throw new AppError(40901, '内置角色不能停用', 409)
    }
    updates.status = payload.status
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const uniqueConditions = []
  if (updates.name) uniqueConditions.push({ name: updates.name })
  if (uniqueConditions.length > 0) {
    const duplicate = await Role.findOne({
      where: {
        id: { [Op.ne]: role.id },
        [Op.or]: uniqueConditions,
      },
    })
    if (duplicate) {
      throw new AppError(40901, '角色名称或角色编码已存在', 409)
    }
  }

  await role.update(updates)
  return serializeRole(role)
}

async function deleteRole(id) {
  const role = await findRole(id)
  if (role.isSystem) {
    throw new AppError(40901, '内置角色不能删除', 409)
  }

  const assignedCount = await UserRole.count({ where: { roleId: role.id } })
  if (assignedCount > 0) {
    throw new AppError(40901, '该角色已分配给用户，不能删除', 409)
  }

  const result = { id: role.id, name: role.name, code: role.code }
  await role.destroy()
  return result
}

async function getRolePermissions(id) {
  const role = await Role.findByPk(id, {
    include: [
      {
        model: Permission,
        as: 'permissions',
        attributes: ['id', 'code'],
        through: { attributes: [] },
      },
    ],
  })
  if (!role) throw new AppError(40401, '角色不存在', 404)

  return {
    role: serializeRole(role),
    permissionIds: role.permissions.map((permission) => permission.id),
    permissionCodes: role.permissions.map((permission) => permission.code),
  }
}

async function setRolePermissions(id, { permissionIds, permissionCodes }) {
  const role = await findRole(id)
  if (role.code === 'admin') {
    throw new AppError(40901, '系统管理员角色的权限固定为全部权限，不允许修改', 409)
  }
  let permissions
  if (permissionIds !== undefined) {
    if (!Array.isArray(permissionIds)) {
      throw new AppError(40001, '权限列表格式不正确', 400)
    }
    const ids = [...new Set(permissionIds.map((permissionId) => Number(permissionId)))]
    if (ids.some((permissionId) => !Number.isInteger(permissionId) || permissionId <= 0)) {
      throw new AppError(40001, '权限ID格式不正确', 400)
    }
    permissions = ids.length
      ? await Permission.findAll({ where: { id: { [Op.in]: ids } } })
      : []
    if (permissions.length !== ids.length) {
      throw new AppError(40001, '包含不存在的权限', 400)
    }
  } else if (permissionCodes !== undefined) {
    if (!Array.isArray(permissionCodes)) {
      throw new AppError(40001, '权限列表格式不正确', 400)
    }
    const codes = [...new Set(permissionCodes.map((code) => String(code || '').trim()))]
    if (codes.some((code) => !code)) {
      throw new AppError(40001, '权限码格式不正确', 400)
    }
    permissions = codes.length
      ? await Permission.findAll({ where: { code: { [Op.in]: codes } } })
      : []
    if (permissions.length !== codes.length) {
      throw new AppError(40001, '包含不存在的权限', 400)
    }
  } else {
    throw new AppError(40001, '请提供权限列表', 400)
  }

  const transaction = await sequelize.transaction()
  try {
    await RolePermission.destroy({
      where: { roleId: role.id },
      transaction,
    })
    if (permissions.length > 0) {
      await RolePermission.bulkCreate(
        permissions.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
        })),
        { transaction },
      )
    }
    await transaction.commit()
  } catch (error) {
    if (!transaction.finished) await transaction.rollback()
    throw error
  }

  return {
    role: serializeRole(role),
    permissionIds: permissions.map((permission) => permission.id),
    permissionCodes: permissions.map((permission) => permission.code),
  }
}

module.exports = {
  listRoles,
  getRole,
  createRole,
  updateRole,
  deleteRole,
  getRolePermissions,
  setRolePermissions,
}

const { Op, QueryTypes } = require('sequelize')
const { sequelize, User, Role, UserRole } = require('../models')
const AppError = require('../utils/AppError')
const { hashPassword, validatePassword } = require('../utils/password')
const {
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeUser } = require('../utils/serializers')

const USER_ATTRIBUTES = { exclude: ['passwordHash'] }
const roleInclude = {
  model: Role,
  as: 'roles',
  attributes: ['id', 'name', 'code', 'description', 'status', 'isSystem'],
  through: { attributes: [] },
}

function normalizeRoleIds(roleIds) {
  if (!Array.isArray(roleIds) || roleIds.length === 0) {
    throw new AppError(40001, '请至少选择一个角色', 400)
  }
  const ids = [...new Set(roleIds.map((id) => Number(id)))]
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    throw new AppError(40001, '角色ID格式不正确', 400)
  }
  return ids
}

async function loadRoles(roleIds, transaction) {
  const roles = await Role.findAll({
    where: { id: { [Op.in]: roleIds } },
    transaction,
  })
  if (roles.length !== roleIds.length) {
    throw new AppError(40001, '包含不存在的角色', 400)
  }
  return roles
}

async function countActiveAdmins({ transaction, excludeUserId } = {}) {
  const rows = await sequelize.query(
    `SELECT COUNT(DISTINCT u.id) AS total
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
      WHERE u.status = 'active'
        AND r.code = 'admin'
        AND r.status = 'active'
        ${excludeUserId ? 'AND u.id <> :excludeUserId' : ''}`,
    {
      replacements: excludeUserId ? { excludeUserId } : {},
      type: QueryTypes.SELECT,
      transaction,
    },
  )
  return Number(rows[0]?.total || 0)
}

function isActiveAdmin(user) {
  return (
    user.status === 'active' &&
    Array.isArray(user.roles) &&
    user.roles.some((role) => role.code === 'admin' && role.status === 'active')
  )
}

async function getUserDetail(id, options = {}) {
  const user = await User.findByPk(id, {
    attributes: USER_ATTRIBUTES,
    include: [roleInclude],
    transaction: options.transaction,
  })
  if (!user) {
    throw new AppError(40401, '用户不存在', 404)
  }
  return user
}

async function listUsers({ page, pageSize, keyword, status, roleId }) {
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1)
  const currentPageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(pageSize, 10) || 10),
  )
  const where = {}
  const normalizedKeyword = normalizeOptionalString(keyword)

  if (normalizedKeyword) {
    where[Op.or] = [
      { username: { [Op.like]: `%${normalizedKeyword}%` } },
      { realName: { [Op.like]: `%${normalizedKeyword}%` } },
      { phone: { [Op.like]: `%${normalizedKeyword}%` } },
    ]
  }
  if (status) where.status = status

  if (roleId) {
    const links = await UserRole.findAll({
      where: { roleId },
      attributes: ['userId'],
      raw: true,
    })
    const userIds = links.map((link) => link.userId)
    if (userIds.length === 0) {
      return { list: [], total: 0, page: currentPage, pageSize: currentPageSize }
    }
    where.id = { [Op.in]: userIds }
  }

  const result = await User.findAndCountAll({
    where,
    attributes: USER_ATTRIBUTES,
    include: [roleInclude],
    distinct: true,
    limit: currentPageSize,
    offset: (currentPage - 1) * currentPageSize,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })

  return {
    list: result.rows.map(serializeUser),
    total: result.count,
    page: currentPage,
    pageSize: currentPageSize,
  }
}

async function getUser(id) {
  return serializeUser(await getUserDetail(id))
}

async function createUser({ username, password, realName, phone, email, roleIds }) {
  const passwordError = validatePassword(password)
  if (passwordError) {
    throw new AppError(40001, passwordError, 400)
  }

  const ids = normalizeRoleIds(roleIds)
  const transaction = await sequelize.transaction()
  try {
    const existing = await User.findOne({ where: { username }, transaction })
    if (existing) {
      throw new AppError(40901, '用户名已存在', 409)
    }
    const roles = await loadRoles(ids, transaction)
    const passwordHash = await hashPassword(password)
    const user = await User.create(
      {
        username,
        passwordHash,
        realName,
        phone: phone || null,
        email: email || null,
        status: 'active',
        mustChangePassword: 1,
        tokenVersion: 0,
      },
      { transaction },
    )
    await user.setRoles(roles, { transaction })
    await transaction.commit()
    return serializeUser(await getUserDetail(user.id))
  } catch (error) {
    if (!transaction.finished) await transaction.rollback()
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '用户名已存在', 409)
    }
    throw error
  }
}

async function updateUser(id, payload) {
  const user = await getUserDetail(id)
  const updates = {}

  if (payload.realName !== undefined) {
    const realName = normalizeRequiredString(payload.realName)
    if (!realName) throw new AppError(40001, '姓名不能为空', 400)
    updates.realName = realName
  }
  if (payload.phone !== undefined) {
    updates.phone = normalizeOptionalString(payload.phone)
  }
  if (payload.email !== undefined) {
    updates.email = normalizeOptionalString(payload.email)
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  await user.update(updates)
  return serializeUser(await getUserDetail(id))
}

async function updateOwnProfile(userId, payload) {
  return updateUser(userId, payload)
}

async function updateUserStatus(id, status, operatorId) {
  const transaction = await sequelize.transaction()
  try {
    const user = await User.findOne({
      where: { id },
      attributes: USER_ATTRIBUTES,
      include: [roleInclude],
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!user) throw new AppError(40401, '用户不存在', 404)
    if (user.status === status) {
      await transaction.commit()
      return serializeUser(user)
    }

    if (status === 'disabled') {
      if (String(user.id) === String(operatorId)) {
        throw new AppError(40901, '不能停用当前登录账号', 409)
      }
      if (user.username === 'admin') {
        throw new AppError(40901, '内置管理员账号不能停用', 409)
      }
      if (isActiveAdmin(user)) {
        const otherAdmins = await countActiveAdmins({
          transaction,
          excludeUserId: user.id,
        })
        if (otherAdmins < 1) {
          throw new AppError(40901, '不能停用最后一个启用的系统管理员', 409)
        }
      }
    }

    const updates = { status }
    if (status === 'disabled') {
      updates.tokenVersion = Number(user.tokenVersion || 0) + 1
    }
    await user.update(updates, { transaction })
    await transaction.commit()
    return serializeUser(await getUserDetail(id))
  } catch (error) {
    if (!transaction.finished) await transaction.rollback()
    throw error
  }
}

async function assignRoles(id, roleIds) {
  const ids = normalizeRoleIds(roleIds)
  const transaction = await sequelize.transaction()
  try {
    const user = await User.findOne({
      where: { id },
      attributes: USER_ATTRIBUTES,
      include: [roleInclude],
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!user) throw new AppError(40401, '用户不存在', 404)

    const roles = await loadRoles(ids, transaction)
    const keepsAdminRole = roles.some((role) => role.code === 'admin')
    if (user.username === 'admin' && !keepsAdminRole) {
      throw new AppError(40901, '内置管理员账号必须保留系统管理员角色', 409)
    }

    const hasActiveAdminRole = roles.some(
      (role) => role.code === 'admin' && role.status === 'active',
    )
    if (isActiveAdmin(user) && !hasActiveAdminRole) {
      const otherAdmins = await countActiveAdmins({
        transaction,
        excludeUserId: user.id,
      })
      if (otherAdmins < 1) {
        throw new AppError(40901, '不能移除最后一个启用系统管理员的角色', 409)
      }
    }

    await user.setRoles(roles, { transaction })
    await transaction.commit()
    return serializeUser(await getUserDetail(id))
  } catch (error) {
    if (!transaction.finished) await transaction.rollback()
    throw error
  }
}

async function resetPassword(id, newPassword) {
  const passwordError = validatePassword(newPassword)
  if (passwordError) {
    throw new AppError(40001, passwordError, 400)
  }
  const user = await User.findByPk(id)
  if (!user) throw new AppError(40401, '用户不存在', 404)

  await user.update({
    passwordHash: await hashPassword(newPassword),
    mustChangePassword: 1,
    tokenVersion: Number(user.tokenVersion || 0) + 1,
  })
  return serializeUser(await getUserDetail(id))
}

async function getReferencedSources(userId, transaction) {
  const rows = await sequelize.query(
    `SELECT '操作日志' AS source, COUNT(*) AS ref_count FROM operation_logs WHERE user_id = :userId
     UNION ALL
     SELECT '农场' AS source, COUNT(*) AS ref_count FROM farms WHERE owner_user_id = :userId OR created_by = :userId
     UNION ALL
     SELECT '农场配置版本' AS source, COUNT(*) AS ref_count FROM farm_config_versions WHERE created_by = :userId OR submitted_by = :userId OR reviewed_by = :userId
     UNION ALL
     SELECT '种植批次' AS source, COUNT(*) AS ref_count FROM planting_batches WHERE owner_user_id = :userId OR created_by = :userId
     UNION ALL
     SELECT '农事记录' AS source, COUNT(*) AS ref_count FROM farming_records WHERE created_by = :userId
     UNION ALL
     SELECT '农事作业人' AS source, COUNT(*) AS ref_count FROM farming_record_operators WHERE user_id = :userId
     UNION ALL
     SELECT '采收记录' AS source, COUNT(*) AS ref_count FROM harvest_records WHERE harvester_id = :userId OR created_by = :userId
     UNION ALL
     SELECT '模拟运行' AS source, COUNT(*) AS ref_count FROM simulation_runs WHERE created_by = :userId
     UNION ALL
     SELECT '模拟预警' AS source, COUNT(*) AS ref_count FROM simulation_warnings WHERE handled_by = :userId OR last_reminded_by = :userId
     UNION ALL
     SELECT '模拟报告' AS source, COUNT(*) AS ref_count FROM simulation_reports WHERE submitted_by = :userId OR reviewed_by = :userId OR last_reminded_by = :userId
     UNION ALL
     SELECT '审批记录' AS source, COUNT(*) AS ref_count FROM approval_requests WHERE submitted_by = :userId OR reviewed_by = :userId
     UNION ALL
     SELECT '气候场景' AS source, COUNT(*) AS ref_count FROM climate_locations WHERE owner_user_id = :userId
     UNION ALL
     SELECT '通知' AS source, COUNT(*) AS ref_count FROM notifications WHERE user_id = :userId
     UNION ALL
     SELECT '系统配置' AS source, COUNT(*) AS ref_count FROM system_configs WHERE updated_by = :userId`,
    {
      replacements: { userId },
      type: QueryTypes.SELECT,
      transaction,
    },
  )
  return rows.filter((row) => Number(row.ref_count) > 0).map((row) => row.source)
}

async function deleteUser(id, operatorId) {
  if (String(id) === String(operatorId)) {
    throw new AppError(40901, '不能删除当前登录账号', 409)
  }

  const transaction = await sequelize.transaction()
  try {
    const user = await User.findOne({
      where: { id },
      attributes: USER_ATTRIBUTES,
      include: [roleInclude],
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!user) throw new AppError(40401, '用户不存在', 404)
    if (user.username === 'admin') {
      throw new AppError(40901, '内置管理员账号不能删除', 409)
    }
    if (isActiveAdmin(user)) {
      const otherAdmins = await countActiveAdmins({
        transaction,
        excludeUserId: user.id,
      })
      if (otherAdmins < 1) {
        throw new AppError(40901, '不能删除最后一个启用的系统管理员', 409)
      }
    }

    const references = await getReferencedSources(user.id, transaction)
    if (references.length > 0) {
      throw new AppError(
        40901,
        `该用户存在${references.join('、')}记录，不能删除，可改为停用`,
        409,
      )
    }

    const result = { id: user.id, username: user.username }
    await user.destroy({ transaction })
    await transaction.commit()
    return result
  } catch (error) {
    if (!transaction.finished) await transaction.rollback()
    throw error
  }
}

module.exports = {
  listUsers,
  getUser,
  createUser,
  updateUser,
  updateOwnProfile,
  updateUserStatus,
  assignRoles,
  resetPassword,
  deleteUser,
}

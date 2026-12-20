const { User, Role } = require('../models')
const AppError = require('../utils/AppError')
const { isDateOnlyString, normalizeOptionalString } = require('../utils/validators')
const { toZonedIsoString } = require('../utils/datetime')
const scopeService = require('./scopeService')

/**
 * 作物/生产记录模块共用的参数解析与用户校验辅助函数。
 * 所有函数只做校验与规范化，不写数据库（用户查询除外）。
 */

function parseId(value, label) {
  const number = Number(value)
  if (value === null || value === undefined || value === '' || !Number.isInteger(number) || number <= 0) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return number
}

function parseOptionalId(value, label) {
  if (value === null || value === undefined || value === '') return null
  return parseId(value, label)
}

function parseEnumValue(value, allowed, label, fallback) {
  const target = value === undefined ? fallback : value
  if (!allowed.includes(target)) {
    throw new AppError(40001, `${label}取值不正确`, 400)
  }
  return target
}

function parseStatus(value, fallback = 'active') {
  return parseEnumValue(value, ['active', 'disabled'], '状态', fallback)
}

function parseDateOnly(value, label) {
  if (!isDateOnlyString(value)) {
    throw new AppError(40001, `${label}格式不正确，应为 YYYY-MM-DD`, 400)
  }
  return value
}

function parseOptionalDateOnly(value, label) {
  if (value === null || value === undefined || value === '') return null
  return parseDateOnly(value, label)
}

function parseBooleanFlag(value, label) {
  if (value === true || value === 1 || value === '1' || value === 'true') return true
  if (value === false || value === 0 || value === '0' || value === 'false') return false
  throw new AppError(40001, `${label}必须为布尔值`, 400)
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function round2(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number)) return null
  return Math.round((number + Number.EPSILON) * 100) / 100
}

function assertTwoDecimals(value, label) {
  const number = Number(value)
  if (!Number.isFinite(number)) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  if (Math.abs(number * 100 - Math.round(number * 100)) > 1e-6) {
    throw new AppError(40001, `${label}最多保留两位小数`, 400)
  }
  return round2(number)
}

function toDateOnly(value) {
  if (value === null || value === undefined) return null
  if (typeof value === 'string') return value.slice(0, 10)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return toZonedIsoString(date).slice(0, 10)
}

function iso(value) {
  return value ? toZonedIsoString(value) : null
}

function parseDateRange(query, { startKey = 'startDate', endKey = 'endDate', startLabel = '开始日期', endLabel = '结束日期' } = {}) {
  const startDate = parseOptionalDateOnly(query?.[startKey], startLabel)
  const endDate = parseOptionalDateOnly(query?.[endKey], endLabel)
  if (startDate && endDate && endDate < startDate) {
    throw new AppError(40001, `${startLabel}不能晚于${endLabel}`, 400)
  }
  return { startDate, endDate }
}

function dateRangeWhere(field, startDate, endDate) {
  const { Op } = require('sequelize')
  if (startDate && endDate) return { [field]: { [Op.between]: [startDate, endDate] } }
  if (startDate) return { [field]: { [Op.gte]: startDate } }
  if (endDate) return { [field]: { [Op.lte]: endDate } }
  return {}
}

function optionalText(value, label, maxLength) {
  const text = normalizeOptionalString(value)
  if (text !== null && text.length > maxLength) {
    throw new AppError(40001, `${label}不能超过 ${maxLength} 个字符`, 400)
  }
  return text
}

function requiredText(value, label, maxLength) {
  const text = normalizeOptionalString(value)
  if (!text) throw new AppError(40001, `${label}不能为空`, 400)
  if (maxLength && text.length > maxLength) {
    throw new AppError(40001, `${label}不能超过 ${maxLength} 个字符`, 400)
  }
  return text
}

function truncate(text, maxLength) {
  const value = String(text || '')
  return value.length > maxLength ? value.slice(0, maxLength) : value
}

async function getUserWithRoles(userId, options = {}) {
  return User.findByPk(userId, {
    attributes: ['id', 'username', 'realName', 'status'],
    include: [
      {
        model: Role,
        as: 'roles',
        attributes: ['id', 'code', 'status'],
        through: { attributes: [] },
      },
    ],
    transaction: options.transaction,
  })
}

function isOrdinaryUser(user) {
  if (!user || user.status !== 'active') return false
  const activeRoles = (user.roles || []).filter((role) => role.status === 'active')
  return !activeRoles.some((role) => role.code === 'admin')
}

async function assertEligibleUser(userId, label, options = {}) {
  const user = await getUserWithRoles(userId, options)
  if (!isOrdinaryUser(user)) {
    throw new AppError(40001, `${label}必须为已启用的普通用户`, 400)
  }
  return user
}

/**
 * 生产记录/批次负责人默认值：当前登录用户为启用普通用户时取当前用户，
 * 否则（例如管理员代操作）取农场负责人。调用方仍需再校验负责人有效。
 */
async function resolveDefaultOrdinaryUser(farm, currentUser, options = {}) {
  const currentId = scopeService.userId(currentUser)
  if (currentId) {
    const current = await getUserWithRoles(currentId, options)
    if (isOrdinaryUser(current)) return Number(currentId)
  }
  return farm?.ownerUserId ? Number(farm.ownerUserId) : null
}

function currentUserId(currentUser) {
  return scopeService.userId(currentUser)
}

function serializeUserBrief(user) {
  if (!user) return null
  const plain = user.toJSON ? user.toJSON() : user
  return {
    id: plain.id,
    username: plain.username,
    realName: plain.realName,
    status: plain.status,
  }
}

module.exports = {
  parseId,
  parseOptionalId,
  parseEnumValue,
  parseStatus,
  parseDateOnly,
  parseOptionalDateOnly,
  parseBooleanFlag,
  parseDateRange,
  dateRangeWhere,
  toNumberOrNull,
  round2,
  assertTwoDecimals,
  toDateOnly,
  iso,
  optionalText,
  requiredText,
  truncate,
  getUserWithRoles,
  isOrdinaryUser,
  assertEligibleUser,
  resolveDefaultOrdinaryUser,
  currentUserId,
  serializeUserBrief,
}

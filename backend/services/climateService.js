const { Op, QueryTypes } = require('sequelize')
const {
  sequelize,
  ClimateLocation,
  ClimateSeasonProfile,
  ClimateHazardProfile,
  Farm,
  User,
} = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { normalizeOptionalString } = require('../utils/validators')
const scopeService = require('./scopeService')
const {
  parseId,
  parseEnumValue,
  parseStatus,
  parseBooleanFlag,
  toNumberOrNull,
  round2,
  iso,
  optionalText,
  requiredText,
  serializeUserBrief,
} = require('./productionHelpers')

const MANUAL_REFERENCE_VERSION = 'manual:v2.0'

const SEASONS = [
  { code: 'spring', label: '春季' },
  { code: 'summer', label: '夏季' },
  { code: 'autumn', label: '秋季' },
  { code: 'winter', label: '冬季' },
]
const SEASON_CODES = SEASONS.map((season) => season.code)
const SEASON_LABELS = Object.fromEntries(SEASONS.map((season) => [season.code, season.label]))
const SEASON_ALIASES = {
  spring: 'spring',
  春: 'spring',
  春季: 'spring',
  summer: 'summer',
  夏: 'summer',
  夏季: 'summer',
  autumn: 'autumn',
  fall: 'autumn',
  秋: 'autumn',
  秋季: 'autumn',
  winter: 'winter',
  冬: 'winter',
  冬季: 'winter',
}

const SEASON_METRICS = [
  { field: 'avgTemperature', label: '气温', min: -100, max: 100 },
  { field: 'precipitation', label: '降水', min: 0, max: 100000 },
  { field: 'avgWindSpeed', label: '风速', min: 0, max: 100 },
  { field: 'pressureAvg', label: '气压', min: 0, max: 200 },
  { field: 'oxygenPct', label: '氧气', min: 0, max: 100 },
  { field: 'co2Ppm', label: '二氧化碳', min: 0, max: 100000 },
  { field: 'ph', label: 'pH', min: 0, max: 14 },
]

const HAZARD_METRICS = [
  { field: 'typhoonPct', label: '台风概率', min: 0, max: 100 },
  { field: 'droughtPct', label: '干旱概率', min: 0, max: 100 },
  { field: 'heavyRainPct', label: '强降雨概率', min: 0, max: 100 },
  { field: 'heavySnowPct', label: '强降雪概率', min: 0, max: 100 },
  { field: 'sandstormPct', label: '沙尘暴概率', min: 0, max: 100 },
  { field: 'hazePct', label: '雾霾概率', min: 0, max: 100 },
]
const HAZARD_FIELDS = HAZARD_METRICS.map((metric) => metric.field)

function normalizeReferenceVersion(value) {
  const text = normalizeOptionalString(value)
  if (!text) return MANUAL_REFERENCE_VERSION
  if (text.length > 20) throw new AppError(40001, '参考版本不能超过 20 个字符', 400)
  return text
}

function normalizeSeasonKey(value) {
  if (value === null || value === undefined) return null
  const key = String(value).trim().toLowerCase()
  return SEASON_ALIASES[key] || null
}

function requireMetric(value, label, metric) {
  if (value === undefined || value === null || value === '') {
    throw new AppError(40001, `${label}不能为空`, 400)
  }
  const number = Number(value)
  if (!Number.isFinite(number)) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  if (number < metric.min || number > metric.max) {
    throw new AppError(40001, `${label}必须在 ${metric.min} 至 ${metric.max} 之间`, 400)
  }
  return round2(number)
}

function toSeasonEntries(input, label) {
  if (Array.isArray(input)) {
    return input.map((item) => ({ key: item?.season, value: item }))
  }
  if (input && typeof input === 'object') {
    return Object.entries(input).map(([key, value]) => ({ key, value }))
  }
  throw new AppError(40001, `${label}格式不正确`, 400)
}

function normalizeSeasonMap(input, label) {
  const map = new Map()
  for (const { key, value } of toSeasonEntries(input, label)) {
    const season = normalizeSeasonKey(key)
    if (!season) throw new AppError(40001, `${label}季节取值不正确：${key}`, 400)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new AppError(40001, `${label}数据格式不正确`, 400)
    }
    if (map.has(season)) {
      throw new AppError(40001, `${label}季节重复：${SEASON_LABELS[season]}`, 400)
    }
    map.set(season, value)
  }
  return map
}

function requireCompleteSeasons(map, label) {
  const missing = SEASON_CODES.filter((code) => !map.has(code))
  if (missing.length > 0) {
    throw new AppError(
      40001,
      `${label}数据不完整，缺少：${missing.map((code) => SEASON_LABELS[code]).join('、')}`,
      400,
    )
  }
}

function validateSeasonMap(map) {
  requireCompleteSeasons(map, '四季气候')
  return SEASON_CODES.map((season) => {
    const item = map.get(season)
    const row = { season }
    for (const metric of SEASON_METRICS) {
      row[metric.field] = requireMetric(
        item[metric.field],
        `${SEASON_LABELS[season]}${metric.label}`,
        metric,
      )
    }
    return row
  })
}

function validateHazardMap(map) {
  requireCompleteSeasons(map, '灾害概率')
  return SEASON_CODES.map((season) => {
    const item = map.get(season)
    const row = { season }
    for (const metric of HAZARD_METRICS) {
      row[metric.field] = requireMetric(
        item[metric.field],
        `${SEASON_LABELS[season]}${metric.label}`,
        metric,
      )
    }
    return row
  })
}

function hasEmbeddedHazards(input) {
  for (const { value } of toSeasonEntries(input, '四季气候')) {
    if (!value || typeof value !== 'object') continue
    const source = value.hazards && typeof value.hazards === 'object' ? value.hazards : value
    if (HAZARD_FIELDS.some((field) => source[field] !== undefined)) return true
  }
  return false
}

function extractEmbeddedHazards(input) {
  const map = new Map()
  for (const { key, value } of toSeasonEntries(input, '四季气候')) {
    const season = normalizeSeasonKey(key)
    if (!season) continue
    const source = value?.hazards && typeof value.hazards === 'object' ? value.hazards : value
    map.set(season, source)
  }
  return map
}

function serializeSeason(row) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    climateLocationId: plain.climateLocationId,
    season: plain.season,
    seasonLabel: SEASON_LABELS[plain.season] || plain.season,
    avgTemperature: toNumberOrNull(plain.avgTemperature),
    precipitation: toNumberOrNull(plain.precipitation),
    avgWindSpeed: toNumberOrNull(plain.avgWindSpeed),
    pressureAvg: toNumberOrNull(plain.pressureAvg),
    oxygenPct: toNumberOrNull(plain.oxygenPct),
    co2Ppm: toNumberOrNull(plain.co2Ppm),
    ph: toNumberOrNull(plain.ph),
    referenceVersion: plain.referenceVersion,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeHazard(row) {
  const plain = row.toJSON ? row.toJSON() : row
  return {
    id: plain.id,
    climateLocationId: plain.climateLocationId,
    season: plain.season,
    seasonLabel: SEASON_LABELS[plain.season] || plain.season,
    typhoonPct: toNumberOrNull(plain.typhoonPct),
    droughtPct: toNumberOrNull(plain.droughtPct),
    heavyRainPct: toNumberOrNull(plain.heavyRainPct),
    heavySnowPct: toNumberOrNull(plain.heavySnowPct),
    sandstormPct: toNumberOrNull(plain.sandstormPct),
    hazePct: toNumberOrNull(plain.hazePct),
    referenceVersion: plain.referenceVersion,
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function serializeLocation(location, user, extras = {}) {
  const plain = location.toJSON ? location.toJSON() : location
  const isAdmin = scopeService.isAdmin(user)
  const currentId = scopeService.userId(user)
  const isOwner = !plain.isBuiltin && Number(plain.ownerUserId) === Number(currentId)
  return {
    id: plain.id,
    name: plain.name,
    ownerUserId: plain.ownerUserId,
    isBuiltin: Boolean(plain.isBuiltin),
    source: plain.source,
    status: plain.status,
    description: plain.description,
    isOwner,
    canEdit: Boolean(!plain.isBuiltin && (isOwner || isAdmin)),
    ownerName: extras.ownerName ?? null,
    ownerUsername: extras.ownerUsername ?? null,
    ownerUserName: extras.ownerUserName ?? null,
    referenceVersion: extras.referenceVersion ?? null,
    farmCount: extras.farmCount ?? 0,
    seasonCount: extras.seasonCount ?? 0,
    hazardCount: extras.hazardCount ?? 0,
    profileComplete: Boolean(
      extras.seasonCount === 4 && extras.hazardCount === 4,
    ),
    createdAt: iso(plain.createdAt),
    updatedAt: iso(plain.updatedAt),
  }
}

function visibilityWhere(user) {
  if (scopeService.isAdmin(user)) return {}
  const currentId = scopeService.userId(user)
  return {
    [Op.or]: [{ isBuiltin: true }, { ownerUserId: currentId }],
  }
}

async function listClimateLocations(query = {}, user) {
  const and = []
  // Op.or 为 Symbol 键，不能用 Object.keys 判断是否为空
  if (!scopeService.isAdmin(user)) and.push(visibilityWhere(user))

  const keyword = normalizeOptionalString(query.keyword)
  if (keyword) {
    if (keyword.length > 50) throw new AppError(40001, '搜索关键字不能超过 50 个字符', 400)
    and.push({
      [Op.or]: [
        { name: { [Op.like]: `%${keyword}%` } },
        { description: { [Op.like]: `%${keyword}%` } },
      ],
    })
  }
  if (query.status !== undefined && query.status !== '') {
    and.push({ status: parseEnumValue(query.status, ['active', 'disabled'], '状态') })
  }
  if (query.isBuiltin !== undefined && query.isBuiltin !== '') {
    and.push({ isBuiltin: parseBooleanFlag(query.isBuiltin, '是否内置') })
  }
  if (query.mine !== undefined && query.mine !== '' && parseBooleanFlag(query.mine, '仅看我创建的')) {
    and.push({ ownerUserId: scopeService.userId(user), isBuiltin: false })
  }
  if (query.source !== undefined && query.source !== '') {
    const source = normalizeOptionalString(query.source)
    if (source) and.push({ source })
  }

  const where = and.length > 0 ? { [Op.and]: and } : {}
  const order = [
    ['isBuiltin', 'DESC'],
    ['id', 'ASC'],
  ]
  const paginated = query.page !== undefined || query.pageSize !== undefined
  let rows
  let total
  if (paginated) {
    const { page, pageSize, offset, limit } = parsePagination(query)
    const result = await ClimateLocation.findAndCountAll({ where, order, limit, offset })
    rows = result.rows
    total = result.count
    query = { ...query, page, pageSize }
  } else {
    rows = await ClimateLocation.findAll({ where, order })
    total = rows.length
  }

  const ids = rows.map((row) => row.id)
  const ownerIds = [
    ...new Set(
      rows
        .filter((row) => !row.isBuiltin && row.ownerUserId)
        .map((row) => row.ownerUserId),
    ),
  ]
  const [seasons, hazards, owners, farmRows] = ids.length
    ? await Promise.all([
        ClimateSeasonProfile.findAll({
          where: { climateLocationId: { [Op.in]: ids } },
          attributes: ['climateLocationId', 'season', 'referenceVersion'],
        }),
        ClimateHazardProfile.findAll({
          where: { climateLocationId: { [Op.in]: ids } },
          attributes: ['climateLocationId', 'season'],
        }),
        ownerIds.length
          ? User.findAll({
              where: { id: { [Op.in]: ownerIds } },
              attributes: ['id', 'username', 'realName'],
            })
          : [],
        sequelize.query(
          `SELECT climate_location_id, COUNT(*) AS total
             FROM farms
            WHERE climate_location_id IN (:ids)
            GROUP BY climate_location_id`,
          { replacements: { ids }, type: QueryTypes.SELECT },
        ),
      ])
    : [[], [], [], []]
  const seasonCounts = new Map()
  const hazardCounts = new Map()
  const referenceVersions = new Map()
  const ownerMap = new Map(owners.map((owner) => [String(owner.id), owner]))
  const farmCounts = new Map(
    farmRows.map((row) => [String(row.climate_location_id), Number(row.total)]),
  )
  for (const row of seasons) {
    const key = String(row.climateLocationId)
    seasonCounts.set(key, (seasonCounts.get(key) || 0) + 1)
    if (!referenceVersions.has(key) && row.referenceVersion) {
      referenceVersions.set(key, row.referenceVersion)
    }
  }
  for (const row of hazards) {
    const key = String(row.climateLocationId)
    hazardCounts.set(key, (hazardCounts.get(key) || 0) + 1)
  }

  const list = rows.map((location) => {
    const owner = location.ownerUserId ? ownerMap.get(String(location.ownerUserId)) : null
    const ownerName = owner ? owner.realName || owner.username : null
    return serializeLocation(location, user, {
      seasonCount: seasonCounts.get(String(location.id)) || 0,
      hazardCount: hazardCounts.get(String(location.id)) || 0,
      ownerName,
      ownerUsername: owner ? owner.username : null,
      ownerUserName: ownerName,
      referenceVersion: referenceVersions.get(String(location.id)) || null,
      farmCount: farmCounts.get(String(location.id)) || 0,
    })
  })
  const result = { list, total }
  if (paginated) {
    result.page = query.page
    result.pageSize = query.pageSize
  }
  return result
}

async function loadLocationWithProfiles(location, user) {
  const [seasons, hazards, owner, farmCount] = await Promise.all([
    ClimateSeasonProfile.findAll({ where: { climateLocationId: location.id } }),
    ClimateHazardProfile.findAll({ where: { climateLocationId: location.id } }),
    location.ownerUserId ? User.findByPk(location.ownerUserId, { attributes: ['id', 'username', 'realName', 'status'] }) : null,
    Farm.count({ where: { climateLocationId: location.id } }),
  ])
  const seasonOrder = new Map(SEASON_CODES.map((code, index) => [code, index]))
  seasons.sort((a, b) => (seasonOrder.get(a.season) ?? 99) - (seasonOrder.get(b.season) ?? 99))
  hazards.sort((a, b) => (seasonOrder.get(a.season) ?? 99) - (seasonOrder.get(b.season) ?? 99))
  const isOwner = !location.isBuiltin && Number(location.ownerUserId) === Number(scopeService.userId(user))
  const ownerName = owner ? owner.realName || owner.username : null
  const referenceVersion =
    seasons.find((season) => season.referenceVersion)?.referenceVersion ||
    hazards.find((hazard) => hazard.referenceVersion)?.referenceVersion ||
    null
  return {
    ...serializeLocation(location, user, {
      seasonCount: seasons.length,
      hazardCount: hazards.length,
      ownerName,
      ownerUsername: owner ? owner.username : null,
      ownerUserName: ownerName,
      referenceVersion,
      farmCount,
    }),
    isOwner,
    owner: serializeUserBrief(owner),
    seasons: seasons.map(serializeSeason),
    hazards: hazards.map(serializeHazard),
  }
}

async function getClimateLocation(id, user) {
  const locationId = parseId(id, '气候场景')
  const location = await scopeService.getVisibleClimateLocation(locationId, user)
  return loadLocationWithProfiles(location, user)
}

async function assertNameAvailable(name, ownerUserId, excludeId, transaction) {
  const builtin = await ClimateLocation.findOne({
    where: {
      name,
      isBuiltin: true,
      ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
    },
    transaction,
  })
  if (builtin) throw new AppError(40901, '气候场景名称与内置城市重复', 409)
  const custom = await ClimateLocation.findOne({
    where: {
      name,
      isBuiltin: false,
      ownerUserId,
      ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
    },
    transaction,
  })
  if (custom) throw new AppError(40901, '当前账号下已存在同名气候场景', 409)
}

function parseProfilePayload(payload) {
  const seasonMap = payload.seasons !== undefined ? normalizeSeasonMap(payload.seasons, '四季气候') : null
  let hazardMap = payload.hazards !== undefined ? normalizeSeasonMap(payload.hazards, '灾害概率') : null
  if (seasonMap && !hazardMap && hasEmbeddedHazards(payload.seasons)) {
    hazardMap = extractEmbeddedHazards(payload.seasons)
  }
  return {
    seasonRows: seasonMap ? validateSeasonMap(seasonMap) : null,
    hazardRows: hazardMap ? validateHazardMap(hazardMap) : null,
    hasHazardData: Boolean(hazardMap),
  }
}

async function createClimateLocation(payload = {}, user) {
  const name = requiredText(payload.name, '气候场景名称', 100)
  const description = optionalText(payload.description, '场景说明', 255)
  const source = optionalText(payload.source, '数据来源', 50) || '用户自定义'
  const status = parseStatus(payload.status)
  const ownerUserId = scopeService.userId(user)
  const referenceVersion = normalizeReferenceVersion(payload.referenceVersion)

  const seasonMap = normalizeSeasonMap(payload.seasons, '四季气候')
  let hazardMap = payload.hazards !== undefined ? normalizeSeasonMap(payload.hazards, '灾害概率') : null
  if (!hazardMap && hasEmbeddedHazards(payload.seasons)) {
    hazardMap = extractEmbeddedHazards(payload.seasons)
  }
  if (!hazardMap) throw new AppError(40001, '灾害概率数据不能为空', 400)
  const seasonRows = validateSeasonMap(seasonMap)
  const hazardRows = validateHazardMap(hazardMap)

  let location
  try {
    location = await sequelize.transaction(async (transaction) => {
      await assertNameAvailable(name, ownerUserId, null, transaction)
      const row = await ClimateLocation.create(
        {
          name,
          ownerUserId,
          isBuiltin: false,
          source,
          status,
          description,
        },
        { transaction },
      )
      await ClimateSeasonProfile.bulkCreate(
        seasonRows.map((season) => ({
          ...season,
          climateLocationId: row.id,
          referenceVersion,
        })),
        { transaction },
      )
      await ClimateHazardProfile.bulkCreate(
        hazardRows.map((hazard) => ({
          ...hazard,
          climateLocationId: row.id,
          referenceVersion,
        })),
        { transaction },
      )
      return row
    })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '气候场景数据重复，请检查名称与四季数据', 409)
    }
    throw error
  }
  return loadLocationWithProfiles(location, user)
}

async function loadWritableLocation(id, user, options = {}) {
  const locationId = parseId(id, '气候场景')
  const location = await scopeService.getVisibleClimateLocation(locationId, user, {
    transaction: options.transaction,
    lock: options.lock,
  })
  if (location.isBuiltin) {
    throw new AppError(40901, '内置城市气候场景不可修改或删除', 409)
  }
  return location
}

async function updateClimateLocation(id, payload = {}, user) {
  const recognized = ['name', 'description', 'source', 'status', 'seasons', 'hazards', 'referenceVersion']
  if (!recognized.some((key) => payload[key] !== undefined)) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }
  const referenceVersion = normalizeReferenceVersion(payload.referenceVersion)
  const profileData = parseProfilePayload(payload)
  const hasProfiles = profileData.seasonRows !== null || profileData.hazardRows !== null

  let location
  try {
    location = await sequelize.transaction(async (transaction) => {
      const row = await loadWritableLocation(id, user, { transaction, lock: transaction.LOCK.UPDATE })
      const updates = {}
      if (payload.name !== undefined) {
        const name = requiredText(payload.name, '气候场景名称', 100)
        if (name !== row.name) {
          await assertNameAvailable(name, row.ownerUserId, row.id, transaction)
          updates.name = name
        }
      }
      if (payload.description !== undefined) {
        updates.description = optionalText(payload.description, '场景说明', 255)
      }
      if (payload.source !== undefined) {
        updates.source = optionalText(payload.source, '数据来源', 50) || '用户自定义'
      }
      if (payload.status !== undefined) {
        updates.status = parseStatus(payload.status)
      }
      if (Object.keys(updates).length > 0) {
        await row.update(updates, { transaction })
      }

      if (profileData.seasonRows) {
        await ClimateSeasonProfile.destroy({ where: { climateLocationId: row.id }, transaction })
        await ClimateSeasonProfile.bulkCreate(
          profileData.seasonRows.map((season) => ({
            ...season,
            climateLocationId: row.id,
            referenceVersion,
          })),
          { transaction },
        )
      }
      if (profileData.hazardRows) {
        await ClimateHazardProfile.destroy({ where: { climateLocationId: row.id }, transaction })
        await ClimateHazardProfile.bulkCreate(
          profileData.hazardRows.map((hazard) => ({
            ...hazard,
            climateLocationId: row.id,
            referenceVersion,
          })),
          { transaction },
        )
      }
      return row
    })
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '气候场景数据重复，请检查名称与四季数据', 409)
    }
    throw error
  }
  return loadLocationWithProfiles(location, user)
}

async function updateClimateLocationStatus(id, payload = {}, user) {
  const status = parseEnumValue(payload.status, ['active', 'disabled'], '状态')
  const location = await sequelize.transaction(async (transaction) => {
    const row = await loadWritableLocation(id, user, { transaction, lock: transaction.LOCK.UPDATE })
    await row.update({ status }, { transaction })
    return row
  })
  return loadLocationWithProfiles(location, user)
}

async function deleteClimateLocation(id, user) {
  const location = await sequelize.transaction(async (transaction) => {
    const row = await loadWritableLocation(id, user, { transaction, lock: transaction.LOCK.UPDATE })
    const references = await findReferenceSources(
      row.id,
      [
        { table: 'farms', column: 'climate_location_id', label: '农场' },
        { table: 'farm_config_versions', column: 'climate_location_id', label: '配置版本' },
        { table: 'crop_planting_methods', column: 'climate_location_id', label: '作物种植方式推荐' },
        { table: 'environment_observations', column: 'climate_location_id', label: '环境观测' },
      ],
      { transaction },
    )
    if (references.length > 0) {
      throw new AppError(
        40901,
        `该气候场景已被以下数据引用：${references.join('、')}，不能删除，可停用。`,
        409,
      )
    }
    await ClimateSeasonProfile.destroy({ where: { climateLocationId: row.id }, transaction })
    await ClimateHazardProfile.destroy({ where: { climateLocationId: row.id }, transaction })
    await row.destroy({ transaction })
    return row
  })
  return { id: location.id, name: location.name }
}

module.exports = {
  SEASONS,
  SEASON_METRICS,
  HAZARD_METRICS,
  HAZARD_FIELDS,
  listClimateLocations,
  getClimateLocation,
  createClimateLocation,
  updateClimateLocation,
  updateClimateLocationStatus,
  deleteClimateLocation,
}

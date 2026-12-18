const { QueryTypes, Op } = require('sequelize')
const {
  sequelize,
  Device,
  Farm,
  FarmArea,
} = require('../models')
const AppError = require('../utils/AppError')
const { findReferenceSources } = require('../utils/referenceCheck')
const { parsePagination } = require('../utils/pagination')
const { parseNullableNumber } = require('../utils/numbers')
const {
  normalizeOptionalString,
  normalizeRequiredString,
} = require('../utils/validators')
const { serializeDevice } = require('../utils/serializers')
const { METRICS } = require('../utils/metrics')

const DEVICE_STATUSES = ['active', 'disabled']

const DEVICE_REFERENCES = [
  { table: 'environment_data', column: 'device_id', label: '环境数据' },
  { table: 'warning_records', column: 'device_id', label: '预警记录' },
]

const deviceIncludes = [
  { model: Farm, as: 'farm', attributes: ['id', 'name', 'status'] },
  {
    model: FarmArea,
    as: 'farmArea',
    attributes: ['id', 'name', 'farmId', 'status'],
  },
]

function parseId(value, label) {
  const number = parseNullableNumber(value, label)
  if (number === null || !Number.isInteger(number) || number <= 0) {
    throw new AppError(40001, `${label}格式不正确`, 400)
  }
  return number
}

function parseNullableId(value, label) {
  if (value === null || value === undefined || value === '') return null
  return parseId(value, label)
}

function normalizeType(value) {
  if (!METRICS.includes(value)) {
    throw new AppError(40001, '设备类型值不正确', 400)
  }
  return value
}

function normalizeStatus(value, fallback) {
  const status = value === undefined ? fallback : value
  if (!DEVICE_STATUSES.includes(status)) {
    throw new AppError(40001, '设备状态值不正确', 400)
  }
  return status
}

async function validateReferences(farmId, areaId) {
  const farm = await Farm.findByPk(farmId, { attributes: ['id'] })
  if (!farm) throw new AppError(40001, '农场不存在', 400)
  if (areaId !== null) {
    const area = await FarmArea.findByPk(areaId, {
      attributes: ['id', 'farmId'],
    })
    if (!area) throw new AppError(40001, '区域不存在', 400)
    if (Number(area.farmId) !== Number(farmId)) {
      throw new AppError(40001, '所选区域不属于所选农场', 400)
    }
  }
}

async function getLatestSamples(deviceIds) {
  const map = new Map()
  if (!deviceIds || deviceIds.length === 0) return map
  const rows = await sequelize.query(
    `SELECT id, device_id, metric, value, collect_time
       FROM (
         SELECT ed.id, ed.device_id, ed.metric, ed.value, ed.collect_time,
                ROW_NUMBER() OVER (
                  PARTITION BY ed.device_id
                  ORDER BY ed.collect_time DESC, ed.id DESC
                ) AS rn
           FROM environment_data ed
           JOIN devices d ON d.id = ed.device_id AND d.type = ed.metric
          WHERE ed.device_id IN (:ids)
       ) ranked
      WHERE rn = 1`,
    {
      replacements: { ids: deviceIds.map((id) => Number(id)) },
      type: QueryTypes.SELECT,
    },
  )
  for (const row of rows) {
    map.set(String(row.device_id), {
      id: row.id,
      metric: row.metric,
      value: row.value,
      collectTime: row.collect_time,
    })
  }
  return map
}

async function serializeDevices(devices) {
  const latestMap = await getLatestSamples(devices.map((device) => device.id))
  return devices.map((device) =>
    serializeDevice(device, latestMap.get(String(device.id)) || null),
  )
}

async function loadDeviceEntity(id) {
  const device = await Device.findByPk(id, { include: deviceIncludes })
  if (!device) throw new AppError(40401, '模拟设备不存在', 404)
  return device
}

async function getDevice(id) {
  const device = await loadDeviceEntity(id)
  const [serialized] = await serializeDevices([device])
  return serialized
}

async function listDevices(query = {}) {
  const { page, pageSize, offset, limit } = parsePagination(query)
  const where = {}
  const keyword = normalizeOptionalString(query.keyword || query.name)
  if (keyword) {
    where[Op.or] = [
      { deviceNo: { [Op.like]: `%${keyword}%` } },
      { name: { [Op.like]: `%${keyword}%` } },
    ]
  }
  if (query.farmId) where.farmId = query.farmId
  if (query.areaId) where.areaId = query.areaId
  if (query.type) where.type = query.type
  if (query.status) where.status = query.status

  const result = await Device.findAndCountAll({
    where,
    include: deviceIncludes,
    distinct: true,
    limit,
    offset,
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC'],
    ],
  })
  return {
    list: await serializeDevices(result.rows),
    total: result.count,
    page,
    pageSize,
  }
}

async function createDevice(payload) {
  const deviceNo = normalizeRequiredString(payload.deviceNo)
  const name = normalizeRequiredString(payload.name)
  if (!deviceNo) throw new AppError(40001, '设备编号不能为空', 400)
  if (!name) throw new AppError(40001, '设备名称不能为空', 400)
  const type = normalizeType(payload.type)
  const farmId = parseId(payload.farmId, '绑定农场')
  const areaId = parseNullableId(payload.areaId, '绑定区域')
  const status = normalizeStatus(payload.status, 'active')
  await validateReferences(farmId, areaId)

  const duplicate = await Device.findOne({ where: { deviceNo } })
  if (duplicate) throw new AppError(40901, '设备编号已存在', 409)
  try {
    const device = await Device.create({
      deviceNo,
      name,
      type,
      farmId,
      areaId,
      status,
      remark: normalizeOptionalString(payload.remark),
    })
    return getDevice(device.id)
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '设备编号已存在', 409)
    }
    throw error
  }
}

async function updateDevice(id, payload) {
  const device = await loadDeviceEntity(id)
  const updates = {}

  if (payload.deviceNo !== undefined) {
    const deviceNo = normalizeRequiredString(payload.deviceNo)
    if (!deviceNo) throw new AppError(40001, '设备编号不能为空', 400)
    if (deviceNo !== device.deviceNo) {
      const duplicate = await Device.findOne({
        where: { deviceNo, id: { [Op.ne]: device.id } },
      })
      if (duplicate) throw new AppError(40901, '设备编号已存在', 409)
      updates.deviceNo = deviceNo
    }
  }
  if (payload.name !== undefined) {
    const name = normalizeRequiredString(payload.name)
    if (!name) throw new AppError(40001, '设备名称不能为空', 400)
    updates.name = name
  }
  if (payload.type !== undefined) {
    updates.type = normalizeType(payload.type)
  }
  if (payload.farmId !== undefined) {
    updates.farmId = parseId(payload.farmId, '绑定农场')
  }
  if (payload.areaId !== undefined) {
    updates.areaId = parseNullableId(payload.areaId, '绑定区域')
  }
  if (payload.status !== undefined) {
    updates.status = normalizeStatus(payload.status)
  }
  if (payload.remark !== undefined) {
    updates.remark = normalizeOptionalString(payload.remark)
  }
  if (Object.keys(updates).length === 0) {
    throw new AppError(40001, '请提供需要修改的字段', 400)
  }

  const farmId = updates.farmId !== undefined ? updates.farmId : device.farmId
  const areaId = updates.areaId !== undefined ? updates.areaId : device.areaId
  await validateReferences(farmId, areaId)

  try {
    await device.update(updates)
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError') {
      throw new AppError(40901, '设备编号已存在', 409)
    }
    throw error
  }
  return getDevice(device.id)
}

async function updateDeviceStatus(id, status) {
  const device = await loadDeviceEntity(id)
  await device.update({ status: normalizeStatus(status) })
  return getDevice(device.id)
}

async function deleteDevice(id) {
  const device = await loadDeviceEntity(id)
  const references = await findReferenceSources(device.id, DEVICE_REFERENCES)
  if (references.length > 0) {
    throw new AppError(
      40901,
      `该设备存在以下关联记录：${references.join('、')}，不能删除，可改为停用。`,
      409,
    )
  }
  const result = { id: device.id, deviceNo: device.deviceNo, name: device.name }
  await device.destroy()
  return result
}

module.exports = {
  listDevices,
  getDevice,
  createDevice,
  updateDevice,
  updateDeviceStatus,
  deleteDevice,
  getLatestSamples,
  deviceIncludes,
}

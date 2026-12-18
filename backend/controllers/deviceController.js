const deviceService = require('../services/deviceService')
const operationLogService = require('../services/operationLogService')
const { sendSuccess } = require('../utils/response')

async function listDevices(req, res) {
  sendSuccess(res, await deviceService.listDevices(req.query))
}

async function getDevice(req, res) {
  sendSuccess(res, { device: await deviceService.getDevice(req.params.id) })
}

async function createDevice(req, res) {
  const device = await deviceService.createDevice(req.body)
  await operationLogService.logRequest(req, {
    module: '设备管理',
    action: '新增模拟设备',
    targetType: 'device',
    targetId: device.id,
    detail: `新增模拟设备 ${device.deviceNo} ${device.name}`,
    result: 'success',
  })
  sendSuccess(res, { device })
}

async function updateDevice(req, res) {
  const device = await deviceService.updateDevice(req.params.id, req.body)
  await operationLogService.logRequest(req, {
    module: '设备管理',
    action: '编辑模拟设备',
    targetType: 'device',
    targetId: device.id,
    detail: `编辑模拟设备 ${device.deviceNo} ${device.name}`,
    result: 'success',
  })
  sendSuccess(res, { device })
}

async function updateDeviceStatus(req, res) {
  const device = await deviceService.updateDeviceStatus(
    req.params.id,
    req.body.status,
  )
  await operationLogService.logRequest(req, {
    module: '设备管理',
    action: device.status === 'active' ? '启用模拟设备' : '停用模拟设备',
    targetType: 'device',
    targetId: device.id,
    detail: `${device.status === 'active' ? '启用' : '停用'}模拟设备 ${device.deviceNo}`,
    result: 'success',
  })
  sendSuccess(res, { device })
}

async function deleteDevice(req, res) {
  const deleted = await deviceService.deleteDevice(req.params.id)
  await operationLogService.logRequest(req, {
    module: '设备管理',
    action: '删除模拟设备',
    targetType: 'device',
    targetId: deleted.id,
    detail: `删除模拟设备 ${deleted.deviceNo} ${deleted.name}`,
    result: 'success',
  })
  sendSuccess(res, null)
}

module.exports = {
  listDevices,
  getDevice,
  createDevice,
  updateDevice,
  updateDeviceStatus,
  deleteDevice,
}

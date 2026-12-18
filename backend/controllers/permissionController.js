const permissionService = require('../services/permissionService')
const { sendSuccess } = require('../utils/response')

async function getPermissionTree(_req, res) {
  const tree = await permissionService.getPermissionTree()
  sendSuccess(res, { tree })
}

module.exports = {
  getPermissionTree,
}

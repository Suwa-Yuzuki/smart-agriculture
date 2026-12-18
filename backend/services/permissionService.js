const { Permission } = require('../models')

function sortPermissions(a, b) {
  return Number(a.sort || 0) - Number(b.sort || 0) || Number(a.id) - Number(b.id)
}

function buildPermissionTree(permissions) {
  const nodes = permissions.map((permission) => ({
    ...permission,
    children: [],
  }))
  const nodeMap = new Map(nodes.map((node) => [String(node.id), node]))
  const roots = []

  for (const node of nodes) {
    const parent = node.parentId != null ? nodeMap.get(String(node.parentId)) : null
    if (parent) parent.children.push(node)
    else roots.push(node)
  }

  const sortNodes = (list) => {
    list.sort(sortPermissions)
    list.forEach((node) => sortNodes(node.children))
  }
  sortNodes(roots)
  return roots
}

async function getPermissionTree() {
  const permissions = await Permission.findAll({
    order: [
      ['sort', 'ASC'],
      ['id', 'ASC'],
    ],
  })
  return buildPermissionTree(permissions.map((permission) => permission.toJSON()))
}

module.exports = {
  getPermissionTree,
}

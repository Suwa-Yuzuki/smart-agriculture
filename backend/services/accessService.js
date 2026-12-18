const { User, Role, Permission } = require('../models')

const PERMISSION_ATTRIBUTES = [
  'id',
  'parentId',
  'name',
  'code',
  'type',
  'portal',
  'routePath',
  'component',
  'icon',
  'sort',
  'description',
]

function sortPermissions(a, b) {
  return Number(a.sort || 0) - Number(b.sort || 0) || Number(a.id) - Number(b.id)
}

function buildMenuTree(permissions) {
  const nodes = permissions
    .filter((permission) => permission.type === 'menu')
    .map((permission) => ({ ...permission, children: [] }))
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

async function getUserAccess(userId) {
  const user = await User.findByPk(userId, {
    attributes: { exclude: ['passwordHash'] },
    include: [
      {
        model: Role,
        as: 'roles',
        attributes: [
          'id',
          'name',
          'code',
          'description',
          'status',
          'isSystem',
          'createdAt',
          'updatedAt',
        ],
      },
    ],
  })
  if (!user) return null

  const activeRoles = user.roles.filter((role) => role.status === 'active')
  let permissions

  if (activeRoles.some((role) => role.code === 'admin')) {
    permissions = await Permission.findAll({
      attributes: PERMISSION_ATTRIBUTES,
      order: [
        ['sort', 'ASC'],
        ['id', 'ASC'],
      ],
    })
  } else if (activeRoles.length === 0) {
    permissions = []
  } else {
    permissions = await Permission.findAll({
      attributes: PERMISSION_ATTRIBUTES,
      include: [
        {
          model: Role,
          as: 'roles',
          attributes: [],
          through: { attributes: [] },
          where: {
            id: activeRoles.map((role) => role.id),
            status: 'active',
          },
          required: true,
        },
      ],
      distinct: true,
      order: [
        ['sort', 'ASC'],
        ['id', 'ASC'],
      ],
    })
  }

  const permissionList = permissions.map((permission) => permission.toJSON())
  return {
    user: user.toJSON(),
    permissions: permissionList.map((permission) => permission.code),
    menus: buildMenuTree(permissionList),
    hasAdminPortal: permissionList.some(
      (permission) =>
        permission.type === 'menu' && permission.portal === 'admin' && permission.routePath,
    ),
    hasUserPortal: permissionList.some(
      (permission) =>
        permission.type === 'menu' && permission.portal === 'user' && permission.routePath,
    ),
  }
}

module.exports = {
  getUserAccess,
  buildMenuTree,
}

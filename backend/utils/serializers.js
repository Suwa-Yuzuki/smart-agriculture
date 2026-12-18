function serializeRole(role) {
  if (!role) return null
  const plain = role.toJSON ? role.toJSON() : role
  return {
    id: plain.id,
    name: plain.name,
    code: plain.code,
    description: plain.description,
    status: plain.status,
    isSystem: Boolean(plain.isSystem),
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
}

function serializeUser(user) {
  if (!user) return null
  const plain = user.toJSON ? user.toJSON() : user
  const result = {
    id: plain.id,
    username: plain.username,
    realName: plain.realName,
    phone: plain.phone,
    email: plain.email,
    status: plain.status,
    mustChangePassword: Boolean(plain.mustChangePassword),
    lastLoginAt: plain.lastLoginAt,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
  }
  if (Array.isArray(plain.roles)) {
    result.roles = plain.roles.map(serializeRole)
  }
  return result
}

function serializeSession(access) {
  return {
    user: serializeUser(access.user),
    permissions: access.permissions,
    menus: access.user.mustChangePassword ? [] : access.menus,
    mustChangePassword: Boolean(access.user.mustChangePassword),
    hasAdminPortal: Boolean(access.hasAdminPortal),
    hasUserPortal: Boolean(access.hasUserPortal),
  }
}

module.exports = {
  serializeRole,
  serializeUser,
  serializeSession,
}

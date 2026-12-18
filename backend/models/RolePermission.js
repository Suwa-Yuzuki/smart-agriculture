module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'RolePermission',
    {
      roleId: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        field: 'role_id',
      },
      permissionId: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        field: 'permission_id',
      },
    },
    {
      tableName: 'role_permissions',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

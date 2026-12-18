module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'UserRole',
    {
      userId: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        field: 'user_id',
      },
      roleId: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        field: 'role_id',
      },
    },
    {
      tableName: 'user_roles',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

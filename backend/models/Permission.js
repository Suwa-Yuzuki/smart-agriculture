module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Permission',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      parentId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'parent_id',
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      code: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true,
      },
      type: {
        type: DataTypes.ENUM('menu', 'button', 'api'),
        allowNull: false,
        defaultValue: 'api',
      },
      portal: {
        type: DataTypes.ENUM('user', 'admin', 'common'),
        allowNull: false,
        defaultValue: 'common',
      },
      routePath: {
        type: DataTypes.STRING(200),
        allowNull: true,
        field: 'route_path',
      },
      component: {
        type: DataTypes.STRING(200),
        allowNull: true,
      },
      icon: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      sort: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      description: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
    },
    {
      tableName: 'permissions',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

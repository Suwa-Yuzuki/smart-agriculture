module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Role',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      name: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      code: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      description: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      isSystem: {
        type: DataTypes.TINYINT(1),
        allowNull: false,
        defaultValue: 0,
        field: 'is_system',
      },
    },
    {
      tableName: 'roles',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'SystemConfig',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      configKey: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true,
        field: 'config_key',
      },
      configValue: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        field: 'config_value',
      },
      description: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      updatedBy: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'updated_by',
      },
    },
    {
      tableName: 'system_configs',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

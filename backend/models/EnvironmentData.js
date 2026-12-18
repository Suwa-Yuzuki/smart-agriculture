module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'EnvironmentData',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      deviceId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'device_id',
      },
      farmId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'farm_id',
      },
      areaId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'area_id',
      },
      metric: {
        type: DataTypes.ENUM('temperature', 'humidity', 'light'),
        allowNull: false,
      },
      value: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
      },
      collectTime: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'collect_time',
      },
    },
    {
      tableName: 'environment_data',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

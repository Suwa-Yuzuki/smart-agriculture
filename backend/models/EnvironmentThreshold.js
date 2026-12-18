module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'EnvironmentThreshold',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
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
      lowerLimit: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        field: 'lower_limit',
      },
      upperLimit: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        field: 'upper_limit',
      },
      enabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      remark: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      createdBy: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'created_by',
      },
    },
    {
      tableName: 'environment_thresholds',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

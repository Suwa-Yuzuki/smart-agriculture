module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'SimulationConfigMetric',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      configRegionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      conditionKey: { type: DataTypes.STRING(30), allowNull: false },
      lowerValue: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      upperValue: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      unit: { type: DataTypes.STRING(20), allowNull: true },
      rawValue: { type: DataTypes.STRING(255), allowNull: true },
      source: { type: DataTypes.STRING(20), allowNull: false },
      alertEnabled: { type: DataTypes.TINYINT(1), allowNull: false, defaultValue: 0 },
    },
    {
      tableName: 'simulation_config_metrics',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

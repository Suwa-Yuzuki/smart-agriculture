module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'SimulationDetector',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      configRegionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      detectorCode: { type: DataTypes.STRING(50), allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      metricKey: { type: DataTypes.STRING(30), allowNull: false },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      remark: { type: DataTypes.STRING(255), allowNull: true },
    },
    {
      tableName: 'simulation_detectors',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

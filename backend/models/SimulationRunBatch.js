module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'SimulationRunBatch',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      runId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      batchId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      growthStatus: {
        type: DataTypes.ENUM('planned', 'growing', 'harvestable', 'harvested'),
        allowNull: false,
      },
      riskStatus: {
        type: DataTypes.ENUM('normal', 'warning', 'affected'),
        allowNull: false,
      },
      expectedHarvestDate: { type: DataTypes.DATEONLY, allowNull: false },
      area: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      expectedYield: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      adjustedYield: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      lossRate: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
      unhandledWarningCount: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      tableName: 'simulation_run_batches',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

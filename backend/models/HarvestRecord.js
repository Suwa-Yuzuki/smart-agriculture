module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'HarvestRecord',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      batchId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      harvestDate: { type: DataTypes.DATEONLY, allowNull: false },
      harvestArea: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      yield: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      harvesterId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      source: {
        type: DataTypes.ENUM('manual', 'simulation'),
        allowNull: false,
        defaultValue: 'manual',
      },
      simulationRunId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      remark: { type: DataTypes.STRING(500), allowNull: true },
      createdBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    {
      tableName: 'harvest_records',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

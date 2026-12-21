module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'PlantingBatch',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      regionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      cropId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      batchNo: { type: DataTypes.STRING(64), allowNull: false },
      batchName: { type: DataTypes.STRING(150), allowNull: false },
      plantingDate: { type: DataTypes.DATEONLY, allowNull: false },
      expectedHarvestDate: { type: DataTypes.DATEONLY, allowNull: false },
      area: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      growthStatus: {
        type: DataTypes.ENUM('planned', 'growing', 'harvestable', 'harvested'),
        allowNull: false,
        defaultValue: 'planned',
      },
      riskStatus: {
        type: DataTypes.ENUM('normal', 'warning', 'affected'),
        allowNull: false,
        defaultValue: 'normal',
      },
      ownerUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      growthCycleDays: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      expectedYieldPerMu: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      referenceVersion: { type: DataTypes.STRING(100), allowNull: false },
      createdBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    {
      tableName: 'planting_batches',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

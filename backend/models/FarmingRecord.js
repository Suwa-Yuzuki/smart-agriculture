module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmingRecord',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      batchId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      operationType: {
        type: DataTypes.ENUM('sowing', 'fertilizing', 'irrigation', 'weeding'),
        allowNull: false,
      },
      operationDate: { type: DataTypes.DATEONLY, allowNull: false },
      content: { type: DataTypes.STRING(500), allowNull: true },
      material: { type: DataTypes.STRING(100), allowNull: true },
      amountPerMu: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      amountUnit: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'kg/亩' },
      sourceTemplateId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      sourceType: {
        type: DataTypes.ENUM('template', 'manual', 'simulation'),
        allowNull: false,
        defaultValue: 'manual',
      },
      simulationRunId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      status: {
        type: DataTypes.ENUM('planned', 'done'),
        allowNull: false,
        defaultValue: 'done',
      },
      remark: { type: DataTypes.STRING(500), allowNull: true },
      referenceVersion: { type: DataTypes.STRING(50), allowNull: true },
      createdBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    {
      tableName: 'farming_records',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

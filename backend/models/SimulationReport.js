module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'SimulationReport',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      runId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      reportNo: { type: DataTypes.STRING(64), allowNull: false },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      status: {
        type: DataTypes.ENUM('draft', 'pending_review', 'approved', 'rejected', 'voided'),
        allowNull: false,
        defaultValue: 'draft',
      },
      summary: { type: DataTypes.TEXT, allowNull: true },
      totalExpectedYield: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      totalAdjustedYield: { type: DataTypes.DECIMAL(14, 2), allowNull: false, defaultValue: 0 },
      submittedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      submittedAt: { type: DataTypes.DATE, allowNull: true },
      reviewedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      reviewedAt: { type: DataTypes.DATE, allowNull: true },
      reviewComment: { type: DataTypes.STRING(1000), allowNull: true },
      lastRemindedAt: { type: DataTypes.DATE, allowNull: true },
      lastRemindedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    {
      tableName: 'simulation_reports',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

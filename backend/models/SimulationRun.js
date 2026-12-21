module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'SimulationRun',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      configVersionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      baseDate: { type: DataTypes.DATEONLY, allowNull: false },
      currentDate: { type: DataTypes.DATEONLY, allowNull: true },
      mode: { type: DataTypes.ENUM('auto', 'manual'), allowNull: false },
      initialMode: { type: DataTypes.ENUM('auto', 'manual'), allowNull: false },
      randomSeed: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      durationDays: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      progressDays: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      status: {
        type: DataTypes.ENUM('running', 'paused', 'completed', 'voided'),
        allowNull: false,
        defaultValue: 'running',
      },
      createdBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      createdPortal: {
        type: DataTypes.ENUM('user', 'admin'),
        allowNull: false,
        defaultValue: 'user',
      },
      climateSnapshot: { type: DataTypes.JSON, allowNull: true },
      algorithmVersion: { type: DataTypes.STRING(20), allowNull: false },
      lastError: { type: DataTypes.STRING(500), allowNull: true },
      startedAt: { type: DataTypes.DATE, allowNull: true },
      finishedAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      tableName: 'simulation_runs',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

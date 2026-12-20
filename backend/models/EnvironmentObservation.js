module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'EnvironmentObservation',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      runId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      regionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      simDate: { type: DataTypes.DATEONLY, allowNull: false },
      metricKey: {
        type: DataTypes.ENUM(
          'temperature',
          'humidity',
          'light',
          'oxygen',
          'co2',
          'pressure',
          'ph',
          'wind_speed',
          'rainfall',
        ),
        allowNull: false,
      },
      value: { type: DataTypes.DECIMAL(14, 2), allowNull: false },
      unit: { type: DataTypes.STRING(20), allowNull: false },
      sourceType: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'simulated' },
      climateLocationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    {
      tableName: 'environment_observations',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

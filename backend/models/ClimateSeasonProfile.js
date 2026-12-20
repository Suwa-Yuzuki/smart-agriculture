module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'ClimateSeasonProfile',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      climateLocationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      season: {
        type: DataTypes.ENUM('spring', 'summer', 'autumn', 'winter'),
        allowNull: false,
      },
      avgTemperature: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
      precipitation: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
      avgWindSpeed: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
      pressureAvg: { type: DataTypes.DECIMAL(6, 2), allowNull: true },
      oxygenPct: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
      co2Ppm: { type: DataTypes.DECIMAL(8, 2), allowNull: true },
      ph: { type: DataTypes.DECIMAL(4, 2), allowNull: true },
      referenceVersion: { type: DataTypes.STRING(20), allowNull: true },
    },
    {
      tableName: 'climate_season_profiles',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

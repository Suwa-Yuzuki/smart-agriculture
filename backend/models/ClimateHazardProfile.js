module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'ClimateHazardProfile',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      climateLocationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      season: {
        type: DataTypes.ENUM('spring', 'summer', 'autumn', 'winter'),
        allowNull: false,
      },
      typhoonPct: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
      droughtPct: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
      heavyRainPct: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
      heavySnowPct: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
      sandstormPct: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
      hazePct: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
      referenceVersion: { type: DataTypes.STRING(20), allowNull: true },
    },
    {
      tableName: 'climate_hazard_profiles',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

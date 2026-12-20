module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmConfigRegion',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      configVersionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      sourceRegionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      cropId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      displayName: { type: DataTypes.STRING(150), allowNull: false },
      varietyLabel: { type: DataTypes.STRING(100), allowNull: true },
      genericWarning: { type: DataTypes.TINYINT(1), allowNull: false, defaultValue: 0 },
      area: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      plantingMethod: {
        type: DataTypes.ENUM(
          'open_field',
          'protected_cultivation',
          'climate_controlled',
          'hydroponics',
          'aeroponics',
          'substrate',
        ),
        allowNull: true,
      },
      carrierFacility: {
        type: DataTypes.ENUM('protected_cultivation', 'climate_controlled'),
        allowNull: true,
      },
      plantingNotes: { type: DataTypes.TEXT, allowNull: true },
      sortNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    },
    {
      tableName: 'farm_config_regions',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmRegion',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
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
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      sortNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    },
    {
      tableName: 'farm_regions',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

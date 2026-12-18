module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Crop',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      categoryId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'category_id',
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      variety: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      growthCycleDays: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: true,
        field: 'growth_cycle_days',
      },
      suitableTempMin: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        field: 'suitable_temp_min',
      },
      suitableTempMax: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        field: 'suitable_temp_max',
      },
      suitableHumidityMin: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        field: 'suitable_humidity_min',
      },
      suitableHumidityMax: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: true,
        field: 'suitable_humidity_max',
      },
      suitableLightMin: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        field: 'suitable_light_min',
      },
      suitableLightMax: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        field: 'suitable_light_max',
      },
      requirements: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
    },
    {
      tableName: 'crops',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

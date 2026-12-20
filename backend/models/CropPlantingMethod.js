module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'CropPlantingMethod',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      cropId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      methodCode: { type: DataTypes.STRING(30), allowNull: false },
      scope: { type: DataTypes.ENUM('general', 'city'), allowNull: false },
      climateLocationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      rank: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      isRecommended: { type: DataTypes.TINYINT(1), allowNull: false, defaultValue: 1 },
    },
    {
      tableName: 'crop_planting_methods',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

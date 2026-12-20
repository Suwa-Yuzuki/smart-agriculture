module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'CropCondition',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      cropId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      conditionKey: { type: DataTypes.STRING(30), allowNull: false },
      label: { type: DataTypes.STRING(30), allowNull: false },
      rawValue: { type: DataTypes.STRING(255), allowNull: true },
      minValue: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      maxValue: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      unit: { type: DataTypes.STRING(20), allowNull: true },
      sortOrder: { type: DataTypes.TINYINT.UNSIGNED, allowNull: false },
    },
    {
      tableName: 'crop_conditions',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

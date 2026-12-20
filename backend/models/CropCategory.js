module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'CropCategory',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      name: { type: DataTypes.STRING(50), allowNull: false },
      description: { type: DataTypes.STRING(255), allowNull: true },
      sortNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      referenceVersion: { type: DataTypes.STRING(20), allowNull: true },
    },
    {
      tableName: 'crop_categories',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Crop',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      categoryId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      variety: { type: DataTypes.STRING(100), allowNull: true },
      growthCycleDays: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      yieldMean: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      yieldMin: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      yieldMax: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      requirements: { type: DataTypes.TEXT, allowNull: true },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      referenceVersion: { type: DataTypes.STRING(20), allowNull: false },
    },
    {
      tableName: 'crops',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

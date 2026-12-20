module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'ClimateLocation',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      name: { type: DataTypes.STRING(100), allowNull: false },
      ownerUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      isBuiltin: { type: DataTypes.TINYINT(1), allowNull: false, defaultValue: 0 },
      source: { type: DataTypes.STRING(50), allowNull: true },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      description: { type: DataTypes.STRING(255), allowNull: true },
    },
    {
      tableName: 'climate_locations',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

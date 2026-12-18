module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmArea',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      farmId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'farm_id',
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      area: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
      },
      location: {
        type: DataTypes.STRING(200),
        allowNull: true,
      },
      description: {
        type: DataTypes.STRING(500),
        allowNull: true,
      },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
    },
    {
      tableName: 'farm_areas',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

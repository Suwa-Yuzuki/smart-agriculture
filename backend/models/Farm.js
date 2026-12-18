module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Farm',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true,
      },
      location: {
        type: DataTypes.STRING(200),
        allowNull: false,
      },
      area: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
      },
      managerName: {
        type: DataTypes.STRING(50),
        allowNull: true,
        field: 'manager_name',
      },
      contact: {
        type: DataTypes.STRING(50),
        allowNull: true,
      },
      description: {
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
      tableName: 'farms',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

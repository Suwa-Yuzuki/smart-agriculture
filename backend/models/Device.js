module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Device',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      deviceNo: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
        field: 'device_no',
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      type: {
        type: DataTypes.ENUM('temperature', 'humidity', 'light'),
        allowNull: false,
      },
      farmId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'farm_id',
      },
      areaId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'area_id',
      },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      remark: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
    },
    {
      tableName: 'devices',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'OperationLog',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      userId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'user_id',
      },
      username: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      module: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      action: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      targetType: {
        type: DataTypes.STRING(50),
        allowNull: true,
        field: 'target_type',
      },
      targetId: {
        type: DataTypes.STRING(64),
        allowNull: true,
        field: 'target_id',
      },
      detail: {
        type: DataTypes.STRING(1000),
        allowNull: true,
      },
      result: {
        type: DataTypes.ENUM('success', 'failure'),
        allowNull: false,
        defaultValue: 'success',
      },
      ip: {
        type: DataTypes.STRING(45),
        allowNull: true,
      },
    },
    {
      tableName: 'operation_logs',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

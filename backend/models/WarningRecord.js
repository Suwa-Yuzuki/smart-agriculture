module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'WarningRecord',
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
      areaId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'area_id',
      },
      deviceId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'device_id',
      },
      envDataId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'env_data_id',
      },
      thresholdId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'threshold_id',
      },
      metric: {
        type: DataTypes.ENUM('temperature', 'humidity', 'light'),
        allowNull: false,
      },
      direction: {
        type: DataTypes.ENUM('high', 'low'),
        allowNull: false,
      },
      triggerValue: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        field: 'trigger_value',
      },
      latestValue: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        field: 'latest_value',
      },
      lowerLimitSnapshot: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        field: 'lower_limit_snapshot',
      },
      upperLimitSnapshot: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        field: 'upper_limit_snapshot',
      },
      triggeredAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'triggered_at',
      },
      latestTriggeredAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'latest_triggered_at',
      },
      triggerCount: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 1,
        field: 'trigger_count',
      },
      status: {
        type: DataTypes.ENUM('pending', 'handled'),
        allowNull: false,
        defaultValue: 'pending',
      },
      handledBy: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'handled_by',
      },
      handledAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'handled_at',
      },
      handleNote: {
        type: DataTypes.STRING(500),
        allowNull: true,
        field: 'handle_note',
      },
    },
    {
      tableName: 'warning_records',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

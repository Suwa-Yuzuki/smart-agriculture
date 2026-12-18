module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmingRecord',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      batchId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'batch_id',
      },
      type: {
        type: DataTypes.ENUM('sowing', 'fertilizing', 'irrigation', 'weeding', 'other'),
        allowNull: false,
      },
      operationTime: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'operation_time',
      },
      operatorName: {
        type: DataTypes.STRING(50),
        allowNull: false,
        field: 'operator_name',
      },
      content: {
        type: DataTypes.STRING(500),
        allowNull: false,
      },
      material: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      dosage: {
        type: DataTypes.STRING(100),
        allowNull: true,
      },
      remark: {
        type: DataTypes.STRING(500),
        allowNull: true,
      },
      createdBy: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: true,
        field: 'created_by',
      },
    },
    {
      tableName: 'farming_records',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

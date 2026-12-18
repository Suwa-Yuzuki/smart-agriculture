module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'HarvestRecord',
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
      harvestDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'harvest_date',
      },
      harvestArea: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
        field: 'harvest_area',
      },
      yield: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
      operatorName: {
        type: DataTypes.STRING(50),
        allowNull: false,
        field: 'operator_name',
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
      tableName: 'harvest_records',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

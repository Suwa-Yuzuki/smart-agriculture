module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'PlantingBatch',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
      },
      batchNo: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
        field: 'batch_no',
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      cropId: {
        type: DataTypes.BIGINT.UNSIGNED,
        allowNull: false,
        field: 'crop_id',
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
      plantingDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'planting_date',
      },
      area: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
      },
      expectedHarvestDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'expected_harvest_date',
      },
      status: {
        type: DataTypes.ENUM('planned', 'growing', 'harvested', 'closed'),
        allowNull: false,
        defaultValue: 'planned',
      },
      managerName: {
        type: DataTypes.STRING(50),
        allowNull: true,
        field: 'manager_name',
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
      tableName: 'planting_batches',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

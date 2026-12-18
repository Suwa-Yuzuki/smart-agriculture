module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'PlantingPlan',
    {
      id: {
        type: DataTypes.BIGINT.UNSIGNED,
        primaryKey: true,
        autoIncrement: true,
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
      plannedArea: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        field: 'planned_area',
      },
      startDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'start_date',
      },
      endDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'end_date',
      },
      managerName: {
        type: DataTypes.STRING(50),
        allowNull: true,
        field: 'manager_name',
      },
      status: {
        type: DataTypes.ENUM('planned', 'in_progress', 'completed', 'cancelled'),
        allowNull: false,
        defaultValue: 'planned',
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
      tableName: 'planting_plans',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

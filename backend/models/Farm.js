module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Farm',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      ownerUserId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      climateLocationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      totalArea: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      contact: { type: DataTypes.STRING(50), allowNull: true },
      description: { type: DataTypes.TEXT, allowNull: true },
      status: {
        type: DataTypes.ENUM('active', 'disabled'),
        allowNull: false,
        defaultValue: 'active',
      },
      approvalStatus: {
        type: DataTypes.ENUM('draft', 'pending', 'approved', 'rejected'),
        allowNull: false,
        defaultValue: 'draft',
      },
      activeConfigVersionId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      simulationCurrentDate: { type: DataTypes.DATEONLY, allowNull: true },
      createdBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
    },
    {
      tableName: 'farms',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

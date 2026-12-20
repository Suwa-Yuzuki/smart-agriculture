module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmConfigVersion',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      versionNo: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      climateLocationId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      status: {
        type: DataTypes.ENUM('draft', 'pending', 'approved', 'rejected'),
        allowNull: false,
        defaultValue: 'draft',
      },
      referenceVersion: { type: DataTypes.STRING(100), allowNull: true },
      createdBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      submittedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      submittedAt: { type: DataTypes.DATE, allowNull: true },
      reviewedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      reviewedAt: { type: DataTypes.DATE, allowNull: true },
      reviewComment: { type: DataTypes.STRING(500), allowNull: true },
    },
    {
      tableName: 'farm_config_versions',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

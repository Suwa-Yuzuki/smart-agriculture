module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'ApprovalRequest',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      requestType: {
        type: DataTypes.ENUM(
          'farm_application',
          'farm_config',
          'simulation_approval',
          'report_review',
        ),
        allowNull: false,
      },
      targetType: {
        type: DataTypes.ENUM('farm', 'farm_config_version', 'simulation_report'),
        allowNull: false,
      },
      targetId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      farmId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      submittedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      submittedAt: { type: DataTypes.DATE, allowNull: false },
      status: {
        type: DataTypes.ENUM('pending', 'approved', 'rejected', 'voided'),
        allowNull: false,
        defaultValue: 'pending',
      },
      reviewedBy: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      reviewedAt: { type: DataTypes.DATE, allowNull: true },
      comment: { type: DataTypes.STRING(1000), allowNull: true },
      fingerprint: { type: DataTypes.STRING(64), allowNull: true },
    },
    {
      tableName: 'approval_requests',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

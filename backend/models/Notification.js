module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'Notification',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      userId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      type: { type: DataTypes.STRING(50), allowNull: false },
      title: { type: DataTypes.STRING(200), allowNull: false },
      content: { type: DataTypes.STRING(1000), allowNull: true },
      targetType: { type: DataTypes.STRING(50), allowNull: true },
      targetId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
      readAt: { type: DataTypes.DATE, allowNull: true },
    },
    {
      tableName: 'notifications',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

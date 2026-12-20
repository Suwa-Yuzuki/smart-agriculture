module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'FarmingRecordOperator',
    {
      farmingRecordId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
      userId: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
    },
    {
      tableName: 'farming_record_operators',
      timestamps: true,
      updatedAt: false,
      underscored: true,
      freezeTableName: true,
    },
  )

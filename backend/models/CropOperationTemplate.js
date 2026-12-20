module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    'CropOperationTemplate',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
      cropId: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
      operationType: {
        type: DataTypes.ENUM('sowing', 'fertilizing', 'irrigation', 'weeding'),
        allowNull: false,
      },
      dayOffset: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      sequenceNo: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false },
      content: { type: DataTypes.STRING(500), allowNull: true },
      material: { type: DataTypes.STRING(100), allowNull: true },
      amountPerMu: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
      amountUnit: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'kg/亩' },
      referenceVersion: { type: DataTypes.STRING(20), allowNull: false },
    },
    {
      tableName: 'crop_operation_templates',
      timestamps: true,
      underscored: true,
      freezeTableName: true,
    },
  )

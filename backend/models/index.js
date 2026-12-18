const { DataTypes } = require('sequelize')
const sequelize = require('../config/database')

const User = require('./User')(sequelize, DataTypes)
const Role = require('./Role')(sequelize, DataTypes)
const Permission = require('./Permission')(sequelize, DataTypes)
const UserRole = require('./UserRole')(sequelize, DataTypes)
const RolePermission = require('./RolePermission')(sequelize, DataTypes)
const SystemConfig = require('./SystemConfig')(sequelize, DataTypes)
const OperationLog = require('./OperationLog')(sequelize, DataTypes)
const Farm = require('./Farm')(sequelize, DataTypes)
const FarmArea = require('./FarmArea')(sequelize, DataTypes)
const CropCategory = require('./CropCategory')(sequelize, DataTypes)
const Crop = require('./Crop')(sequelize, DataTypes)
const PlantingPlan = require('./PlantingPlan')(sequelize, DataTypes)
const PlantingBatch = require('./PlantingBatch')(sequelize, DataTypes)
const FarmingRecord = require('./FarmingRecord')(sequelize, DataTypes)
const HarvestRecord = require('./HarvestRecord')(sequelize, DataTypes)
const Device = require('./Device')(sequelize, DataTypes)
const EnvironmentThreshold = require('./EnvironmentThreshold')(sequelize, DataTypes)
const EnvironmentData = require('./EnvironmentData')(sequelize, DataTypes)
const WarningRecord = require('./WarningRecord')(sequelize, DataTypes)

User.belongsToMany(Role, {
  through: UserRole,
  as: 'roles',
  foreignKey: 'userId',
  otherKey: 'roleId',
})
Role.belongsToMany(User, {
  through: UserRole,
  as: 'users',
  foreignKey: 'roleId',
  otherKey: 'userId',
})
Role.belongsToMany(Permission, {
  through: RolePermission,
  as: 'permissions',
  foreignKey: 'roleId',
  otherKey: 'permissionId',
})
Permission.belongsToMany(Role, {
  through: RolePermission,
  as: 'roles',
  foreignKey: 'permissionId',
  otherKey: 'roleId',
})

OperationLog.belongsTo(User, { foreignKey: 'userId', as: 'operator' })
User.hasMany(OperationLog, { foreignKey: 'userId', as: 'operationLogs' })

SystemConfig.belongsTo(User, { foreignKey: 'updatedBy', as: 'updater' })
User.hasMany(SystemConfig, { foreignKey: 'updatedBy', as: 'updatedConfigs' })

Farm.hasMany(FarmArea, { foreignKey: 'farmId', as: 'areas' })
FarmArea.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })

CropCategory.hasMany(Crop, { foreignKey: 'categoryId', as: 'crops' })
Crop.belongsTo(CropCategory, { foreignKey: 'categoryId', as: 'category' })

PlantingPlan.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })
PlantingPlan.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
PlantingPlan.belongsTo(FarmArea, { foreignKey: 'areaId', as: 'farmArea' })

PlantingBatch.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })
PlantingBatch.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
PlantingBatch.belongsTo(FarmArea, { foreignKey: 'areaId', as: 'farmArea' })
PlantingBatch.hasMany(FarmingRecord, { foreignKey: 'batchId', as: 'farmingRecords' })
PlantingBatch.hasMany(HarvestRecord, { foreignKey: 'batchId', as: 'harvestRecords' })

FarmingRecord.belongsTo(PlantingBatch, { foreignKey: 'batchId', as: 'batch' })
HarvestRecord.belongsTo(PlantingBatch, { foreignKey: 'batchId', as: 'batch' })

Device.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
Device.belongsTo(FarmArea, { foreignKey: 'areaId', as: 'farmArea' })
Device.hasMany(EnvironmentData, { foreignKey: 'deviceId', as: 'samples' })
Device.hasMany(WarningRecord, { foreignKey: 'deviceId', as: 'warnings' })

EnvironmentThreshold.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
EnvironmentThreshold.belongsTo(FarmArea, { foreignKey: 'areaId', as: 'farmArea' })
EnvironmentThreshold.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })

EnvironmentData.belongsTo(Device, { foreignKey: 'deviceId', as: 'device' })
EnvironmentData.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
EnvironmentData.belongsTo(FarmArea, { foreignKey: 'areaId', as: 'farmArea' })
EnvironmentData.hasMany(WarningRecord, { foreignKey: 'envDataId', as: 'warnings' })

WarningRecord.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
WarningRecord.belongsTo(FarmArea, { foreignKey: 'areaId', as: 'farmArea' })
WarningRecord.belongsTo(Device, { foreignKey: 'deviceId', as: 'device' })
WarningRecord.belongsTo(EnvironmentData, {
  foreignKey: 'envDataId',
  as: 'sourceData',
})
WarningRecord.belongsTo(EnvironmentThreshold, {
  foreignKey: 'thresholdId',
  as: 'threshold',
})
WarningRecord.belongsTo(User, { foreignKey: 'handledBy', as: 'handler' })

module.exports = {
  sequelize,
  User,
  Role,
  Permission,
  UserRole,
  RolePermission,
  SystemConfig,
  OperationLog,
  Farm,
  FarmArea,
  CropCategory,
  Crop,
  PlantingPlan,
  PlantingBatch,
  FarmingRecord,
  HarvestRecord,
  Device,
  EnvironmentThreshold,
  EnvironmentData,
  WarningRecord,
}

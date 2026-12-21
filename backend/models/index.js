const { DataTypes } = require('sequelize')
const sequelize = require('../config/database')

// 32 张 2.0 业务表模型（导出名固定为 camelCase 单数模型名）
const User = require('./User')(sequelize, DataTypes)
const Role = require('./Role')(sequelize, DataTypes)
const Permission = require('./Permission')(sequelize, DataTypes)
const UserRole = require('./UserRole')(sequelize, DataTypes)
const RolePermission = require('./RolePermission')(sequelize, DataTypes)
const SystemConfig = require('./SystemConfig')(sequelize, DataTypes)
const OperationLog = require('./OperationLog')(sequelize, DataTypes)
const CropCategory = require('./CropCategory')(sequelize, DataTypes)
const Crop = require('./Crop')(sequelize, DataTypes)
const CropCondition = require('./CropCondition')(sequelize, DataTypes)
const CropPlantingMethod = require('./CropPlantingMethod')(sequelize, DataTypes)
const CropOperationTemplate = require('./CropOperationTemplate')(sequelize, DataTypes)
const ClimateLocation = require('./ClimateLocation')(sequelize, DataTypes)
const ClimateSeasonProfile = require('./ClimateSeasonProfile')(sequelize, DataTypes)
const ClimateHazardProfile = require('./ClimateHazardProfile')(sequelize, DataTypes)
const Farm = require('./Farm')(sequelize, DataTypes)
const FarmRegion = require('./FarmRegion')(sequelize, DataTypes)
const FarmConfigVersion = require('./FarmConfigVersion')(sequelize, DataTypes)
const FarmConfigRegion = require('./FarmConfigRegion')(sequelize, DataTypes)
const SimulationConfigMetric = require('./SimulationConfigMetric')(sequelize, DataTypes)
const SimulationDetector = require('./SimulationDetector')(sequelize, DataTypes)
const PlantingBatch = require('./PlantingBatch')(sequelize, DataTypes)
const FarmingRecord = require('./FarmingRecord')(sequelize, DataTypes)
const FarmingRecordOperator = require('./FarmingRecordOperator')(sequelize, DataTypes)
const HarvestRecord = require('./HarvestRecord')(sequelize, DataTypes)
const SimulationRun = require('./SimulationRun')(sequelize, DataTypes)
const SimulationRunBatch = require('./SimulationRunBatch')(sequelize, DataTypes)
const SimulationWarning = require('./SimulationWarning')(sequelize, DataTypes)
const SimulationReport = require('./SimulationReport')(sequelize, DataTypes)
const EnvironmentObservation = require('./EnvironmentObservation')(sequelize, DataTypes)
const ApprovalRequest = require('./ApprovalRequest')(sequelize, DataTypes)
const Notification = require('./Notification')(sequelize, DataTypes)

// ---------------------------------------------------------------------
// RBAC 与支撑表（保持 v1 accessService / authService 兼容）
// ---------------------------------------------------------------------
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
UserRole.belongsTo(User, { foreignKey: 'userId', as: 'user' })
UserRole.belongsTo(Role, { foreignKey: 'roleId', as: 'role' })
RolePermission.belongsTo(Role, { foreignKey: 'roleId', as: 'role' })
RolePermission.belongsTo(Permission, { foreignKey: 'permissionId', as: 'permission' })

Permission.belongsTo(Permission, { foreignKey: 'parentId', as: 'parent' })
Permission.hasMany(Permission, { foreignKey: 'parentId', as: 'children' })

OperationLog.belongsTo(User, { foreignKey: 'userId', as: 'operator' })
User.hasMany(OperationLog, { foreignKey: 'userId', as: 'operationLogs' })

SystemConfig.belongsTo(User, { foreignKey: 'updatedBy', as: 'updater' })
User.hasMany(SystemConfig, { foreignKey: 'updatedBy', as: 'updatedConfigs' })

// ---------------------------------------------------------------------
// 作物与气候参考表
// ---------------------------------------------------------------------
CropCategory.hasMany(Crop, { foreignKey: 'categoryId', as: 'crops' })
Crop.belongsTo(CropCategory, { foreignKey: 'categoryId', as: 'category' })

Crop.hasMany(CropCondition, { foreignKey: 'cropId', as: 'conditions' })
CropCondition.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })

Crop.hasMany(CropPlantingMethod, { foreignKey: 'cropId', as: 'methods' })
CropPlantingMethod.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })
ClimateLocation.hasMany(CropPlantingMethod, {
  foreignKey: 'climateLocationId',
  as: 'cropPlantingMethods',
})
CropPlantingMethod.belongsTo(ClimateLocation, {
  foreignKey: 'climateLocationId',
  as: 'climateLocation',
})

Crop.hasMany(CropOperationTemplate, {
  foreignKey: 'cropId',
  as: 'operationTemplates',
})
CropOperationTemplate.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })

User.hasMany(ClimateLocation, { foreignKey: 'ownerUserId', as: 'climateLocations' })
ClimateLocation.belongsTo(User, { foreignKey: 'ownerUserId', as: 'owner' })

ClimateLocation.hasMany(ClimateSeasonProfile, {
  foreignKey: 'climateLocationId',
  as: 'seasonProfiles',
})
ClimateSeasonProfile.belongsTo(ClimateLocation, {
  foreignKey: 'climateLocationId',
  as: 'climateLocation',
})
ClimateLocation.hasMany(ClimateHazardProfile, {
  foreignKey: 'climateLocationId',
  as: 'hazardProfiles',
})
ClimateHazardProfile.belongsTo(ClimateLocation, {
  foreignKey: 'climateLocationId',
  as: 'climateLocation',
})

// ---------------------------------------------------------------------
// 农场、配置版本与生产记录
// ---------------------------------------------------------------------
User.hasMany(Farm, { foreignKey: 'ownerUserId', as: 'farms' })
Farm.belongsTo(User, { foreignKey: 'ownerUserId', as: 'owner' })
User.hasMany(Farm, { foreignKey: 'createdBy', as: 'createdFarms' })
Farm.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })

ClimateLocation.hasMany(Farm, { foreignKey: 'climateLocationId', as: 'farms' })
Farm.belongsTo(ClimateLocation, { foreignKey: 'climateLocationId', as: 'climateLocation' })

Farm.hasMany(FarmRegion, { foreignKey: 'farmId', as: 'regions' })
FarmRegion.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
FarmRegion.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })
Crop.hasMany(FarmRegion, { foreignKey: 'cropId', as: 'regions' })

Farm.hasMany(FarmConfigVersion, { foreignKey: 'farmId', as: 'configVersions' })
FarmConfigVersion.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
ClimateLocation.hasMany(FarmConfigVersion, {
  foreignKey: 'climateLocationId',
  as: 'configVersions',
})
FarmConfigVersion.belongsTo(ClimateLocation, {
  foreignKey: 'climateLocationId',
  as: 'climateLocation',
})
User.hasMany(FarmConfigVersion, { foreignKey: 'createdBy', as: 'createdConfigVersions' })
FarmConfigVersion.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })
User.hasMany(FarmConfigVersion, { foreignKey: 'submittedBy', as: 'submittedConfigVersions' })
FarmConfigVersion.belongsTo(User, { foreignKey: 'submittedBy', as: 'submitter' })
User.hasMany(FarmConfigVersion, { foreignKey: 'reviewedBy', as: 'reviewedConfigVersions' })
FarmConfigVersion.belongsTo(User, { foreignKey: 'reviewedBy', as: 'reviewer' })

Farm.belongsTo(FarmConfigVersion, {
  foreignKey: 'activeConfigVersionId',
  as: 'activeConfigVersion',
})
FarmConfigVersion.hasMany(Farm, {
  foreignKey: 'activeConfigVersionId',
  as: 'activeForFarms',
})

FarmConfigVersion.hasMany(FarmConfigRegion, {
  foreignKey: 'configVersionId',
  as: 'regions',
})
FarmConfigRegion.belongsTo(FarmConfigVersion, {
  foreignKey: 'configVersionId',
  as: 'configVersion',
})
FarmConfigRegion.belongsTo(FarmRegion, { foreignKey: 'sourceRegionId', as: 'sourceRegion' })
FarmRegion.hasMany(FarmConfigRegion, {
  foreignKey: 'sourceRegionId',
  as: 'configSnapshots',
})
FarmConfigRegion.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })
Crop.hasMany(FarmConfigRegion, { foreignKey: 'cropId', as: 'configRegions' })

FarmConfigRegion.hasMany(SimulationConfigMetric, {
  foreignKey: 'configRegionId',
  as: 'metrics',
})
SimulationConfigMetric.belongsTo(FarmConfigRegion, {
  foreignKey: 'configRegionId',
  as: 'configRegion',
})
FarmConfigRegion.hasMany(SimulationDetector, {
  foreignKey: 'configRegionId',
  as: 'detectors',
})
SimulationDetector.belongsTo(FarmConfigRegion, {
  foreignKey: 'configRegionId',
  as: 'configRegion',
})
FarmConfigVersion.hasMany(SimulationDetector, {
  foreignKey: 'configVersionId',
  as: 'simulationDetectors',
})
SimulationDetector.belongsTo(FarmConfigVersion, {
  foreignKey: 'configVersionId',
  as: 'configVersion',
})

FarmRegion.hasMany(PlantingBatch, { foreignKey: 'regionId', as: 'batches' })
PlantingBatch.belongsTo(FarmRegion, { foreignKey: 'regionId', as: 'region' })
Farm.hasMany(PlantingBatch, { foreignKey: 'farmId', as: 'batches' })
PlantingBatch.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
PlantingBatch.belongsTo(Crop, { foreignKey: 'cropId', as: 'crop' })
Crop.hasMany(PlantingBatch, { foreignKey: 'cropId', as: 'batches' })
User.hasMany(PlantingBatch, { foreignKey: 'ownerUserId', as: 'ownedBatches' })
PlantingBatch.belongsTo(User, { foreignKey: 'ownerUserId', as: 'owner' })
User.hasMany(PlantingBatch, { foreignKey: 'createdBy', as: 'createdBatches' })
PlantingBatch.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })

PlantingBatch.hasMany(FarmingRecord, { foreignKey: 'batchId', as: 'farmingRecords' })
FarmingRecord.belongsTo(PlantingBatch, { foreignKey: 'batchId', as: 'batch' })
FarmingRecord.belongsTo(CropOperationTemplate, {
  foreignKey: 'sourceTemplateId',
  as: 'sourceTemplate',
})
CropOperationTemplate.hasMany(FarmingRecord, {
  foreignKey: 'sourceTemplateId',
  as: 'farmingRecords',
})
User.hasMany(FarmingRecord, { foreignKey: 'createdBy', as: 'createdFarmingRecords' })
FarmingRecord.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })

FarmingRecord.belongsToMany(User, {
  through: FarmingRecordOperator,
  as: 'operators',
  foreignKey: 'farmingRecordId',
  otherKey: 'userId',
})
User.belongsToMany(FarmingRecord, {
  through: FarmingRecordOperator,
  as: 'farmingRecords',
  foreignKey: 'userId',
  otherKey: 'farmingRecordId',
})
FarmingRecord.hasMany(FarmingRecordOperator, {
  foreignKey: 'farmingRecordId',
  as: 'operatorLinks',
})
FarmingRecordOperator.belongsTo(FarmingRecord, {
  foreignKey: 'farmingRecordId',
  as: 'farmingRecord',
})
FarmingRecordOperator.belongsTo(User, { foreignKey: 'userId', as: 'user' })

PlantingBatch.hasMany(HarvestRecord, { foreignKey: 'batchId', as: 'harvestRecords' })
HarvestRecord.belongsTo(PlantingBatch, { foreignKey: 'batchId', as: 'batch' })
User.hasMany(HarvestRecord, { foreignKey: 'harvesterId', as: 'harvestedRecords' })
HarvestRecord.belongsTo(User, { foreignKey: 'harvesterId', as: 'harvester' })
User.hasMany(HarvestRecord, { foreignKey: 'createdBy', as: 'createdHarvestRecords' })
HarvestRecord.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })

// ---------------------------------------------------------------------
// 模拟运行、结果、环境观测、审批与通知
// ---------------------------------------------------------------------
Farm.hasMany(SimulationRun, { foreignKey: 'farmId', as: 'simulationRuns' })
Farm.hasMany(SimulationRun, { foreignKey: 'farmId', as: 'runs' })
SimulationRun.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
SimulationRun.belongsTo(FarmConfigVersion, {
  foreignKey: 'configVersionId',
  as: 'configVersion',
})
FarmConfigVersion.hasMany(SimulationRun, {
  foreignKey: 'configVersionId',
  as: 'simulationRuns',
})
User.hasMany(SimulationRun, { foreignKey: 'createdBy', as: 'createdSimulationRuns' })
SimulationRun.belongsTo(User, { foreignKey: 'createdBy', as: 'creator' })

SimulationRun.hasMany(SimulationRunBatch, { foreignKey: 'runId', as: 'runBatches' })
SimulationRun.hasMany(SimulationRunBatch, { foreignKey: 'runId', as: 'batches' })
SimulationRunBatch.belongsTo(SimulationRun, { foreignKey: 'runId', as: 'run' })
SimulationRunBatch.belongsTo(PlantingBatch, { foreignKey: 'batchId', as: 'batch' })
PlantingBatch.hasMany(SimulationRunBatch, { foreignKey: 'batchId', as: 'runBatches' })

SimulationRun.hasMany(SimulationWarning, { foreignKey: 'runId', as: 'warnings' })
SimulationWarning.belongsTo(SimulationRun, { foreignKey: 'runId', as: 'run' })
SimulationWarning.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
Farm.hasMany(SimulationWarning, { foreignKey: 'farmId', as: 'warnings' })
SimulationWarning.belongsTo(FarmRegion, { foreignKey: 'regionId', as: 'region' })
SimulationWarning.belongsTo(PlantingBatch, { foreignKey: 'batchId', as: 'batch' })
SimulationWarning.belongsTo(User, { foreignKey: 'handledBy', as: 'handler' })
User.hasMany(SimulationWarning, { foreignKey: 'handledBy', as: 'handledWarnings' })
SimulationWarning.belongsTo(User, { foreignKey: 'lastRemindedBy', as: 'lastReminder' })
User.hasMany(SimulationWarning, { foreignKey: 'lastRemindedBy', as: 'remindedWarnings' })

SimulationRun.hasOne(SimulationReport, { foreignKey: 'runId', as: 'report' })
SimulationReport.belongsTo(SimulationRun, { foreignKey: 'runId', as: 'run' })
SimulationReport.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
Farm.hasMany(SimulationReport, { foreignKey: 'farmId', as: 'simulationReports' })
User.hasMany(SimulationReport, { foreignKey: 'submittedBy', as: 'submittedReports' })
SimulationReport.belongsTo(User, { foreignKey: 'submittedBy', as: 'submitter' })
User.hasMany(SimulationReport, { foreignKey: 'reviewedBy', as: 'reviewedReports' })
SimulationReport.belongsTo(User, { foreignKey: 'reviewedBy', as: 'reviewer' })
User.hasMany(SimulationReport, { foreignKey: 'lastRemindedBy', as: 'remindedReports' })
SimulationReport.belongsTo(User, { foreignKey: 'lastRemindedBy', as: 'lastReminder' })

SimulationRun.hasMany(EnvironmentObservation, {
  foreignKey: 'runId',
  as: 'observations',
})
SimulationRun.hasMany(EnvironmentObservation, {
  foreignKey: 'runId',
  as: 'environmentObservations',
})
EnvironmentObservation.belongsTo(SimulationRun, { foreignKey: 'runId', as: 'run' })
EnvironmentObservation.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
EnvironmentObservation.belongsTo(FarmRegion, { foreignKey: 'regionId', as: 'region' })
EnvironmentObservation.belongsTo(ClimateLocation, {
  foreignKey: 'climateLocationId',
  as: 'climateLocation',
})
FarmRegion.hasMany(EnvironmentObservation, { foreignKey: 'regionId', as: 'observations' })

SimulationRun.hasMany(HarvestRecord, { foreignKey: 'simulationRunId', as: 'harvestRecords' })
HarvestRecord.belongsTo(SimulationRun, { foreignKey: 'simulationRunId', as: 'simulationRun' })

SimulationRun.hasMany(FarmingRecord, {
  foreignKey: 'simulationRunId',
  as: 'autoFarmingRecords',
})
FarmingRecord.belongsTo(SimulationRun, {
  foreignKey: 'simulationRunId',
  as: 'simulationRun',
})

ApprovalRequest.belongsTo(Farm, { foreignKey: 'farmId', as: 'farm' })
Farm.hasMany(ApprovalRequest, { foreignKey: 'farmId', as: 'approvalRequests' })
User.hasMany(ApprovalRequest, { foreignKey: 'submittedBy', as: 'submittedApprovals' })
ApprovalRequest.belongsTo(User, { foreignKey: 'submittedBy', as: 'submitter' })
User.hasMany(ApprovalRequest, { foreignKey: 'reviewedBy', as: 'reviewedApprovals' })
ApprovalRequest.belongsTo(User, { foreignKey: 'reviewedBy', as: 'reviewer' })

Notification.belongsTo(User, { foreignKey: 'userId', as: 'user' })
User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' })

module.exports = {
  sequelize,
  User,
  Role,
  Permission,
  UserRole,
  RolePermission,
  SystemConfig,
  OperationLog,
  CropCategory,
  Crop,
  CropCondition,
  CropPlantingMethod,
  CropOperationTemplate,
  ClimateLocation,
  ClimateSeasonProfile,
  ClimateHazardProfile,
  Farm,
  FarmRegion,
  FarmConfigVersion,
  FarmConfigRegion,
  SimulationConfigMetric,
  SimulationDetector,
  PlantingBatch,
  FarmingRecord,
  FarmingRecordOperator,
  HarvestRecord,
  SimulationRun,
  SimulationRunBatch,
  SimulationWarning,
  SimulationReport,
  EnvironmentObservation,
  ApprovalRequest,
  Notification,
}

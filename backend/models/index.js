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
}

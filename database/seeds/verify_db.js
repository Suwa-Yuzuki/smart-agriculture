/* eslint-disable no-console */
/**
 * 校验 smart_agriculture_v2 实际库与 Sequelize 模型。
 * 用法（任意目录）：node database/seeds/verify_db.js
 * 结果写入：database/seeds/verification_result.json
 */
const fs = require('fs')
const path = require('path')

const backendDir = path.resolve(__dirname, '..', '..', 'backend')
process.chdir(backendDir)

const bcrypt = require(path.join(backendDir, 'node_modules', 'bcryptjs'))
const models = require(path.join(backendDir, 'models'))
const accessService = require(path.join(backendDir, 'services', 'accessService'))
const { sequelize } = models

const MODEL_NAMES = [
  'User', 'Role', 'Permission', 'UserRole', 'RolePermission', 'SystemConfig',
  'OperationLog', 'CropCategory', 'Crop', 'CropCondition', 'CropPlantingMethod',
  'CropOperationTemplate', 'ClimateLocation', 'ClimateSeasonProfile',
  'ClimateHazardProfile', 'Farm', 'FarmRegion', 'FarmConfigVersion',
  'FarmConfigRegion', 'SimulationConfigMetric', 'SimulationDetector',
  'PlantingBatch', 'FarmingRecord', 'FarmingRecordOperator', 'HarvestRecord',
  'SimulationRun', 'SimulationRunBatch', 'SimulationWarning', 'SimulationReport',
  'EnvironmentObservation', 'ApprovalRequest', 'Notification',
]

const REQUIRED_ASSOCIATIONS = {
  User: ['roles', 'farms', 'notifications', 'operationLogs'],
  Role: ['users', 'permissions'],
  Permission: ['roles', 'parent', 'children'],
  Farm: ['owner', 'regions', 'batches', 'configVersions', 'activeConfigVersion'],
  FarmRegion: ['farm', 'crop', 'batches'],
  FarmConfigVersion: ['farm', 'regions'],
  FarmConfigRegion: ['configVersion', 'metrics', 'detectors', 'crop'],
  SimulationRun: ['farm', 'configVersion', 'batches', 'warnings', 'report', 'observations'],
  SimulationRunBatch: ['run', 'batch'],
  SimulationReport: ['run', 'farm'],
  PlantingBatch: ['crop', 'region', 'farm', 'owner'],
  Crop: ['category', 'conditions', 'methods', 'operationTemplates'],
  Notification: ['user'],
}

async function scalar(sql, replacements) {
  const [rows] = await sequelize.query(sql, { replacements })
  const row = rows[0]
  return Number(row ? Object.values(row)[0] : 0)
}

async function main() {
  const assertions = []
  const check = (name, actual, expected) => {
    const ok = String(actual) === String(expected)
    assertions.push({ name, actual, expected, ok })
    if (!ok) console.error('FAIL', name, actual, '!=', expected)
  }

  const tableRows = await sequelize.query(
    "SELECT table_name AS tableName FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name",
    { type: sequelize.QueryTypes.SELECT },
  )
  const tableCount = tableRows.length
  check('information_schema 表数量', tableCount, 32)
  check('模型数量', MODEL_NAMES.length, 32)
  const exportedModelNames = Object.keys(models).filter((key) => key !== 'sequelize')
  check('models/index.js 导出模型数', exportedModelNames.length, 32)
  check(
    'models/index.js 导出名与要求一致',
    MODEL_NAMES.every((name) => Boolean(models[name])),
    true,
  )

  const counts = {}
  for (const name of MODEL_NAMES) {
    counts[models[name].tableName] = await models[name].count()
  }

  const columnRows = await sequelize.query(
    "SELECT table_name AS tableName, column_name AS columnName FROM information_schema.columns WHERE table_schema = DATABASE()",
    { type: sequelize.QueryTypes.SELECT },
  )
  const columnsByTable = new Map()
  for (const row of columnRows) {
    if (!columnsByTable.has(row.tableName)) columnsByTable.set(row.tableName, new Set())
    columnsByTable.get(row.tableName).add(row.columnName)
  }
  const columnMismatches = []
  for (const name of MODEL_NAMES) {
    const model = models[name]
    const expectedColumns = new Set(
      Object.values(model.rawAttributes).map((attribute) => attribute.field || attribute.fieldName),
    )
    const actualColumns = columnsByTable.get(model.tableName) || new Set()
    const missingInDb = [...expectedColumns].filter((column) => !actualColumns.has(column))
    const missingInModel = [...actualColumns].filter((column) => !expectedColumns.has(column))
    if (missingInDb.length || missingInModel.length) {
      columnMismatches.push({ model: name, table: model.tableName, missingInDb, missingInModel })
    }
  }
  check('模型属性与数据库列一一对应', columnMismatches.length === 0 ? true : JSON.stringify(columnMismatches), true)

  check('作物分类', counts.crop_categories, 100)
  check('作物', counts.crops, 1000)
  check('适种条件', counts.crop_conditions, 12000)
  check('种植方式推荐', counts.crop_planting_methods, 27042)
  check('农事模板', counts.crop_operation_templates, 8039)
  check('气候场景', counts.climate_locations, 29)
  check('四季气候', counts.climate_season_profiles, 116)
  check('灾害概率', counts.climate_hazard_profiles, 116)
  check('权限', counts.permissions, 85)
  check('角色', counts.roles, 2)
  check('用户', counts.users, 2)
  check('系统配置', counts.system_configs, 9)

  check('每作物12条件', await scalar(
    'SELECT COUNT(*) FROM (SELECT crop_id FROM crop_conditions GROUP BY crop_id HAVING COUNT(*) = 12) t',
  ), 1000)
  check('数值条件缺上下限数量', await scalar(
    "SELECT COUNT(*) FROM crop_conditions WHERE condition_key IN ('temperature','humidity','light','oxygen','co2','pressure','ph','wind_speed','rainfall') AND min_value IS NULL AND max_value IS NULL",
  ), 0)
  check('文字条件数量', await scalar(
    "SELECT COUNT(*) FROM crop_conditions WHERE condition_key IN ('water','soil','nutrient')",
  ), 3000)
  check('通用种植方式', await scalar(
    "SELECT COUNT(*) FROM crop_planting_methods WHERE scope = 'general'",
  ), 1910)
  check('城市种植方式', await scalar(
    "SELECT COUNT(*) FROM crop_planting_methods WHERE scope = 'city'",
  ), 25132)
  check('城市推荐缺气候场景', await scalar(
    "SELECT COUNT(*) FROM crop_planting_methods WHERE scope = 'city' AND climate_location_id IS NULL",
  ), 0)
  check('通用种植方式关联了城市', await scalar(
    "SELECT COUNT(*) FROM crop_planting_methods WHERE scope = 'general' AND climate_location_id IS NOT NULL",
  ), 0)
  check('播种模板量非空', await scalar(
    "SELECT COUNT(*) FROM crop_operation_templates WHERE operation_type = 'sowing' AND amount_per_mu IS NOT NULL",
  ), 0)
  check('除草模板量非0', await scalar(
    "SELECT COUNT(*) FROM crop_operation_templates WHERE operation_type = 'weeding' AND amount_per_mu <> 0",
  ), 0)
  check('除草物料为人工/机械除草', await scalar(
    "SELECT COUNT(*) FROM crop_operation_templates WHERE operation_type = 'weeding' AND material = '人工/机械除草'",
  ), 1904)
  check('内置城市每个4季气候', await scalar(
    'SELECT COUNT(*) FROM (SELECT climate_location_id FROM climate_season_profiles GROUP BY climate_location_id HAVING COUNT(*) = 4) t',
  ), 29)
  check('内置城市每个4季灾害', await scalar(
    'SELECT COUNT(*) FROM (SELECT climate_location_id FROM climate_hazard_profiles GROUP BY climate_location_id HAVING COUNT(*) = 4) t',
  ), 29)
  check('每行6类灾害概率非空', await scalar(
    'SELECT COUNT(*) FROM climate_hazard_profiles WHERE typhoon_pct IS NULL OR drought_pct IS NULL OR heavy_rain_pct IS NULL OR heavy_snow_pct IS NULL OR sandstorm_pct IS NULL OR haze_pct IS NULL',
  ), 0)
  check('权限菜单数', await scalar("SELECT COUNT(*) FROM permissions WHERE type = 'menu'"), 30)
  check('权限API数', await scalar("SELECT COUNT(*) FROM permissions WHERE type = 'api'"), 55)
  check('用户端菜单数', await scalar("SELECT COUNT(*) FROM permissions WHERE type = 'menu' AND portal = 'user' AND route_path IS NOT NULL"), 13)
  check('管理端菜单数', await scalar("SELECT COUNT(*) FROM permissions WHERE type = 'menu' AND portal = 'admin' AND route_path IS NOT NULL"), 17)
  check('菜单缺 route_path', await scalar("SELECT COUNT(*) FROM permissions WHERE type = 'menu' AND (route_path IS NULL OR route_path = '')"), 0)

  const permissionRows = await sequelize.query(
    'SELECT code, type, portal FROM permissions',
    { type: sequelize.QueryTypes.SELECT },
  )
  const requiredCodes = [
    'notification:view', 'dashboard:view', 'user:dashboard', 'admin:dashboard',
    'user:simulation', 'user:farms', 'user:sim-config', 'admin:sim-config',
    'farm:view', 'simulation:replay', 'approval:review', 'permission:view',
    'profile:update', 'log:view', 'data:view-all', 'notification:manage',
  ]
  check('必需权限码齐全', requiredCodes.every((code) => permissionRows.some((row) => row.code === code)), true)

  const roleCounts = await sequelize.query(
    "SELECT r.code, COUNT(rp.permission_id) AS total FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id GROUP BY r.code ORDER BY r.code",
    { type: sequelize.QueryTypes.SELECT },
  )
  check('admin 角色权限数', roleCounts.find((row) => row.code === 'admin')?.total, 85)
  check('user 角色权限数', roleCounts.find((row) => row.code === 'user')?.total, 43)
  check('user 角色无管理端权限', await scalar(
    "SELECT COUNT(*) FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE r.code = 'user' AND p.portal = 'admin'",
  ), 0)
  check('user 角色不含管理/审批/配置等受限API', await scalar(
    "SELECT COUNT(*) FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE r.code = 'user' AND p.code IN ('approval:view','approval:review','report:review','report:destroy','report:remind','warning:remind','config:view','config:update','crop:manage','climate:manage','data:view-all','log:view','notification:manage')",
  ), 0)
  check('user 角色含 notification:view', await scalar(
    "SELECT COUNT(*) FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE r.code = 'user' AND p.code = 'notification:view'",
  ), 1)
  check('user 角色含 simulation:replay', await scalar(
    "SELECT COUNT(*) FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE r.code = 'user' AND p.code = 'simulation:replay'",
  ), 1)

  const users = await models.User.findAll({ order: [['id', 'ASC']] })
  const admin = users.find((row) => row.username === 'admin')
  const user1 = users.find((row) => row.username === 'user1')
  check('admin 存在', Boolean(admin), true)
  check('user1 存在', Boolean(user1), true)
  check('admin 强制改密', admin?.mustChangePassword, 1)
  check('user1 不强制改密', user1?.mustChangePassword, 0)
  check('admin bcrypt 校验', bcrypt.compareSync('Admin@123456', admin?.passwordHash || ''), true)
  check('user1 bcrypt 校验', bcrypt.compareSync('User@123456', user1?.passwordHash || ''), true)
  check('owner 角色关联', await scalar(
    "SELECT COUNT(*) FROM user_roles ur JOIN users u ON u.id = ur.user_id JOIN roles r ON r.id = ur.role_id WHERE u.username = 'admin' AND r.code = 'admin'",
  ), 1)

  const configKeys = await models.SystemConfig.findAll({ attributes: ['configKey'] })
  const keySet = new Set(configKeys.map((row) => row.configKey))
  const expectedKeys = [
    'platform_name', 'warning_reminder_hours', 'env_warning_consecutive_days',
    'yield_fluctuation_pct', 'unhandled_loss_min_pct', 'unhandled_loss_max_pct',
    'auto_handling_probability_pct', 'single_active_batch_enforced',
    'generic_variety_terms',
  ]
  check('2.0系统配置键齐全', expectedKeys.every((key) => keySet.has(key)), true)
  check('旧采样/模拟开关配置键已移除', !keySet.has('simulation_enabled') && !keySet.has('sampling_interval_seconds'), true)

  // 关联查询与认证权限服务
  const crop = await models.Crop.findOne({
    where: { name: '水稻' },
    include: [
      { model: models.CropCategory, as: 'category' },
      { model: models.CropCondition, as: 'conditions' },
      { model: models.CropPlantingMethod, as: 'methods' },
      { model: models.CropOperationTemplate, as: 'operationTemplates' },
    ],
  })
  check('作物关联查询成功', Boolean(crop && crop.category && crop.conditions.length === 12 && crop.methods.length > 0 && crop.operationTemplates.length > 0), true)
  check('水稻通用方式数', crop?.methods.filter((row) => row.scope === 'general').length, 1)
  check('水稻城市推荐数', crop?.methods.filter((row) => row.scope === 'city').length, 20)

  const adminAccess = await accessService.getUserAccess(admin.id)
  const userAccess = await accessService.getUserAccess(user1.id)
  check('admin 权限数（accessService）', adminAccess.permissions.length, 85)
  check('admin 有管理端菜单', adminAccess.hasAdminPortal, true)
  check('admin 菜单数（仅menu）', adminAccess.menus.length, 30)
  check('user1 权限数（accessService）', userAccess.permissions.length, 43)
  check('user1 无管理端菜单', userAccess.hasUserPortal && !userAccess.hasAdminPortal, true)
  check('user1 菜单数（仅用户端menu）', userAccess.menus.length, 13)
  check('admin 角色在 accessService 中可见', adminAccess.user.roles.some((role) => role.code === 'admin'), true)

  const associationFailures = []
  for (const [modelName, aliases] of Object.entries(REQUIRED_ASSOCIATIONS)) {
    for (const alias of aliases) {
      if (!models[modelName]?.associations?.[alias]) associationFailures.push(`${modelName}.${alias}`)
    }
  }
  check('必需关联别名齐全', associationFailures.length === 0 ? true : associationFailures.join(','), true)

  // 外键数量概览
  const fkCount = await scalar(
    "SELECT COUNT(*) FROM information_schema.table_constraints WHERE constraint_schema = DATABASE() AND constraint_type = 'FOREIGN KEY'",
  )

  const failed = assertions.filter((item) => !item.ok)
  const result = {
    checkedAt: new Date().toISOString(),
    database: sequelize.config.database,
    tableCount,
    fkCount,
    modelCount: MODEL_NAMES.length,
    counts,
    columnMismatches,
    roles: roleCounts,
    access: {
      admin: { permissions: adminAccess.permissions.length, menus: adminAccess.menus.length, hasAdminPortal: adminAccess.hasAdminPortal },
      user1: { permissions: userAccess.permissions.length, menus: userAccess.menus.length, hasAdminPortal: userAccess.hasAdminPortal },
    },
    associations: {
      modelNames: MODEL_NAMES,
      failures: associationFailures,
    },
    assertions,
    failedCount: failed.length,
  }
  const outputPath = path.join(__dirname, 'verification_result.json')
  fs.writeFileSync(outputPath, JSON.stringify(result, null, 2), 'utf8')
  console.log(JSON.stringify({
    database: result.database,
    tableCount,
    fkCount,
    counts,
    roles: roleCounts,
    access: result.access,
    failedCount: failed.length,
    failed,
    outputPath,
  }, null, 2))
  await sequelize.close()
  process.exit(failed.length ? 1 : 0)
}

main().catch(async (error) => {
  console.error(error)
  try { await sequelize.close() } catch (e) { /* ignore */ }
  process.exit(2)
})

-- =====================================================================
-- 智慧农业信息管理平台 2.1 数据库结构（32 张业务表）
-- 依据：《智慧农业信息管理平台-概要设计说明书-v2.0》第 4 章
-- 目标：MySQL 8.0+ / InnoDB / utf8mb4 / utf8mb4_0900_ai_ci
-- 说明：
--   1. 本文件只创建结构，不写入种子数据；种子见 seed_rbac.sql 与 seed_reference.sql。
--   2. 表名、字段名严格按概要设计 4.4 数据字典；BIGINT UNSIGNED 自增主键。
--   3. 可重复执行：使用 CREATE TABLE IF NOT EXISTS。
--   4. 外键删除策略：业务主数据默认 RESTRICT；快照/从属子表 CASCADE；
--      用户审计字段 SET NULL；user_roles/role_permissions CASCADE。
--   5. farms.active_config_version_id 与 farm_config_versions 互相引用，
--      该外键在表创建后通过 ALTER TABLE 补充。
-- =====================================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

CREATE DATABASE IF NOT EXISTS `smart_agriculture_v2`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE `smart_agriculture_v2`;

-- ---------------------------------------------------------------------
-- 1. 系统、RBAC 与支撑表（7 张）
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户ID',
  `username` VARCHAR(50) NOT NULL COMMENT '登录用户名，不可修改',
  `password_hash` VARCHAR(255) NOT NULL COMMENT '密码散列（bcrypt cost=10）',
  `real_name` VARCHAR(50) NOT NULL COMMENT '真实姓名或昵称',
  `phone` VARCHAR(20) NULL COMMENT '手机号',
  `email` VARCHAR(100) NULL COMMENT '邮箱',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '账号状态',
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否强制改密',
  `token_version` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '令牌版本，改密/停用时递增',
  `last_login_at` DATETIME NULL COMMENT '最近登录时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_username` (`username`),
  KEY `idx_users_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户';

CREATE TABLE IF NOT EXISTS `roles` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '角色ID',
  `name` VARCHAR(50) NOT NULL COMMENT '角色名称',
  `code` VARCHAR(50) NOT NULL COMMENT '角色编码',
  `description` VARCHAR(255) NULL COMMENT '角色说明',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '角色状态',
  `is_system` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内置角色',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_roles_name` (`name`),
  UNIQUE KEY `uk_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色';

CREATE TABLE IF NOT EXISTS `permissions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '权限ID',
  `parent_id` BIGINT UNSIGNED NULL COMMENT '父权限ID',
  `name` VARCHAR(100) NOT NULL COMMENT '权限名称',
  `code` VARCHAR(100) NOT NULL COMMENT '权限码（资源:动作）',
  `type` ENUM('menu','button','api') NOT NULL DEFAULT 'api' COMMENT '权限类型',
  `portal` ENUM('user','admin','common') NOT NULL DEFAULT 'common' COMMENT '所属入口',
  `route_path` VARCHAR(200) NULL COMMENT '前端路由',
  `component` VARCHAR(200) NULL COMMENT '前端组件',
  `icon` VARCHAR(50) NULL COMMENT '菜单图标',
  `sort` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '排序',
  `description` VARCHAR(255) NULL COMMENT '说明',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_permissions_code` (`code`),
  KEY `idx_permissions_parent_id` (`parent_id`),
  KEY `idx_permissions_type_portal` (`type`,`portal`),
  CONSTRAINT `fk_permissions_parent` FOREIGN KEY (`parent_id`) REFERENCES `permissions` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='权限（菜单/按钮/接口）';

CREATE TABLE IF NOT EXISTS `user_roles` (
  `user_id` BIGINT UNSIGNED NOT NULL COMMENT '用户ID',
  `role_id` BIGINT UNSIGNED NOT NULL COMMENT '角色ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`,`role_id`),
  KEY `idx_user_roles_role_id` (`role_id`),
  CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_user_roles_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户-角色关联';

CREATE TABLE IF NOT EXISTS `role_permissions` (
  `role_id` BIGINT UNSIGNED NOT NULL COMMENT '角色ID',
  `permission_id` BIGINT UNSIGNED NOT NULL COMMENT '权限ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`role_id`,`permission_id`),
  KEY `idx_role_permissions_permission_id` (`permission_id`),
  CONSTRAINT `fk_role_permissions_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_role_permissions_permission` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色-权限关联';

CREATE TABLE IF NOT EXISTS `system_configs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '配置ID',
  `config_key` VARCHAR(100) NOT NULL COMMENT '配置键',
  `config_value` VARCHAR(1000) NOT NULL COMMENT '配置值（字符串，服务层解析）',
  `description` VARCHAR(255) NULL COMMENT '配置说明',
  `updated_by` BIGINT UNSIGNED NULL COMMENT '最近修改人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_system_configs_config_key` (`config_key`),
  KEY `idx_system_configs_updated_by` (`updated_by`),
  CONSTRAINT `fk_system_configs_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='系统配置';

CREATE TABLE IF NOT EXISTS `operation_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '日志ID',
  `user_id` BIGINT UNSIGNED NULL COMMENT '操作人ID（用户删除后置空）',
  `username` VARCHAR(50) NOT NULL COMMENT '操作人用户名快照',
  `module` VARCHAR(50) NOT NULL COMMENT '模块',
  `action` VARCHAR(50) NOT NULL COMMENT '动作',
  `target_type` VARCHAR(50) NULL COMMENT '对象类型',
  `target_id` VARCHAR(64) NULL COMMENT '对象ID',
  `detail` VARCHAR(1000) NULL COMMENT '详情摘要',
  `result` ENUM('success','failure') NOT NULL DEFAULT 'success' COMMENT '结果',
  `ip` VARCHAR(45) NULL COMMENT '来源IP',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_operation_logs_user_created` (`user_id`,`created_at`),
  KEY `idx_operation_logs_module_created` (`module`,`created_at`),
  KEY `idx_operation_logs_action_created` (`action`,`created_at`),
  CONSTRAINT `fk_operation_logs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='操作日志（只增）';

-- ---------------------------------------------------------------------
-- 2. 作物与气候参考表（8 张）
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `crop_categories` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '分类ID',
  `name` VARCHAR(50) NOT NULL COMMENT '分类名称',
  `description` VARCHAR(255) NULL COMMENT '分类说明',
  `sort_no` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '排序号',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态',
  `reference_version` VARCHAR(20) NULL COMMENT '文档A版本',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_crop_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物分类';

CREATE TABLE IF NOT EXISTS `crops` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '作物ID',
  `category_id` BIGINT UNSIGNED NOT NULL COMMENT '所属分类ID',
  `name` VARCHAR(100) NOT NULL COMMENT '作物名称',
  `variety` VARCHAR(100) NULL COMMENT '品种/类型示例',
  `growth_cycle_days` INT UNSIGNED NOT NULL COMMENT '生长周期（天）',
  `yield_mean` DECIMAL(12,2) NOT NULL COMMENT '预计亩产均值（kg/亩）',
  `yield_min` DECIMAL(12,2) NULL COMMENT '预计亩产最低值（kg/亩）',
  `yield_max` DECIMAL(12,2) NULL COMMENT '预计亩产最高值（kg/亩）',
  `requirements` TEXT NULL COMMENT '种植要求',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态',
  `reference_version` VARCHAR(20) NOT NULL COMMENT '文档A版本',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_crops_category_status` (`category_id`,`status`),
  KEY `idx_crops_name` (`name`),
  CONSTRAINT `fk_crops_category` FOREIGN KEY (`category_id`) REFERENCES `crop_categories` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物档案';

CREATE TABLE IF NOT EXISTS `crop_conditions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '条件ID',
  `crop_id` BIGINT UNSIGNED NOT NULL COMMENT '作物ID',
  `condition_key` VARCHAR(30) NOT NULL COMMENT '条件键',
  `label` VARCHAR(30) NOT NULL COMMENT '条件名称',
  `raw_value` VARCHAR(255) NULL COMMENT '原始值',
  `min_value` DECIMAL(12,2) NULL COMMENT '数值下限',
  `max_value` DECIMAL(12,2) NULL COMMENT '数值上限',
  `unit` VARCHAR(20) NULL COMMENT '单位',
  `sort_order` TINYINT UNSIGNED NOT NULL COMMENT '排序（1-12）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_crop_conditions_crop_key` (`crop_id`,`condition_key`),
  CONSTRAINT `fk_crop_conditions_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物适种条件（每作物12项）';

CREATE TABLE IF NOT EXISTS `climate_locations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '气候场景ID',
  `name` VARCHAR(100) NOT NULL COMMENT '场景/城市名称',
  `owner_user_id` BIGINT UNSIGNED NULL COMMENT '自定义场景创建者（内置为空）',
  `is_builtin` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内置城市',
  `source` VARCHAR(50) NULL COMMENT '数据来源',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态',
  `description` VARCHAR(255) NULL COMMENT '说明',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_climate_locations_owner_builtin_status` (`owner_user_id`,`is_builtin`,`status`),
  KEY `idx_climate_locations_name` (`name`),
  CONSTRAINT `fk_climate_locations_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='气候场景';

CREATE TABLE IF NOT EXISTS `crop_planting_methods` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '推荐ID',
  `crop_id` BIGINT UNSIGNED NOT NULL COMMENT '作物ID',
  `method_code` VARCHAR(30) NOT NULL COMMENT '种植方式编码',
  `scope` ENUM('general','city') NOT NULL COMMENT '通用/城市',
  `climate_location_id` BIGINT UNSIGNED NULL COMMENT '城市气候场景ID（通用为空）',
  `rank` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '排序',
  `is_recommended` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否推荐',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_crop_planting_methods_natural` (`crop_id`,`scope`,`method_code`,`climate_location_id`),
  KEY `idx_crop_planting_methods_crop_scope` (`crop_id`,`scope`),
  KEY `idx_crop_planting_methods_location` (`climate_location_id`),
  CONSTRAINT `fk_crop_planting_methods_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_crop_planting_methods_location` FOREIGN KEY (`climate_location_id`) REFERENCES `climate_locations` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物种植方式通用/城市推荐（只保存实际推荐关系）';

CREATE TABLE IF NOT EXISTS `crop_operation_templates` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '模板ID',
  `crop_id` BIGINT UNSIGNED NOT NULL COMMENT '作物ID',
  `operation_type` ENUM('sowing','fertilizing','irrigation','weeding') NOT NULL COMMENT '农事类型',
  `day_offset` INT UNSIGNED NOT NULL COMMENT '相对种植日天数',
  `sequence_no` SMALLINT UNSIGNED NOT NULL COMMENT '顺序号',
  `content` VARCHAR(500) NULL COMMENT '作业内容',
  `material` VARCHAR(100) NULL COMMENT '物料',
  `amount_per_mu` DECIMAL(12,2) NULL COMMENT '亩用量（kg/亩）',
  `amount_unit` VARCHAR(20) NOT NULL DEFAULT 'kg/亩' COMMENT '用量单位',
  `reference_version` VARCHAR(20) NOT NULL COMMENT '文档B版本',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_crop_operation_templates_natural` (`crop_id`,`operation_type`,`day_offset`,`sequence_no`),
  KEY `idx_crop_operation_templates_crop_type_day` (`crop_id`,`operation_type`,`day_offset`),
  CONSTRAINT `fk_crop_operation_templates_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物农事模板（文档B）';

CREATE TABLE IF NOT EXISTS `climate_season_profiles` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '四季气候ID',
  `climate_location_id` BIGINT UNSIGNED NOT NULL COMMENT '气候场景ID',
  `season` ENUM('spring','summer','autumn','winter') NOT NULL COMMENT '季节',
  `avg_temperature` DECIMAL(6,2) NULL COMMENT '季节平均气温（℃）',
  `precipitation` DECIMAL(10,2) NULL COMMENT '季节累计降水（mm）',
  `avg_wind_speed` DECIMAL(6,2) NULL COMMENT '平均风速（m/s）',
  `pressure_avg` DECIMAL(6,2) NULL COMMENT '地面气压（kPa）',
  `oxygen_pct` DECIMAL(5,2) NULL COMMENT '氧气（%）',
  `co2_ppm` DECIMAL(8,2) NULL COMMENT '二氧化碳（ppm）',
  `ph` DECIMAL(4,2) NULL COMMENT '降水pH',
  `reference_version` VARCHAR(20) NULL COMMENT '文档A版本',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_climate_season_profiles_location_season` (`climate_location_id`,`season`),
  CONSTRAINT `fk_climate_season_profiles_location` FOREIGN KEY (`climate_location_id`) REFERENCES `climate_locations` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='四季气候（每地4行）';

CREATE TABLE IF NOT EXISTS `climate_hazard_profiles` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '灾害概率ID',
  `climate_location_id` BIGINT UNSIGNED NOT NULL COMMENT '气候场景ID',
  `season` ENUM('spring','summer','autumn','winter') NOT NULL COMMENT '季节',
  `typhoon_pct` DECIMAL(5,2) NOT NULL COMMENT '台风概率（%）',
  `drought_pct` DECIMAL(5,2) NOT NULL COMMENT '干旱概率（%）',
  `heavy_rain_pct` DECIMAL(5,2) NOT NULL COMMENT '强降雨概率（%）',
  `heavy_snow_pct` DECIMAL(5,2) NOT NULL COMMENT '强降雪概率（%）',
  `sandstorm_pct` DECIMAL(5,2) NOT NULL COMMENT '沙尘暴概率（%）',
  `haze_pct` DECIMAL(5,2) NOT NULL COMMENT '雾霾概率（%）',
  `reference_version` VARCHAR(20) NULL COMMENT '文档A版本',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_climate_hazard_profiles_location_season` (`climate_location_id`,`season`),
  CONSTRAINT `fk_climate_hazard_profiles_location` FOREIGN KEY (`climate_location_id`) REFERENCES `climate_locations` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='六类自然灾害季节概率（每地4行）';

-- ---------------------------------------------------------------------
-- 3. 农场、配置与生产记录（10 张，含后文模拟运行）
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `farms` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '农场ID',
  `owner_user_id` BIGINT UNSIGNED NOT NULL COMMENT '负责人（用户）ID',
  `name` VARCHAR(100) NOT NULL COMMENT '农场名称',
  `climate_location_id` BIGINT UNSIGNED NULL COMMENT '地理气候环境（气候场景）',
  `total_area` DECIMAL(12,2) NOT NULL COMMENT '总面积（亩）',
  `contact` VARCHAR(50) NULL COMMENT '联系方式',
  `description` TEXT NULL COMMENT '农场简介',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态',
  `approval_status` ENUM('draft','pending','approved','rejected') NOT NULL DEFAULT 'draft' COMMENT '审批状态',
  `active_config_version_id` BIGINT UNSIGNED NULL COMMENT '当前生效配置版本',
  `simulation_current_date` DATE NULL COMMENT '当前模拟日期',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_farms_owner_name` (`owner_user_id`,`name`),
  KEY `idx_farms_owner_approval_status` (`owner_user_id`,`approval_status`,`status`),
  KEY `idx_farms_climate_location` (`climate_location_id`),
  KEY `idx_farms_active_config_version` (`active_config_version_id`),
  KEY `idx_farms_created_by` (`created_by`),
  CONSTRAINT `chk_farms_total_area` CHECK (`total_area` > 0),
  CONSTRAINT `fk_farms_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farms_climate_location` FOREIGN KEY (`climate_location_id`) REFERENCES `climate_locations` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farms_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农场';

CREATE TABLE IF NOT EXISTS `farm_regions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '区域ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `crop_id` BIGINT UNSIGNED NULL COMMENT '作物ID（迁移历史行可为空）',
  `display_name` VARCHAR(150) NOT NULL COMMENT '显示名称',
  `variety_label` VARCHAR(100) NULL COMMENT '品种标签原文',
  `generic_warning` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否品种泛化警告',
  `area` DECIMAL(12,2) NOT NULL COMMENT '面积（亩）',
  `planting_method` ENUM('open_field','protected_cultivation','climate_controlled','hydroponics','aeroponics','substrate') NULL COMMENT '种植方式',
  `carrier_facility` ENUM('protected_cultivation','climate_controlled') NULL COMMENT '无土栽培承载设施',
  `planting_notes` TEXT NULL COMMENT '种植注意事项',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态',
  `sort_no` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '排序',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_farm_regions_farm_name` (`farm_id`,`display_name`),
  KEY `idx_farm_regions_farm_status` (`farm_id`,`status`),
  KEY `idx_farm_regions_crop` (`crop_id`),
  CONSTRAINT `chk_farm_regions_area` CHECK (`area` > 0),
  CONSTRAINT `fk_farm_regions_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_regions_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农场区域';

CREATE TABLE IF NOT EXISTS `farm_config_versions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '配置版本ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `version_no` INT UNSIGNED NOT NULL COMMENT '版本号（农场内递增）',
  `climate_location_id` BIGINT UNSIGNED NULL COMMENT '气候场景ID',
  `status` ENUM('draft','pending','approved','rejected') NOT NULL DEFAULT 'draft' COMMENT '状态',
  `reference_version` VARCHAR(100) NULL COMMENT 'A/B参考版本',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人',
  `submitted_by` BIGINT UNSIGNED NULL COMMENT '提交人',
  `submitted_at` DATETIME NULL COMMENT '提交时间',
  `reviewed_by` BIGINT UNSIGNED NULL COMMENT '审核人',
  `reviewed_at` DATETIME NULL COMMENT '审核时间',
  `review_comment` VARCHAR(500) NULL COMMENT '审核意见',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_farm_config_versions_farm_version` (`farm_id`,`version_no`),
  KEY `idx_farm_config_versions_farm_status_version` (`farm_id`,`status`,`version_no`),
  KEY `idx_farm_config_versions_climate_location` (`climate_location_id`),
  KEY `idx_farm_config_versions_created_by` (`created_by`),
  KEY `idx_farm_config_versions_submitted_by` (`submitted_by`),
  KEY `idx_farm_config_versions_reviewed_by` (`reviewed_by`),
  CONSTRAINT `fk_farm_config_versions_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_config_versions_climate_location` FOREIGN KEY (`climate_location_id`) REFERENCES `climate_locations` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_config_versions_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_config_versions_submitted_by` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_config_versions_reviewed_by` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农场配置版本';

-- 该外键与 farm_config_versions 形成互相引用，使用条件 DDL 保证脚本可重复执行
SET @fk_farms_active_config_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'farms'
    AND CONSTRAINT_NAME = 'fk_farms_active_config_version'
    AND CONSTRAINT_TYPE = 'FOREIGN KEY'
);
SET @fk_farms_active_config_sql := IF(
  @fk_farms_active_config_exists = 0,
  'ALTER TABLE `farms` ADD CONSTRAINT `fk_farms_active_config_version` FOREIGN KEY (`active_config_version_id`) REFERENCES `farm_config_versions` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT',
  'DO 0'
);
PREPARE fk_farms_active_config_stmt FROM @fk_farms_active_config_sql;
EXECUTE fk_farms_active_config_stmt;
DEALLOCATE PREPARE fk_farms_active_config_stmt;

CREATE TABLE IF NOT EXISTS `farm_config_regions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '配置区域快照ID',
  `config_version_id` BIGINT UNSIGNED NOT NULL COMMENT '配置版本ID',
  `source_region_id` BIGINT UNSIGNED NULL COMMENT '来源区域ID',
  `crop_id` BIGINT UNSIGNED NULL COMMENT '作物ID（历史可空）',
  `display_name` VARCHAR(150) NOT NULL COMMENT '显示名称',
  `variety_label` VARCHAR(100) NULL COMMENT '品种标签原文',
  `generic_warning` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '品种泛化警告',
  `area` DECIMAL(12,2) NOT NULL COMMENT '面积（亩）',
  `planting_method` ENUM('open_field','protected_cultivation','climate_controlled','hydroponics','aeroponics','substrate') NULL COMMENT '种植方式',
  `carrier_facility` ENUM('protected_cultivation','climate_controlled') NULL COMMENT '承载设施',
  `planting_notes` TEXT NULL COMMENT '种植注意事项',
  `sort_no` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '排序',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_farm_config_regions_version_name` (`config_version_id`,`display_name`),
  KEY `idx_farm_config_regions_source_region` (`source_region_id`),
  KEY `idx_farm_config_regions_crop` (`crop_id`),
  CONSTRAINT `fk_farm_config_regions_version` FOREIGN KEY (`config_version_id`) REFERENCES `farm_config_versions` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_config_regions_source_region` FOREIGN KEY (`source_region_id`) REFERENCES `farm_regions` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_farm_config_regions_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='配置版本内区域快照';

CREATE TABLE IF NOT EXISTS `simulation_config_metrics` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '阈值ID',
  `config_region_id` BIGINT UNSIGNED NOT NULL COMMENT '配置区域快照ID',
  `condition_key` VARCHAR(30) NOT NULL COMMENT '条件键',
  `lower_value` DECIMAL(12,2) NULL COMMENT '下限',
  `upper_value` DECIMAL(12,2) NULL COMMENT '上限',
  `unit` VARCHAR(20) NULL COMMENT '单位',
  `raw_value` VARCHAR(255) NULL COMMENT '原始说明值',
  `source` VARCHAR(20) NOT NULL COMMENT '来源（crop/manual）',
  `alert_enabled` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否启用预警',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_simulation_config_metrics_region_key` (`config_region_id`,`condition_key`),
  CONSTRAINT `fk_simulation_config_metrics_region` FOREIGN KEY (`config_region_id`) REFERENCES `farm_config_regions` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='逐区域阈值（每区域12行）';

CREATE TABLE IF NOT EXISTS `simulation_detectors` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '侦测器ID',
  `config_version_id` BIGINT UNSIGNED NOT NULL COMMENT '配置版本ID',
  `config_region_id` BIGINT UNSIGNED NULL COMMENT '配置区域快照ID（外部气候侦测器为空）',
  `detector_scope` ENUM('region','external') NOT NULL DEFAULT 'region' COMMENT '侦测范围（区域/外部气候）',
  `detector_code` VARCHAR(50) NOT NULL COMMENT '侦测器编码',
  `name` VARCHAR(100) NOT NULL COMMENT '侦测器名称',
  `metric_key` VARCHAR(30) NULL COMMENT '探测指标（2.1起为空表示全部指标）',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态',
  `remark` VARCHAR(255) NULL COMMENT '备注',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_simulation_detectors_region_code` (`config_region_id`,`detector_code`),
  UNIQUE KEY `uk_simulation_detectors_region` (`config_region_id`),
  KEY `idx_simulation_detectors_version_scope` (`config_version_id`,`detector_scope`),
  KEY `idx_simulation_detectors_metric` (`metric_key`),
  CONSTRAINT `fk_simulation_detectors_version` FOREIGN KEY (`config_version_id`) REFERENCES `farm_config_versions` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_detectors_region` FOREIGN KEY (`config_region_id`) REFERENCES `farm_config_regions` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模拟侦测器（逻辑对象，不代表硬件）';

CREATE TABLE IF NOT EXISTS `planting_batches` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '批次ID',
  `region_id` BIGINT UNSIGNED NOT NULL COMMENT '区域ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `crop_id` BIGINT UNSIGNED NOT NULL COMMENT '作物ID',
  `batch_no` VARCHAR(64) NOT NULL COMMENT '批次编号',
  `batch_name` VARCHAR(150) NOT NULL COMMENT '批次名称',
  `planting_date` DATE NOT NULL COMMENT '种植日期',
  `expected_harvest_date` DATE NOT NULL COMMENT '预计采收日期',
  `area` DECIMAL(12,2) NOT NULL COMMENT '面积（亩）',
  `growth_status` ENUM('planned','growing','harvestable','harvested') NOT NULL DEFAULT 'planned' COMMENT '生长状态',
  `risk_status` ENUM('normal','warning','affected') NOT NULL DEFAULT 'normal' COMMENT '风险状态',
  `owner_user_id` BIGINT UNSIGNED NOT NULL COMMENT '负责人',
  `growth_cycle_days` INT UNSIGNED NOT NULL COMMENT '生长周期快照（天）',
  `expected_yield_per_mu` DECIMAL(12,2) NOT NULL COMMENT '预计亩产快照（kg/亩）',
  `reference_version` VARCHAR(100) NOT NULL COMMENT 'A/B版本快照',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_planting_batches_batch_no` (`batch_no`),
  UNIQUE KEY `uk_planting_batches_batch_name` (`batch_name`),
  KEY `idx_planting_batches_region_growth` (`region_id`,`growth_status`),
  KEY `idx_planting_batches_farm_status` (`farm_id`,`growth_status`,`risk_status`),
  KEY `idx_planting_batches_planting_date` (`planting_date`),
  KEY `idx_planting_batches_crop` (`crop_id`),
  KEY `idx_planting_batches_owner` (`owner_user_id`),
  KEY `idx_planting_batches_created_by` (`created_by`),
  CONSTRAINT `chk_planting_batches_area` CHECK (`area` > 0),
  CONSTRAINT `fk_planting_batches_region` FOREIGN KEY (`region_id`) REFERENCES `farm_regions` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planting_batches_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planting_batches_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planting_batches_owner` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planting_batches_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='种植批次';

CREATE TABLE IF NOT EXISTS `farming_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '农事记录ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `operation_type` ENUM('sowing','fertilizing','irrigation','weeding') NOT NULL COMMENT '农事类型',
  `operation_date` DATE NOT NULL COMMENT '作业日期',
  `content` VARCHAR(500) NULL COMMENT '作业内容',
  `material` VARCHAR(100) NULL COMMENT '物料',
  `amount_per_mu` DECIMAL(12,2) NULL COMMENT '亩用量',
  `amount_unit` VARCHAR(20) NOT NULL DEFAULT 'kg/亩' COMMENT '用量单位',
  `source_template_id` BIGINT UNSIGNED NULL COMMENT '来源模板ID',
  `source_type` ENUM('template','manual','simulation') NOT NULL DEFAULT 'manual' COMMENT '来源类型',
  `simulation_run_id` BIGINT UNSIGNED NULL COMMENT '模拟自动填报来源运行ID',
  `status` ENUM('planned','done') NOT NULL DEFAULT 'done' COMMENT '状态',
  `remark` VARCHAR(500) NULL COMMENT '备注',
  `reference_version` VARCHAR(50) NULL COMMENT 'B版本',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_farming_records_batch_date` (`batch_id`,`operation_date`),
  KEY `idx_farming_records_type_date` (`operation_type`,`operation_date`),
  KEY `idx_farming_records_template` (`source_template_id`),
  KEY `idx_farming_records_created_by` (`created_by`),
  KEY `idx_farming_records_simulation_run` (`simulation_run_id`),
  CONSTRAINT `fk_farming_records_batch` FOREIGN KEY (`batch_id`) REFERENCES `planting_batches` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farming_records_template` FOREIGN KEY (`source_template_id`) REFERENCES `crop_operation_templates` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_farming_records_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农事记录';

CREATE TABLE IF NOT EXISTS `farming_record_operators` (
  `farming_record_id` BIGINT UNSIGNED NOT NULL COMMENT '农事记录ID',
  `user_id` BIGINT UNSIGNED NOT NULL COMMENT '作业人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`farming_record_id`,`user_id`),
  KEY `idx_farming_record_operators_user` (`user_id`),
  CONSTRAINT `fk_farming_record_operators_record` FOREIGN KEY (`farming_record_id`) REFERENCES `farming_records` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_farming_record_operators_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农事作业人关联';

CREATE TABLE IF NOT EXISTS `simulation_runs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '模拟运行ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `config_version_id` BIGINT UNSIGNED NOT NULL COMMENT '配置版本ID',
  `base_date` DATE NOT NULL COMMENT '基准日',
  `current_date` DATE NULL COMMENT '当前模拟日期',
  `mode` ENUM('auto','manual') NOT NULL COMMENT '当前模式',
  `initial_mode` ENUM('auto','manual') NOT NULL COMMENT '初始模式',
  `random_seed` INT UNSIGNED NOT NULL COMMENT '随机种子',
  `duration_days` INT UNSIGNED NULL COMMENT '自动模式目标天数',
  `progress_days` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '已推进天数',
  `status` ENUM('running','paused','completed','voided') NOT NULL DEFAULT 'running' COMMENT '状态',
  `created_by` BIGINT UNSIGNED NOT NULL COMMENT '发起人',
  `created_portal` ENUM('user','admin') NOT NULL DEFAULT 'user' COMMENT '发起入口',
  `climate_snapshot` JSON NULL COMMENT '城市气候快照',
  `algorithm_version` VARCHAR(20) NOT NULL COMMENT '算法版本',
  `last_error` VARCHAR(500) NULL COMMENT '最近错误',
  `started_at` DATETIME NULL COMMENT '开始时间',
  `finished_at` DATETIME NULL COMMENT '结束时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_simulation_runs_farm_status` (`farm_id`,`status`),
  KEY `idx_simulation_runs_status_mode` (`status`,`mode`),
  KEY `idx_simulation_runs_farm_id` (`farm_id`,`id`),
  KEY `idx_simulation_runs_config_version` (`config_version_id`),
  KEY `idx_simulation_runs_created_by` (`created_by`),
  CONSTRAINT `fk_simulation_runs_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_runs_config_version` FOREIGN KEY (`config_version_id`) REFERENCES `farm_config_versions` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_runs_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模拟运行（农场级时间推进）';

CREATE TABLE IF NOT EXISTS `harvest_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '采收记录ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `harvest_date` DATE NOT NULL COMMENT '采收日期',
  `harvest_area` DECIMAL(12,2) NOT NULL COMMENT '采收面积（亩）',
  `yield` DECIMAL(14,2) NOT NULL COMMENT '产量（kg）',
  `harvester_id` BIGINT UNSIGNED NULL COMMENT '采收人',
  `source` ENUM('manual','simulation') NOT NULL DEFAULT 'manual' COMMENT '来源（人工/自动）',
  `simulation_run_id` BIGINT UNSIGNED NULL COMMENT '自动采收对应运行ID',
  `remark` VARCHAR(500) NULL COMMENT '备注',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_harvest_records_batch_run` (`batch_id`,`simulation_run_id`),
  KEY `idx_harvest_records_batch_date` (`batch_id`,`harvest_date`),
  KEY `idx_harvest_records_run` (`simulation_run_id`),
  KEY `idx_harvest_records_harvester` (`harvester_id`),
  KEY `idx_harvest_records_created_by` (`created_by`),
  CONSTRAINT `chk_harvest_records_area` CHECK (`harvest_area` >= 0),
  CONSTRAINT `chk_harvest_records_yield` CHECK (`yield` >= 0),
  CONSTRAINT `fk_harvest_records_batch` FOREIGN KEY (`batch_id`) REFERENCES `planting_batches` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_harvest_records_harvester` FOREIGN KEY (`harvester_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_harvest_records_run` FOREIGN KEY (`simulation_run_id`) REFERENCES `simulation_runs` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_harvest_records_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='采收记录';

-- ---------------------------------------------------------------------
-- 4. 模拟运行结果、环境、审批与消息（后续表）
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `simulation_run_batches` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '运行批次结果ID',
  `run_id` BIGINT UNSIGNED NOT NULL COMMENT '模拟运行ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '批次ID',
  `growth_status` ENUM('planned','growing','harvestable','harvested') NOT NULL COMMENT '生长状态快照',
  `risk_status` ENUM('normal','warning','affected') NOT NULL COMMENT '风险状态快照',
  `expected_harvest_date` DATE NOT NULL COMMENT '预计采收日期快照',
  `area` DECIMAL(12,2) NOT NULL COMMENT '面积快照（亩）',
  `expected_yield` DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT '预计产量（kg）',
  `adjusted_yield` DECIMAL(14,2) NULL COMMENT '调整后产量（kg）',
  `loss_rate` DECIMAL(5,2) NULL COMMENT '减产率（%）',
  `unhandled_warning_count` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '未处理预警数',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_simulation_run_batches_run_batch` (`run_id`,`batch_id`),
  KEY `idx_simulation_run_batches_batch` (`batch_id`),
  CONSTRAINT `fk_simulation_run_batches_run` FOREIGN KEY (`run_id`) REFERENCES `simulation_runs` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_run_batches_batch` FOREIGN KEY (`batch_id`) REFERENCES `planting_batches` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='运行批次结果快照';

CREATE TABLE IF NOT EXISTS `simulation_warnings` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '预警ID',
  `run_id` BIGINT UNSIGNED NULL COMMENT '模拟运行ID（迁移历史可为空）',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `region_id` BIGINT UNSIGNED NULL COMMENT '区域ID（迁移历史可为空）',
  `batch_id` BIGINT UNSIGNED NULL COMMENT '批次ID（迁移历史可为空）',
  `warning_type` ENUM('natural_hazard','environment_threshold') NOT NULL COMMENT '预警类型',
  `hazard_type` ENUM('typhoon','drought','heavy_rain','heavy_snow','sandstorm','haze') NULL COMMENT '灾害类型',
  `metric` ENUM('temperature','humidity','light','oxygen','co2','pressure','ph','wind_speed','rainfall') NULL COMMENT '阈值指标',
  `direction` ENUM('high','low') NULL COMMENT '越限方向',
  `event_date` DATE NOT NULL COMMENT '事件日',
  `warning_date` DATE NOT NULL COMMENT '预警日',
  `lead_days` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '提前天数',
  `probability_pct` DECIMAL(5,2) NULL COMMENT '发生概率（%）',
  `severity` ENUM('low','medium','high') NOT NULL COMMENT '严重度',
  `trigger_value` DECIMAL(12,2) NULL COMMENT '触发值',
  `threshold_snapshot` JSON NULL COMMENT '阈值快照',
  `status` ENUM('pending','handled','unhandled') NOT NULL DEFAULT 'pending' COMMENT '处理状态',
  `handling_mode` ENUM('auto','manual') NULL COMMENT '处理模式',
  `handled_by` BIGINT UNSIGNED NULL COMMENT '处理人',
  `handled_at` DATETIME NULL COMMENT '处理时间',
  `handling_action` VARCHAR(500) NULL COMMENT '处理措施/不处理原因',
  `affects_yield` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否影响产量',
  `reminder_count` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '催办次数',
  `last_reminded_at` DATETIME NULL COMMENT '最近催办时间',
  `last_reminded_by` BIGINT UNSIGNED NULL COMMENT '最近催办人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_simulation_warnings_farm_status_date` (`farm_id`,`status`,`warning_date`),
  KEY `idx_simulation_warnings_run_status` (`run_id`,`status`),
  KEY `idx_simulation_warnings_batch_status` (`batch_id`,`status`),
  KEY `idx_simulation_warnings_run_metric_date` (`run_id`,`metric`,`warning_date`),
  KEY `idx_simulation_warnings_region` (`region_id`),
  KEY `idx_simulation_warnings_handled_by` (`handled_by`),
  KEY `idx_simulation_warnings_reminded_by` (`last_reminded_by`),
  CONSTRAINT `fk_simulation_warnings_run` FOREIGN KEY (`run_id`) REFERENCES `simulation_runs` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_warnings_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_warnings_region` FOREIGN KEY (`region_id`) REFERENCES `farm_regions` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_warnings_batch` FOREIGN KEY (`batch_id`) REFERENCES `planting_batches` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_warnings_handled_by` FOREIGN KEY (`handled_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_warnings_reminded_by` FOREIGN KEY (`last_reminded_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模拟预警（灾害/阈值）';

CREATE TABLE IF NOT EXISTS `simulation_reports` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '模拟报告ID',
  `run_id` BIGINT UNSIGNED NOT NULL COMMENT '模拟运行ID（一运行一报告）',
  `report_no` VARCHAR(64) NOT NULL COMMENT '报告编号',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `status` ENUM('draft','pending_review','approved','rejected','voided') NOT NULL DEFAULT 'draft' COMMENT '报告状态',
  `summary` TEXT NULL COMMENT '报告摘要',
  `total_expected_yield` DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT '预计总产量（kg）',
  `total_adjusted_yield` DECIMAL(14,2) NOT NULL DEFAULT 0 COMMENT '调整总产量（kg）',
  `submitted_by` BIGINT UNSIGNED NULL COMMENT '提交人',
  `submitted_at` DATETIME NULL COMMENT '提交时间',
  `reviewed_by` BIGINT UNSIGNED NULL COMMENT '审核人',
  `reviewed_at` DATETIME NULL COMMENT '审核时间',
  `review_comment` VARCHAR(1000) NULL COMMENT '审核意见',
  `last_reminded_at` DATETIME NULL COMMENT '最近提醒时间',
  `last_reminded_by` BIGINT UNSIGNED NULL COMMENT '最近提醒人',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_simulation_reports_run` (`run_id`),
  UNIQUE KEY `uk_simulation_reports_report_no` (`report_no`),
  KEY `idx_simulation_reports_farm_status_submitted` (`farm_id`,`status`,`submitted_at`),
  KEY `idx_simulation_reports_farm_reviewed` (`farm_id`,`reviewed_at`),
  KEY `idx_simulation_reports_submitted_by` (`submitted_by`),
  KEY `idx_simulation_reports_reviewed_by` (`reviewed_by`),
  KEY `idx_simulation_reports_reminded_by` (`last_reminded_by`),
  CONSTRAINT `fk_simulation_reports_run` FOREIGN KEY (`run_id`) REFERENCES `simulation_runs` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_reports_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_reports_submitted_by` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_reports_reviewed_by` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_simulation_reports_reminded_by` FOREIGN KEY (`last_reminded_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模拟报告';

CREATE TABLE IF NOT EXISTS `environment_observations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '环境观测ID',
  `run_id` BIGINT UNSIGNED NULL COMMENT '模拟运行ID（迁移历史可为空）',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `region_id` BIGINT UNSIGNED NOT NULL COMMENT '区域ID',
  `sim_date` DATE NOT NULL COMMENT '模拟日期',
  `metric_key` ENUM('temperature','humidity','light','oxygen','co2','pressure','ph','wind_speed','rainfall') NOT NULL COMMENT '数值指标',
  `value` DECIMAL(14,2) NOT NULL COMMENT '指标值',
  `unit` VARCHAR(20) NOT NULL COMMENT '单位',
  `source_type` VARCHAR(20) NOT NULL DEFAULT 'simulated' COMMENT '来源类型',
  `climate_location_id` BIGINT UNSIGNED NULL COMMENT '来源气候场景',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_environment_observations_natural` (`run_id`,`region_id`,`sim_date`,`metric_key`),
  KEY `idx_environment_observations_farm_region_date` (`farm_id`,`region_id`,`sim_date`),
  KEY `idx_environment_observations_metric_date` (`metric_key`,`sim_date`),
  KEY `idx_environment_observations_climate` (`climate_location_id`),
  KEY `idx_environment_observations_region` (`region_id`),
  CONSTRAINT `fk_environment_observations_run` FOREIGN KEY (`run_id`) REFERENCES `simulation_runs` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_environment_observations_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_environment_observations_region` FOREIGN KEY (`region_id`) REFERENCES `farm_regions` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_environment_observations_climate` FOREIGN KEY (`climate_location_id`) REFERENCES `climate_locations` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='按日环境观测（只读模拟数据）';

CREATE TABLE IF NOT EXISTS `approval_requests` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '审批请求ID',
  `request_type` ENUM('farm_application','farm_config','simulation_approval','report_review') NOT NULL COMMENT '审批类型',
  `target_type` ENUM('farm','farm_config_version','simulation_report') NOT NULL COMMENT '目标类型（多态，无外键）',
  `target_id` BIGINT UNSIGNED NOT NULL COMMENT '目标ID',
  `farm_id` BIGINT UNSIGNED NULL COMMENT '农场ID',
  `submitted_by` BIGINT UNSIGNED NOT NULL COMMENT '提交人',
  `submitted_at` DATETIME NOT NULL COMMENT '提交时间',
  `status` ENUM('pending','approved','rejected','voided') NOT NULL DEFAULT 'pending' COMMENT '审批状态',
  `reviewed_by` BIGINT UNSIGNED NULL COMMENT '审核人',
  `reviewed_at` DATETIME NULL COMMENT '审核时间',
  `comment` VARCHAR(1000) NULL COMMENT '审核意见/驳回原因',
  `fingerprint` VARCHAR(64) NULL COMMENT '模拟前置审批时的区域种植方案指纹',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_approval_requests_type_status_submitted` (`request_type`,`status`,`submitted_at`),
  KEY `idx_approval_requests_target_status` (`target_type`,`target_id`,`status`),
  KEY `idx_approval_requests_farm` (`farm_id`),
  KEY `idx_approval_requests_submitted_by` (`submitted_by`),
  KEY `idx_approval_requests_reviewed_by` (`reviewed_by`),
  CONSTRAINT `fk_approval_requests_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT `fk_approval_requests_submitted_by` FOREIGN KEY (`submitted_by`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_approval_requests_reviewed_by` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='统一审批请求（农场/配置版本/报告）';

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '通知ID',
  `user_id` BIGINT UNSIGNED NOT NULL COMMENT '接收用户ID',
  `type` VARCHAR(50) NOT NULL COMMENT '通知类型',
  `title` VARCHAR(200) NOT NULL COMMENT '标题',
  `content` VARCHAR(1000) NULL COMMENT '内容',
  `target_type` VARCHAR(50) NULL COMMENT '目标对象类型',
  `target_id` BIGINT UNSIGNED NULL COMMENT '目标对象ID',
  `read_at` DATETIME NULL COMMENT '已读时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notifications_user_read_created` (`user_id`,`read_at`,`created_at`),
  KEY `idx_notifications_type` (`type`),
  CONSTRAINT `fk_notifications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='个人通知';

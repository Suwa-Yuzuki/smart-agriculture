-- =====================================================================
-- 智慧农业信息管理平台 数据库初始化脚本
-- 文档依据：《智慧农业信息管理平台-概要设计说明书 V1.0》第 4 章
-- 目标环境：MySQL 8.0+（InnoDB / utf8mb4）
-- 版本    ：V1.0
-- 说明    ：
--   1. 请在空数据库中执行本脚本；脚本不会删除已有表。
--   2. 执行后自动创建 19 张表（16 张核心表 + 3 张补充表）、
--      2 个内置角色、102 条权限、1 个初始管理员账号及 3 项系统配置。
--   3. 初始管理员：用户名 admin，初始密码 Admin@123456（bcrypt 散列存储），
--      首次登录必须修改密码。
--   4. 环境数值单位：温度 ℃、湿度 %、光照 lx；面积单位亩；产量单位 kg。
--   5. 业务日期时间按服务器本地时间（建议 Asia/Shanghai）保存。
-- =====================================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

CREATE DATABASE IF NOT EXISTS `smart_agriculture`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE `smart_agriculture`;

-- ---------------------------------------------------------------------
-- 1. 用户与权限（RBAC）
-- ---------------------------------------------------------------------

CREATE TABLE `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户ID',
  `username` VARCHAR(50) NOT NULL COMMENT '登录用户名，全局唯一且不可修改',
  `password_hash` VARCHAR(255) NOT NULL COMMENT '密码散列（bcrypt，cost=10）',
  `real_name` VARCHAR(50) NOT NULL DEFAULT '' COMMENT '姓名或昵称',
  `phone` VARCHAR(20) NULL COMMENT '联系电话',
  `email` VARCHAR(100) NULL COMMENT '电子邮箱',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '账号状态：active启用 / disabled停用',
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否必须修改密码（初始账号/管理员重置后为1）',
  `token_version` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '令牌版本，修改密码或强制下线时递增，使旧JWT失效',
  `last_login_at` DATETIME NULL COMMENT '最近登录时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_username` (`username`),
  KEY `idx_users_status` (`status`),
  KEY `idx_users_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户账号';

CREATE TABLE `roles` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '角色ID',
  `name` VARCHAR(50) NOT NULL COMMENT '角色名称',
  `code` VARCHAR(50) NOT NULL COMMENT '角色编码，唯一',
  `description` VARCHAR(255) NULL COMMENT '角色说明',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '角色状态',
  `is_system` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否内置角色：内置角色不可删除、停用或修改编码',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_roles_name` (`name`),
  UNIQUE KEY `uk_roles_code` (`code`),
  KEY `idx_roles_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色';

CREATE TABLE `permissions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '权限ID',
  `parent_id` BIGINT UNSIGNED NULL COMMENT '父权限ID，用于构建权限树',
  `name` VARCHAR(100) NOT NULL COMMENT '权限名称',
  `code` VARCHAR(100) NOT NULL COMMENT '权限标识，唯一；后端接口与前端菜单/按钮均以此为准',
  `type` ENUM('menu','button','api') NOT NULL DEFAULT 'api' COMMENT '权限类型：menu菜单 / button按钮 / api接口',
  `portal` ENUM('user','admin','common') NOT NULL DEFAULT 'common' COMMENT '所属入口：user用户端 / admin管理端 / common通用',
  `route_path` VARCHAR(200) NULL COMMENT '前端路由路径，仅菜单权限使用',
  `component` VARCHAR(200) NULL COMMENT '前端页面组件路径，仅菜单权限使用',
  `icon` VARCHAR(50) NULL COMMENT '菜单图标',
  `sort` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '同级排序号，升序',
  `description` VARCHAR(255) NULL COMMENT '权限说明',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_permissions_code` (`code`),
  KEY `idx_permissions_parent` (`parent_id`),
  KEY `idx_permissions_type_portal` (`type`,`portal`),
  CONSTRAINT `fk_permissions_parent` FOREIGN KEY (`parent_id`) REFERENCES `permissions` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='权限（菜单、按钮、接口）';

CREATE TABLE `user_roles` (
  `user_id` BIGINT UNSIGNED NOT NULL COMMENT '用户ID',
  `role_id` BIGINT UNSIGNED NOT NULL COMMENT '角色ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '分配时间',
  PRIMARY KEY (`user_id`,`role_id`),
  KEY `idx_user_roles_role` (`role_id`),
  CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_user_roles_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户-角色关联';

CREATE TABLE `role_permissions` (
  `role_id` BIGINT UNSIGNED NOT NULL COMMENT '角色ID',
  `permission_id` BIGINT UNSIGNED NOT NULL COMMENT '权限ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '分配时间',
  PRIMARY KEY (`role_id`,`permission_id`),
  KEY `idx_role_permissions_permission` (`permission_id`),
  CONSTRAINT `fk_role_permissions_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_role_permissions_permission` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色-权限关联';

-- ---------------------------------------------------------------------
-- 2. 农场、区域与作物基础档案
-- ---------------------------------------------------------------------

CREATE TABLE `farms` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '农场ID',
  `name` VARCHAR(100) NOT NULL COMMENT '农场名称，唯一',
  `location` VARCHAR(200) NOT NULL COMMENT '农场位置',
  `area` DECIMAL(12,2) UNSIGNED NOT NULL COMMENT '农场面积（亩）',
  `manager_name` VARCHAR(50) NULL COMMENT '负责人',
  `contact` VARCHAR(50) NULL COMMENT '联系方式',
  `description` TEXT NULL COMMENT '农场简介',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态：active启用 / disabled停用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_farms_name` (`name`),
  KEY `idx_farms_status` (`status`),
  CONSTRAINT `chk_farms_area` CHECK (`area` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农场';

CREATE TABLE `farm_areas` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '区域/地块ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '所属农场ID',
  `name` VARCHAR(100) NOT NULL COMMENT '区域/地块名称，同一农场内唯一',
  `area` DECIMAL(12,2) UNSIGNED NOT NULL COMMENT '面积（亩）',
  `location` VARCHAR(200) NULL COMMENT '位置或方位说明',
  `description` VARCHAR(500) NULL COMMENT '区域说明',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态：active启用 / disabled停用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_farm_areas_farm_name` (`farm_id`,`name`),
  KEY `idx_farm_areas_status` (`farm_id`,`status`),
  CONSTRAINT `fk_farm_areas_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_farm_areas_area` CHECK (`area` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农场区域/地块';

CREATE TABLE `crop_categories` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '作物分类ID',
  `name` VARCHAR(50) NOT NULL COMMENT '分类名称，唯一',
  `description` VARCHAR(255) NULL COMMENT '分类说明',
  `sort` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '排序号，升序',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_crop_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物分类';

CREATE TABLE `crops` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '作物ID',
  `category_id` BIGINT UNSIGNED NOT NULL COMMENT '所属分类ID',
  `name` VARCHAR(100) NOT NULL COMMENT '作物名称',
  `variety` VARCHAR(100) NULL COMMENT '品种',
  `growth_cycle_days` INT UNSIGNED NULL COMMENT '生长周期（天）',
  `suitable_temp_min` DECIMAL(5,2) NULL COMMENT '适宜温度下限（℃）',
  `suitable_temp_max` DECIMAL(5,2) NULL COMMENT '适宜温度上限（℃）',
  `suitable_humidity_min` DECIMAL(5,2) NULL COMMENT '适宜湿度下限（%）',
  `suitable_humidity_max` DECIMAL(5,2) NULL COMMENT '适宜湿度上限（%）',
  `suitable_light_min` DECIMAL(10,2) NULL COMMENT '适宜光照下限（lx）',
  `suitable_light_max` DECIMAL(10,2) NULL COMMENT '适宜光照上限（lx）',
  `requirements` TEXT NULL COMMENT '文字种植要求',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '状态：active启用 / disabled停用',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_crops_category` (`category_id`),
  KEY `idx_crops_name` (`name`),
  KEY `idx_crops_status` (`status`),
  CONSTRAINT `fk_crops_category` FOREIGN KEY (`category_id`) REFERENCES `crop_categories` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `chk_crops_temp` CHECK (`suitable_temp_min` IS NULL OR `suitable_temp_max` IS NULL OR `suitable_temp_min` <= `suitable_temp_max`),
  CONSTRAINT `chk_crops_humidity` CHECK (`suitable_humidity_min` IS NULL OR `suitable_humidity_max` IS NULL OR `suitable_humidity_min` <= `suitable_humidity_max`),
  CONSTRAINT `chk_crops_light` CHECK (`suitable_light_min` IS NULL OR `suitable_light_max` IS NULL OR `suitable_light_min` <= `suitable_light_max`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='作物档案';

-- ---------------------------------------------------------------------
-- 3. 种植计划、批次、农事与采收
-- ---------------------------------------------------------------------

CREATE TABLE `planting_plans` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '种植计划ID',
  `name` VARCHAR(100) NOT NULL COMMENT '计划名称',
  `crop_id` BIGINT UNSIGNED NOT NULL COMMENT '作物ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `area_id` BIGINT UNSIGNED NULL COMMENT '区域/地块ID（可选）',
  `planned_area` DECIMAL(12,2) UNSIGNED NOT NULL COMMENT '计划面积（亩）',
  `start_date` DATE NOT NULL COMMENT '计划开始日期',
  `end_date` DATE NOT NULL COMMENT '计划结束日期',
  `manager_name` VARCHAR(50) NULL COMMENT '负责人',
  `status` ENUM('planned','in_progress','completed','cancelled') NOT NULL DEFAULT 'planned' COMMENT '状态：planned计划中 / in_progress进行中 / completed已完成 / cancelled已取消',
  `remark` VARCHAR(500) NULL COMMENT '备注',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_planting_plans_crop` (`crop_id`),
  KEY `idx_planting_plans_farm` (`farm_id`),
  KEY `idx_planting_plans_area` (`area_id`),
  KEY `idx_planting_plans_status` (`status`,`start_date`),
  KEY `idx_planting_plans_created_by` (`created_by`),
  CONSTRAINT `fk_planting_plans_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planting_plans_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planting_plans_area` FOREIGN KEY (`area_id`) REFERENCES `farm_areas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planting_plans_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_planting_plans_area` CHECK (`planned_area` > 0),
  CONSTRAINT `chk_planting_plans_date` CHECK (`end_date` >= `start_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='种植计划';

CREATE TABLE `planting_batches` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '种植批次ID',
  `batch_no` VARCHAR(50) NOT NULL COMMENT '批次编号，唯一；未填写时由系统生成',
  `name` VARCHAR(100) NOT NULL COMMENT '批次名称',
  `crop_id` BIGINT UNSIGNED NOT NULL COMMENT '作物ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `area_id` BIGINT UNSIGNED NULL COMMENT '区域/地块ID（可选，必须属于所选农场）',
  `planting_date` DATE NOT NULL COMMENT '种植日期',
  `area` DECIMAL(12,2) UNSIGNED NOT NULL COMMENT '种植面积（亩）',
  `expected_harvest_date` DATE NULL COMMENT '预计采收日期',
  `status` ENUM('planned','growing','harvested','closed') NOT NULL DEFAULT 'planned' COMMENT '状态：planned计划中 / growing生长中 / harvested已采收 / closed已关闭',
  `manager_name` VARCHAR(50) NULL COMMENT '负责人',
  `remark` VARCHAR(500) NULL COMMENT '备注',
  `created_by` BIGINT UNSIGNED NULL COMMENT '创建人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_planting_batches_no` (`batch_no`),
  KEY `idx_planting_batches_crop` (`crop_id`),
  KEY `idx_planting_batches_farm` (`farm_id`),
  KEY `idx_planting_batches_area` (`area_id`),
  KEY `idx_planting_batches_status_date` (`status`,`planting_date`),
  KEY `idx_planting_batches_created_by` (`created_by`),
  CONSTRAINT `fk_planting_batches_crop` FOREIGN KEY (`crop_id`) REFERENCES `crops` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planting_batches_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planting_batches_area` FOREIGN KEY (`area_id`) REFERENCES `farm_areas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_planting_batches_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_planting_batches_area` CHECK (`area` > 0),
  CONSTRAINT `chk_planting_batches_date` CHECK (`expected_harvest_date` IS NULL OR `expected_harvest_date` >= `planting_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='种植批次';

CREATE TABLE `farming_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '农事记录ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '种植批次ID',
  `type` ENUM('sowing','fertilizing','irrigation','weeding','other') NOT NULL COMMENT '农事类型：sowing播种 / fertilizing施肥 / irrigation灌溉 / weeding除草 / other其他',
  `operation_time` DATETIME NOT NULL COMMENT '作业时间',
  `operator_name` VARCHAR(50) NOT NULL COMMENT '作业人',
  `content` VARCHAR(500) NOT NULL COMMENT '作业内容',
  `material` VARCHAR(100) NULL COMMENT '使用物料',
  `dosage` VARCHAR(100) NULL COMMENT '用量（含单位，如 20kg/亩）',
  `remark` VARCHAR(500) NULL COMMENT '备注',
  `created_by` BIGINT UNSIGNED NULL COMMENT '记录创建人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_farming_records_batch_time` (`batch_id`,`operation_time`),
  KEY `idx_farming_records_type` (`type`),
  KEY `idx_farming_records_time` (`operation_time`),
  KEY `idx_farming_records_created_by` (`created_by`),
  CONSTRAINT `fk_farming_records_batch` FOREIGN KEY (`batch_id`) REFERENCES `planting_batches` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_farming_records_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='农事记录';

CREATE TABLE `harvest_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '采收记录ID',
  `batch_id` BIGINT UNSIGNED NOT NULL COMMENT '种植批次ID',
  `harvest_date` DATE NOT NULL COMMENT '采收日期',
  `harvest_area` DECIMAL(12,2) UNSIGNED NOT NULL DEFAULT 0 COMMENT '采收面积（亩）',
  `yield` DECIMAL(12,2) UNSIGNED NOT NULL DEFAULT 0 COMMENT '产量（kg）',
  `operator_name` VARCHAR(50) NOT NULL COMMENT '采收人',
  `remark` VARCHAR(500) NULL COMMENT '备注',
  `created_by` BIGINT UNSIGNED NULL COMMENT '记录创建人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_harvest_records_batch_date` (`batch_id`,`harvest_date`),
  KEY `idx_harvest_records_date` (`harvest_date`),
  KEY `idx_harvest_records_created_by` (`created_by`),
  CONSTRAINT `fk_harvest_records_batch` FOREIGN KEY (`batch_id`) REFERENCES `planting_batches` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_harvest_records_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_harvest_records_area` CHECK (`harvest_area` >= 0),
  CONSTRAINT `chk_harvest_records_yield` CHECK (`yield` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='采收记录（不再重复写入农事记录）';

-- ---------------------------------------------------------------------
-- 4. 模拟设备与环境监测
-- ---------------------------------------------------------------------

CREATE TABLE `devices` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '模拟设备ID',
  `device_no` VARCHAR(50) NOT NULL COMMENT '设备编号，唯一',
  `name` VARCHAR(100) NOT NULL COMMENT '设备名称',
  `type` ENUM('temperature','humidity','light') NOT NULL COMMENT '设备类型/采集指标：temperature温度 / humidity湿度 / light光照',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '绑定农场ID',
  `area_id` BIGINT UNSIGNED NULL COMMENT '绑定区域/地块ID（可选，必须属于绑定农场）',
  `status` ENUM('active','disabled') NOT NULL DEFAULT 'active' COMMENT '启停状态：active启用 / disabled停用',
  `remark` VARCHAR(255) NULL COMMENT '备注',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_devices_no` (`device_no`),
  KEY `idx_devices_farm_status` (`farm_id`,`status`),
  KEY `idx_devices_area` (`area_id`),
  KEY `idx_devices_type` (`type`),
  CONSTRAINT `fk_devices_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_devices_area` FOREIGN KEY (`area_id`) REFERENCES `farm_areas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模拟设备';

CREATE TABLE `environment_thresholds` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '阈值配置ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '农场ID',
  `area_id` BIGINT UNSIGNED NULL COMMENT '区域/地块ID；为空表示农场级阈值',
  `metric` ENUM('temperature','humidity','light') NOT NULL COMMENT '指标：temperature温度 / humidity湿度 / light光照',
  `lower_limit` DECIMAL(10,2) NULL COMMENT '下限；为空表示不检查下限',
  `upper_limit` DECIMAL(10,2) NULL COMMENT '上限；为空表示不检查上限',
  `enabled` TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用：1启用 / 0停用',
  `remark` VARCHAR(255) NULL COMMENT '备注',
  `created_by` BIGINT UNSIGNED NULL COMMENT '配置人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_thresholds_scope` (`farm_id`,`area_id`,`metric`,`enabled`),
  KEY `idx_thresholds_created_by` (`created_by`),
  CONSTRAINT `fk_thresholds_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_thresholds_area` FOREIGN KEY (`area_id`) REFERENCES `farm_areas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_thresholds_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `chk_thresholds_bounds` CHECK (`lower_limit` IS NOT NULL OR `upper_limit` IS NOT NULL),
  CONSTRAINT `chk_thresholds_order` CHECK (`lower_limit` IS NULL OR `upper_limit` IS NULL OR `lower_limit` < `upper_limit`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='环境阈值配置';

CREATE TABLE `environment_data` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '环境采样ID',
  `device_id` BIGINT UNSIGNED NOT NULL COMMENT '来源设备ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '所属农场ID（写入时冗余保存）',
  `area_id` BIGINT UNSIGNED NULL COMMENT '所属区域/地块ID（写入时冗余保存，可为空）',
  `metric` ENUM('temperature','humidity','light') NOT NULL COMMENT '指标：temperature温度 / humidity湿度 / light光照',
  `value` DECIMAL(10,2) NOT NULL COMMENT '采集值（单位依指标而定）',
  `collect_time` DATETIME NOT NULL COMMENT '采集时间',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '入库时间',
  PRIMARY KEY (`id`),
  KEY `idx_env_device_time` (`device_id`,`collect_time`),
  KEY `idx_env_farm_area_metric_time` (`farm_id`,`area_id`,`metric`,`collect_time`),
  KEY `idx_env_metric_time` (`metric`,`collect_time`),
  KEY `idx_env_collect_time` (`collect_time`),
  CONSTRAINT `fk_env_device` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_env_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_env_area` FOREIGN KEY (`area_id`) REFERENCES `farm_areas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='环境采样数据（仅由模拟任务写入）';

CREATE TABLE `warning_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '预警ID',
  `farm_id` BIGINT UNSIGNED NOT NULL COMMENT '目标农场ID',
  `area_id` BIGINT UNSIGNED NULL COMMENT '目标区域/地块ID；为空表示农场级目标',
  `device_id` BIGINT UNSIGNED NOT NULL COMMENT '来源设备ID',
  `env_data_id` BIGINT UNSIGNED NOT NULL COMMENT '首次触发的采样数据ID',
  `threshold_id` BIGINT UNSIGNED NULL COMMENT '触发时使用的阈值配置ID；阈值删除后置空',
  `metric` ENUM('temperature','humidity','light') NOT NULL COMMENT '指标',
  `direction` ENUM('high','low') NOT NULL COMMENT '异常方向：high超上限 / low低于下限',
  `trigger_value` DECIMAL(10,2) NOT NULL COMMENT '首次触发值',
  `latest_value` DECIMAL(10,2) NOT NULL COMMENT '最新触发值',
  `lower_limit_snapshot` DECIMAL(10,2) NULL COMMENT '触发时下限快照',
  `upper_limit_snapshot` DECIMAL(10,2) NULL COMMENT '触发时上限快照',
  `triggered_at` DATETIME NOT NULL COMMENT '首次触发时间',
  `latest_triggered_at` DATETIME NOT NULL COMMENT '最近触发时间',
  `trigger_count` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT '触发次数',
  `status` ENUM('pending','handled') NOT NULL DEFAULT 'pending' COMMENT '状态：pending待处理 / handled已处理',
  `handled_by` BIGINT UNSIGNED NULL COMMENT '处理人ID',
  `handled_at` DATETIME NULL COMMENT '处理时间',
  `handle_note` VARCHAR(500) NULL COMMENT '处理说明',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_warning_dedup` (`status`,`farm_id`,`area_id`,`metric`,`direction`),
  KEY `idx_warning_farm_area_time` (`farm_id`,`area_id`,`triggered_at`),
  KEY `idx_warning_metric_dir_time` (`metric`,`direction`,`triggered_at`),
  KEY `idx_warning_latest_time` (`latest_triggered_at`),
  KEY `idx_warning_device` (`device_id`),
  KEY `idx_warning_env_data` (`env_data_id`),
  KEY `idx_warning_threshold` (`threshold_id`),
  KEY `idx_warning_handled_by` (`handled_by`),
  CONSTRAINT `fk_warning_farm` FOREIGN KEY (`farm_id`) REFERENCES `farms` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_warning_area` FOREIGN KEY (`area_id`) REFERENCES `farm_areas` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_warning_device` FOREIGN KEY (`device_id`) REFERENCES `devices` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_warning_env_data` FOREIGN KEY (`env_data_id`) REFERENCES `environment_data` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_warning_threshold` FOREIGN KEY (`threshold_id`) REFERENCES `environment_thresholds` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_warning_handled_by` FOREIGN KEY (`handled_by`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT,
  CONSTRAINT `chk_warning_status` CHECK (
    (`status` = 'pending' AND `handled_by` IS NULL AND `handled_at` IS NULL AND `handle_note` IS NULL)
    OR
    (`status` = 'handled' AND `handled_by` IS NOT NULL AND `handled_at` IS NOT NULL
      AND `handle_note` IS NOT NULL AND CHAR_LENGTH(TRIM(`handle_note`)) > 0)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='预警记录（包含阈值快照与处理信息）';

-- ---------------------------------------------------------------------
-- 5. 系统配置与操作日志
-- ---------------------------------------------------------------------

CREATE TABLE `system_configs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '配置ID',
  `config_key` VARCHAR(100) NOT NULL COMMENT '配置键，唯一',
  `config_value` VARCHAR(1000) NOT NULL COMMENT '配置值（按字符串保存，由服务层按配置键解析类型）',
  `description` VARCHAR(255) NULL COMMENT '配置说明',
  `updated_by` BIGINT UNSIGNED NULL COMMENT '最近修改人ID',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_system_configs_key` (`config_key`),
  KEY `idx_system_configs_updated_by` (`updated_by`),
  CONSTRAINT `fk_system_configs_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='系统基础配置';

CREATE TABLE `operation_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '日志ID',
  `user_id` BIGINT UNSIGNED NULL COMMENT '操作人ID（用户删除后置空，用户名快照保留）',
  `username` VARCHAR(50) NOT NULL COMMENT '操作人用户名快照',
  `module` VARCHAR(50) NOT NULL COMMENT '模块',
  `action` VARCHAR(50) NOT NULL COMMENT '操作类型',
  `target_type` VARCHAR(50) NULL COMMENT '操作对象类型',
  `target_id` VARCHAR(64) NULL COMMENT '操作对象标识',
  `detail` VARCHAR(1000) NULL COMMENT '操作说明/变更摘要',
  `result` ENUM('success','failure') NOT NULL DEFAULT 'success' COMMENT '结果：success成功 / failure失败',
  `ip` VARCHAR(45) NULL COMMENT '来源IP',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '操作时间',
  PRIMARY KEY (`id`),
  KEY `idx_oplogs_user_time` (`user_id`,`created_at`),
  KEY `idx_oplogs_module_time` (`module`,`created_at`),
  KEY `idx_oplogs_action_time` (`action`,`created_at`),
  KEY `idx_oplogs_time` (`created_at`),
  KEY `idx_oplogs_username` (`username`),
  CONSTRAINT `fk_oplogs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='操作日志（P1，只增不删）';

-- =====================================================================
-- 初始化数据
-- =====================================================================

-- 内置角色
INSERT INTO `roles` (`id`,`name`,`code`,`description`,`status`,`is_system`) VALUES
  (1,'系统管理员','admin','内置管理角色，拥有全部菜单、按钮和接口权限；不可删除、停用或减少权限', 'active', 1),
  (2,'普通用户','user','注册用户的默认角色，可访问用户端生产业务功能并处理预警；默认不含管理端权限', 'active', 1);

-- 权限：一级分组（type=menu、route_path为空）
INSERT INTO `permissions` (`id`,`parent_id`,`name`,`code`,`type`,`portal`,`route_path`,`component`,`icon`,`sort`,`description`) VALUES
  (1, NULL,'数据概览','group:dashboard','menu','common',NULL,NULL,'DataBoard',1,'首页与数据概览模块分组'),
  (2, NULL,'农场与区域','group:farm','menu','common',NULL,NULL,'OfficeBuilding',2,'农场、区域与地块模块分组'),
  (3, NULL,'作物档案','group:crop','menu','common',NULL,NULL,'Grape',3,'作物分类与作物档案模块分组'),
  (4, NULL,'种植管理','group:planting','menu','common',NULL,NULL,'Calendar',4,'种植计划与种植批次模块分组'),
  (5, NULL,'农事与采收','group:farming','menu','common',NULL,NULL,'Tools',5,'农事记录与采收记录模块分组'),
  (6, NULL,'设备管理','group:device','menu','common',NULL,NULL,'Monitor',6,'模拟设备模块分组'),
  (7, NULL,'环境监测','group:environment','menu','common',NULL,NULL,'Sunny',7,'环境数据模块分组'),
  (8, NULL,'环境阈值','group:threshold','menu','common',NULL,NULL,'Odometer',8,'环境阈值模块分组'),
  (9, NULL,'智能预警','group:warning','menu','common',NULL,NULL,'Bell',9,'智能预警模块分组'),
  (10,NULL,'数据统计','group:statistics','menu','common',NULL,NULL,'TrendCharts',10,'统计分析模块分组'),
  (11,NULL,'个人中心','group:personal','menu','common',NULL,NULL,'User',11,'个人资料与密码模块分组'),
  (12,NULL,'系统管理','group:system','menu','common',NULL,NULL,'Setting',12,'用户、角色、配置与日志模块分组');

-- 权限：菜单
INSERT INTO `permissions` (`id`,`parent_id`,`name`,`code`,`type`,`portal`,`route_path`,`component`,`icon`,`sort`,`description`) VALUES
  (13,1,'用户端首页','user:dashboard','menu','user','/user/dashboard','views/user/Dashboard.vue','House',1,'用户端数据概览'),
  (14,1,'系统首页','admin:dashboard','menu','admin','/admin/dashboard','views/admin/Dashboard.vue','Odometer',2,'管理端系统概览'),
  (15,2,'农场管理','user:farms','menu','user','/user/farms','views/user/farm/FarmIndex.vue','MapLocation',1,'查看农场、区域与地块'),
  (16,2,'农场与区域管理','admin:farms','menu','admin','/admin/farms','views/admin/farm/FarmIndex.vue','MapLocation',2,'维护农场、区域与地块'),
  (17,3,'农作物管理','user:crops','menu','user','/user/crops','views/user/crop/CropIndex.vue','Grape',1,'查看作物分类、档案与种植要求'),
  (18,3,'农作物档案管理','admin:crops','menu','admin','/admin/crops','views/admin/crop/CropIndex.vue','Grape',2,'维护作物分类与作物档案'),
  (19,4,'种植管理','user:planting','menu','user','/user/planting','views/user/planting/PlantingIndex.vue','Calendar',1,'种植计划与种植批次'),
  (20,4,'种植批次管理','admin:batches','menu','admin','/admin/batches','views/admin/planting/BatchIndex.vue','Calendar',2,'查询与维护种植批次'),
  (21,5,'农事管理','user:farming','menu','user','/user/farming','views/user/farming/FarmingIndex.vue','Tools',1,'农事记录、采收记录与批次追溯'),
  (22,5,'农事与采收管理','admin:farming','menu','admin','/admin/farming','views/admin/farming/FarmingIndex.vue','Tools',2,'管理端农事记录、采收记录与批次追溯'),
  (23,6,'设备管理','user:devices','menu','user','/user/devices','views/user/device/DeviceIndex.vue','Monitor',1,'查看模拟设备运行状态'),
  (24,6,'模拟设备管理','admin:devices','menu','admin','/admin/devices','views/admin/device/DeviceIndex.vue','Monitor',2,'维护模拟设备'),
  (25,7,'环境监测','user:env','menu','user','/user/environment','views/user/environment/EnvironmentIndex.vue','Sunny',1,'最新环境数据、历史查询与趋势'),
  (26,7,'环境监测数据管理','admin:env','menu','admin','/admin/environment','views/admin/environment/EnvironmentIndex.vue','Sunny',2,'环境数据查询、详情与清理'),
  (27,8,'环境阈值配置','admin:thresholds','menu','admin','/admin/thresholds','views/admin/threshold/ThresholdIndex.vue','Odometer',1,'按农场或区域配置环境阈值'),
  (28,9,'预警管理','user:warnings','menu','user','/user/warnings','views/user/warning/WarningIndex.vue','Bell',1,'预警查看与处理'),
  (29,9,'智能预警管理','admin:warnings','menu','admin','/admin/warnings','views/admin/warning/WarningIndex.vue','Bell',2,'预警查询、详情与处理追踪'),
  (30,10,'数据统计','user:stats','menu','user','/user/statistics','views/user/statistics/StatisticsIndex.vue','TrendCharts',1,'环境、预警、面积与产量统计'),
  (31,10,'农业数据统计分析','admin:stats','menu','admin','/admin/statistics','views/admin/statistics/StatisticsIndex.vue','TrendCharts',2,'管理端统计分析'),
  (32,11,'个人中心','user:profile','menu','user','/user/profile','views/user/profile/ProfileIndex.vue','User',1,'个人资料与密码修改'),
  (33,12,'用户管理','admin:users','menu','admin','/admin/users','views/admin/system/UserIndex.vue','UserFilled',1,'用户查询、维护与角色分配'),
  (34,12,'角色权限管理','admin:roles','menu','admin','/admin/roles','views/admin/system/RoleIndex.vue','Lock',2,'角色与权限配置'),
  (35,12,'系统基础配置','admin:config','menu','admin','/admin/system-config','views/admin/system/ConfigIndex.vue','Setting',3,'平台名称、模拟任务与采样周期'),
  (36,12,'操作日志','admin:logs','menu','admin','/admin/operation-logs','views/admin/system/LogIndex.vue','Document',4,'操作日志查询（P1）');

-- 权限：接口/操作（同时用于前端按钮可见性）
INSERT INTO `permissions` (`id`,`parent_id`,`name`,`code`,`type`,`portal`,`route_path`,`component`,`icon`,`sort`,`description`) VALUES
  (37,1,'查看首页概览','dashboard:view','api','common',NULL,NULL,NULL,1,'用户端与管理端首页统计接口'),
  (38,32,'修改个人资料','profile:update','api','common',NULL,NULL,NULL,1,'修改本人姓名、联系方式'),
  (39,32,'修改本人密码','profile:password','api','common',NULL,NULL,NULL,2,'校验原密码后修改密码'),
  (40,2,'查看农场','farm:view','api','common',NULL,NULL,NULL,1,'农场列表与详情'),
  (41,2,'新增农场','farm:create','api','common',NULL,NULL,NULL,2,'新增农场档案'),
  (42,2,'编辑农场','farm:update','api','common',NULL,NULL,NULL,3,'编辑农场档案'),
  (43,2,'删除农场','farm:delete','api','common',NULL,NULL,NULL,4,'删除未被引用的农场'),
  (44,2,'查看区域','farm-area:view','api','common',NULL,NULL,NULL,5,'区域/地块列表与详情'),
  (45,2,'新增区域','farm-area:create','api','common',NULL,NULL,NULL,6,'新增区域/地块'),
  (46,2,'编辑区域','farm-area:update','api','common',NULL,NULL,NULL,7,'编辑区域/地块'),
  (47,2,'删除区域','farm-area:delete','api','common',NULL,NULL,NULL,8,'删除未被引用的区域/地块'),
  (48,3,'查看作物分类','crop-category:view','api','common',NULL,NULL,NULL,1,'作物分类列表'),
  (49,3,'新增作物分类','crop-category:create','api','common',NULL,NULL,NULL,2,'新增作物分类'),
  (50,3,'编辑作物分类','crop-category:update','api','common',NULL,NULL,NULL,3,'编辑作物分类'),
  (51,3,'删除作物分类','crop-category:delete','api','common',NULL,NULL,NULL,4,'删除未被作物引用的分类'),
  (52,3,'查看作物','crop:view','api','common',NULL,NULL,NULL,5,'作物档案与种植要求'),
  (53,3,'新增作物','crop:create','api','common',NULL,NULL,NULL,6,'新增作物档案'),
  (54,3,'编辑作物','crop:update','api','common',NULL,NULL,NULL,7,'编辑作物档案'),
  (55,3,'删除作物','crop:delete','api','common',NULL,NULL,NULL,8,'删除未被引用的作物'),
  (56,4,'查看种植计划','planting-plan:view','api','common',NULL,NULL,NULL,1,'种植计划列表与详情'),
  (57,4,'新增种植计划','planting-plan:create','api','common',NULL,NULL,NULL,2,'新增种植计划'),
  (58,4,'编辑种植计划','planting-plan:update','api','common',NULL,NULL,NULL,3,'编辑种植计划'),
  (59,4,'删除种植计划','planting-plan:delete','api','common',NULL,NULL,NULL,4,'删除种植计划'),
  (60,4,'查看种植批次','planting-batch:view','api','common',NULL,NULL,NULL,5,'批次列表、详情与全过程追溯'),
  (61,4,'新增种植批次','planting-batch:create','api','common',NULL,NULL,NULL,6,'新增种植批次'),
  (62,4,'编辑种植批次','planting-batch:update','api','common',NULL,NULL,NULL,7,'编辑种植批次'),
  (63,4,'删除种植批次','planting-batch:delete','api','common',NULL,NULL,NULL,8,'删除无农事/采收记录的批次'),
  (64,5,'查看农事记录','farming-record:view','api','common',NULL,NULL,NULL,1,'农事记录列表与详情'),
  (65,5,'新增农事记录','farming-record:create','api','common',NULL,NULL,NULL,2,'新增农事记录'),
  (66,5,'编辑农事记录','farming-record:update','api','common',NULL,NULL,NULL,3,'编辑农事记录'),
  (67,5,'删除农事记录','farming-record:delete','api','common',NULL,NULL,NULL,4,'删除农事记录'),
  (68,5,'查看采收记录','harvest-record:view','api','common',NULL,NULL,NULL,5,'采收记录列表与详情'),
  (69,5,'新增采收记录','harvest-record:create','api','common',NULL,NULL,NULL,6,'新增采收记录'),
  (70,5,'编辑采收记录','harvest-record:update','api','common',NULL,NULL,NULL,7,'编辑采收记录'),
  (71,5,'删除采收记录','harvest-record:delete','api','common',NULL,NULL,NULL,8,'删除采收记录'),
  (72,6,'查看设备','device:view','api','common',NULL,NULL,NULL,1,'设备列表、详情与最新采集'),
  (73,6,'新增设备','device:create','api','common',NULL,NULL,NULL,2,'新增模拟设备'),
  (74,6,'编辑设备','device:update','api','common',NULL,NULL,NULL,3,'编辑模拟设备'),
  (75,6,'启停设备','device:status','api','common',NULL,NULL,NULL,4,'启用或停用设备'),
  (76,6,'删除设备','device:delete','api','common',NULL,NULL,NULL,5,'删除无历史数据的设备'),
  (77,7,'查看环境数据','environment:view','api','common',NULL,NULL,NULL,1,'环境数据列表、详情、趋势与最新值'),
  (78,7,'清理环境数据','environment:delete','api','common',NULL,NULL,NULL,2,'按条件清理未被预警引用的环境数据'),
  (79,8,'查看阈值','threshold:view','api','common',NULL,NULL,NULL,1,'阈值列表与有效阈值'),
  (80,8,'新增阈值','threshold:create','api','common',NULL,NULL,NULL,2,'新增阈值配置'),
  (81,8,'编辑阈值','threshold:update','api','common',NULL,NULL,NULL,3,'编辑阈值配置'),
  (82,8,'启停阈值','threshold:status','api','common',NULL,NULL,NULL,4,'启用或停用阈值配置'),
  (83,8,'删除阈值','threshold:delete','api','common',NULL,NULL,NULL,5,'删除阈值配置（历史预警保留快照）'),
  (84,9,'查看预警','warning:view','api','common',NULL,NULL,NULL,1,'预警列表、详情与统计'),
  (85,9,'处理预警','warning:handle','api','common',NULL,NULL,NULL,2,'填写处理说明并处理待处理预警'),
  (86,10,'查看统计','statistics:view','api','common',NULL,NULL,NULL,1,'环境、预警、面积与产量统计接口'),
  (87,12,'查看用户','user:view','api','common',NULL,NULL,NULL,1,'用户列表与详情'),
  (88,12,'新增用户','user:create','api','common',NULL,NULL,NULL,2,'管理员新增用户'),
  (89,12,'编辑用户','user:update','api','common',NULL,NULL,NULL,3,'编辑用户资料'),
  (90,12,'启停用户','user:status','api','common',NULL,NULL,NULL,4,'启用或停用账号'),
  (91,12,'重置用户密码','user:reset-password','api','common',NULL,NULL,NULL,5,'管理员重置密码'),
  (92,12,'删除用户','user:delete','api','common',NULL,NULL,NULL,6,'删除无业务记录的用户'),
  (93,12,'分配用户角色','user:assign-role','api','common',NULL,NULL,NULL,7,'为用户分配/撤销角色'),
  (94,12,'查看角色','role:view','api','common',NULL,NULL,NULL,8,'角色列表与详情'),
  (95,12,'新增角色','role:create','api','common',NULL,NULL,NULL,9,'新增角色'),
  (96,12,'编辑角色','role:update','api','common',NULL,NULL,NULL,10,'编辑角色名称、说明与状态'),
  (97,12,'删除角色','role:delete','api','common',NULL,NULL,NULL,11,'删除未被用户使用的角色'),
  (98,12,'配置角色权限','role:assign-permission','api','common',NULL,NULL,NULL,12,'为角色分配菜单与操作权限'),
  (99,12,'查看权限','permission:view','api','common',NULL,NULL,NULL,13,'权限树查询'),
  (100,12,'查看系统配置','config:view','api','common',NULL,NULL,NULL,14,'读取系统基础配置'),
  (101,12,'修改系统配置','config:update','api','common',NULL,NULL,NULL,15,'修改平台名称、模拟任务与采样周期'),
  (102,12,'查看操作日志','log:view','api','common',NULL,NULL,NULL,16,'操作日志分页查询（P1）');

-- 角色权限：系统管理员拥有全部权限
INSERT INTO `role_permissions` (`role_id`,`permission_id`)
SELECT 1, `p`.`id` FROM `permissions` `p`;

-- 角色权限：普通用户默认拥有用户端菜单、生产业务操作、预警处理与个人中心
INSERT INTO `role_permissions` (`role_id`,`permission_id`)
SELECT 2, `p`.`id` FROM `permissions` `p`
WHERE `p`.`code` IN (
  'group:dashboard','group:farm','group:crop','group:planting','group:farming',
  'group:device','group:environment','group:warning','group:statistics','group:personal',
  'user:dashboard','user:farms','user:crops','user:planting','user:farming',
  'user:devices','user:env','user:warnings','user:stats','user:profile',
  'dashboard:view','profile:update','profile:password',
  'farm:view','farm-area:view','crop-category:view','crop:view',
  'planting-plan:view','planting-plan:create','planting-plan:update','planting-plan:delete',
  'planting-batch:view','planting-batch:create','planting-batch:update','planting-batch:delete',
  'farming-record:view','farming-record:create','farming-record:update','farming-record:delete',
  'harvest-record:view','harvest-record:create','harvest-record:update','harvest-record:delete',
  'device:view','environment:view','warning:view','warning:handle','statistics:view'
);

-- 初始管理员账号
-- 初始密码：Admin@123456；bcrypt(cost=10) 散列；首次登录必须修改密码
INSERT INTO `users` (`id`,`username`,`password_hash`,`real_name`,`status`,`must_change_password`,`token_version`) VALUES
  (1,'admin','$2a$10$eTjsKS0TWcE/cEy9C5mqKuI7z0Bl8ycyrk2oCsPn9vDw5OC3rPAVi','系统管理员','active',1,0);

INSERT INTO `user_roles` (`user_id`,`role_id`) VALUES (1,1);

-- 系统基础配置
INSERT INTO `system_configs` (`config_key`,`config_value`,`description`,`updated_by`) VALUES
  ('platform_name','智慧农业信息管理平台','平台展示名称（用于登录页与系统标题）',1),
  ('simulation_enabled','true','环境模拟定时任务开关：true开启 / false关闭',1),
  ('sampling_interval_seconds','60','环境采样周期（秒），合法范围 10–3600',1);

-- =====================================================================
-- 初始化完成
-- 可用以下语句核对：
--   SELECT COUNT(*) FROM information_schema.tables
--    WHERE table_schema='smart_agriculture';            -- 应为 19
--   SELECT COUNT(*) FROM permissions;                   -- 应为 102
--   SELECT username, real_name, status FROM users;      -- admin
-- =====================================================================

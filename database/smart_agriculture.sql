-- =====================================================================
-- 智慧农业信息管理平台 数据库初始化脚本
-- 文档依据：《智慧农业信息管理平台-概要设计说明书 V1.0》第 4 章
-- 目标环境：MySQL 8.0+（InnoDB / utf8mb4）
-- 版本    ：V1.0
-- 说明    ：
--   1. 请在空数据库中执行本脚本；脚本不会删除已有表。
--   2. 执行后自动创建 19 张表（16 张核心表 + 3 张补充表）、
--      2 个内置角色、102 条权限、1 个初始管理员账号、3 项系统配置，
--      并写入 100 个作物分类和 1000 条作物档案参考数据。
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
-- 作物分类与作物档案参考数据
-- 数据来源：农作物分类与作物档案参考表.docx
-- 数据规模：100 个作物分类，1000 条作物档案（每类 10 条）
-- =====================================================================

START TRANSACTION;

-- 作物分类（分类 ID 按排序号重新编号为 1–100）
INSERT INTO `crop_categories` (`id`, `name`, `description`, `sort`) VALUES
  (1, '禾谷类作物', '以籽粒为主要收获物的禾本科粮食作物。', 1),
  (2, '杂粮类作物', '生育期较短、地域适应性较强的谷物杂粮。', 2),
  (3, '豆类作物', '以成熟干籽粒为主要利用部位的豆科作物。', 3),
  (4, '薯芋类作物', '以地下块茎、块根或根茎为主要产品的作物。', 4),
  (5, '油料作物', '以种子或果实榨取食用或工业油的作物。', 5),
  (6, '糖料作物', '以茎、根或叶片提取糖分或甜味成分的作物。', 6),
  (7, '纤维作物', '以种子、韧皮或叶片纤维为主要产品的作物。', 7),
  (8, '绿肥与覆盖作物', '用于改良土壤、覆盖地表和保持水土的作物。', 8),
  (9, '饲料牧草', '供青饲、青贮、调制干草或放牧的牧草作物。', 9),
  (10, '叶菜类', '以嫩叶、叶柄为主要食用部位的蔬菜。', 10),
  (11, '结球叶菜类', '以叶球为主要产品，多属十字花科。', 11),
  (12, '根菜类', '以肉质直根或块根为食用部位的蔬菜。', 12),
  (13, '茄果类', '以浆果为主要产品的茄科果菜。', 13),
  (14, '瓜类', '以瓠果为主要产品的葫芦科果菜。', 14),
  (15, '豆类蔬菜', '以嫩荚、嫩豆粒为食用部位的豆科蔬菜。', 15),
  (16, '葱蒜类', '以鳞茎、假茎或叶片为食用部位的葱蒜类蔬菜。', 16),
  (17, '食用菌类', '以子实体为栽培产品的食用菌。', 17),
  (18, '水生蔬菜', '在浅水、湿润泥层或浅塘环境中栽培的蔬菜。', 18),
  (19, '芽苗菜类', '利用种子或根茎催生的嫩芽、幼苗类蔬菜。', 19),
  (20, '仁果类', '果实肉质部分由花托发育而来的仁果果树。', 20),
  (21, '核果类', '具硬核、由子房壁发育而成的核果果树。', 21),
  (22, '浆果与小浆果', '果实多汁、柔软的浆果及小浆果果树。', 22),
  (23, '柑橘类', '芸香科柑橘属为主的常绿果树。', 23),
  (24, '热带亚热带水果', '适应高温高湿或热带、亚热带气候的果树。', 24),
  (25, '坚果类', '以硬壳坚果或种子为食用部位的果树。', 25),
  (26, '特色水果', '柿、猕猴桃、石榴、火龙果等特色果树。', 26),
  (27, '药用植物', '以根、根茎、花、叶或果实入药的人工栽培植物。', 27),
  (28, '香辛料作物', '以果实、种子、树皮等提供辛香味的作物。', 28),
  (29, '香草类', '以鲜叶、嫩茎提供芳香风味的一年或多年生草本。', 29),
  (30, '茶与饮料作物', '用于制茶、咖啡、可可及酿造饮品的原料作物。', 30),
  (31, '野生果树', '收录山葡萄、山桃等10种作物。', 31),
  (32, '热带果树', '收录榴莲、山竹等10种作物。', 32),
  (33, '亚热带果树', '收录黄皮、橄榄等10种作物。', 33),
  (34, '温带果树', '收录酸樱桃、毛樱桃等10种作物。', 34),
  (35, '常绿果树', '收录嘉宝果、神秘果等10种作物。', 35),
  (36, '野生浆果', '收录蓝靛果、黑加仑等10种作物。', 36),
  (37, '野生蔬菜', '收录荠菜、马齿苋等10种作物。', 37),
  (38, '食用花类', '收录黄花菜、霸王花等10种作物。', 38),
  (39, '木本蔬菜', '收录香椿、枸杞芽等10种作物。', 39),
  (40, '竹笋类', '收录毛竹笋、麻竹笋等10种作物。', 40),
  (41, '蕨类蔬菜', '收录蕨菜、薇菜等10种作物。', 41),
  (42, '野生菌类', '收录松茸、牛肝菌等10种作物。', 42),
  (43, '药用根类', '收录桔梗、地黄等10种作物。', 43),
  (44, '药用全草类', '收录益母草、鱼腥草等10种作物。', 44),
  (45, '药用花类', '收录金银花、槐花等10种作物。', 45),
  (46, '药用果实种子类', '收录山茱萸、决明子等10种作物。', 46),
  (47, '药用皮类', '收录杜仲、厚朴等10种作物。', 47),
  (48, '药用真菌类', '收录灵芝、冬虫夏草等10种作物。', 48),
  (49, '芳香油植物', '收录白兰、柠檬桉等10种作物。', 49),
  (50, '香料果实类', '收录豆蔻、红豆蔻等10种作物。', 50),
  (51, '香料种子类', '收录芫荽籽、孜然等10种作物。', 51),
  (52, '香料树皮类', '收录阴香、香桂等10种作物。', 52),
  (53, '香料叶类', '收录咖喱叶、山胡椒叶等10种作物。', 53),
  (54, '香料根茎类', '收录姜、高良姜等10种作物。', 54),
  (55, '木本香草类', '收录刺山柑、杜松等10种作物。', 55),
  (56, '草本香草类', '收录洋甘菊、香蜂草等10种作物。', 56),
  (57, '茶用植物', '收录大叶苦丁茶、小叶苦丁茶等10种作物。', 57),
  (58, '蜜源植物', '收录刺槐、荆条等10种作物。', 58),
  (59, '天然色素植物', '收录栀子、苏木等10种作物。', 59),
  (60, '橡胶树脂植物', '收录橡胶树、漆树等10种作物。', 60),
  (61, '植物源农药', '收录除虫菊、印楝等10种作物。', 61),
  (62, '能源植物', '收录麻风树、柳枝稷等10种作物。', 62),
  (63, '水生经济作物', '收录芦苇、香蒲等10种作物。', 63),
  (64, '草本油料', '收录油莎豆、月见草等10种作物。', 64),
  (65, '木本油料', '收录油橄榄、文冠果等10种作物。', 65),
  (66, '青贮饲料', '收录青贮玉米、青贮大麦等10种作物。', 66),
  (67, '块根块茎饲料', '收录饲用甘薯、饲用马铃薯等10种作物。', 67),
  (68, '水生饲料', '收录水浮莲、水葫芦等10种作物。', 68),
  (69, '木本饲料', '收录合欢、银合欢等10种作物。', 69),
  (70, '豆科绿肥', '收录光叶苕子、蓝花苕子等10种作物。', 70),
  (71, '非豆科绿肥', '收录二月兰、肥田萝卜等10种作物。', 71),
  (72, '禾本科牧草', '收录鸭茅、无芒雀麦等10种作物。', 72),
  (73, '豆科牧草', '收录百脉根、红豆草等10种作物。', 73),
  (74, '草坪草', '收录草地早熟禾、高羊茅等10种作物。', 74),
  (75, '固沙植物', '收录梭梭、沙拐枣等10种作物。', 75),
  (76, '水土保持植物', '收录马桑、黄荆等10种作物。', 76),
  (77, '盐生植物', '收录碱蓬、盐角草等10种作物。', 77),
  (78, '耐阴作物', '收录黄连、天麻等10种作物。', 78),
  (79, '野生纤维作物', '收录罗布麻、芨芨草等10种作物。', 79),
  (80, '其他药用植物', '收录白及、半夏等10种作物。', 80),
  (81, '攀援作物', '收录栝楼、绞股蓝等10种作物。', 81),
  (82, '荒漠经济作物', '收录肉苁蓉、锁阳等10种作物。', 82),
  (83, '林下经济作物', '收录林下人参、林下灵芝等10种作物。', 83),
  (84, '热带经济作物', '收录香草兰、槟榔等10种作物。', 84),
  (85, '亚热带经济作物', '收录香榧、薄壳山核桃等10种作物。', 85),
  (86, '温带经济作物', '收录红松、核桃楸等10种作物。', 86),
  (87, '寒地作物', '收录寒地水稻、寒地小麦等10种作物。', 87),
  (88, '高原作物', '收录高原青稞、高原燕麦等10种作物。', 88),
  (89, '设施栽培作物', '收录设施番茄、设施黄瓜等10种作物。', 89),
  (90, '露地栽培作物', '收录露地白菜、露地萝卜等10种作物。', 90),
  (91, '越冬作物', '收录越冬小麦、越冬大麦等10种作物。', 91),
  (92, '高蛋白作物', '收录高蛋白大豆、高蛋白豌豆等10种作物。', 92),
  (93, '高淀粉作物', '收录高淀粉玉米、高淀粉马铃薯等10种作物。', 93),
  (94, '高油作物', '收录高油大豆、高油花生等10种作物。', 94),
  (95, '高纤维作物', '收录高纤维棉花、高纤维苎麻等10种作物。', 95),
  (96, '药食同源', '收录芡实、黑豆等10种作物。', 96),
  (97, '药用果类', '收录药用苹果、药用梨等10种作物。', 97),
  (98, '药用蔬菜', '收录药用白菜、药用甘蓝等10种作物。', 98),
  (99, '药用粮谷', '收录药用稻米、药用小麦等10种作物。', 99),
  (100, '药用油料', '收录药用油菜、药用花生等10种作物。', 100);

-- 1. 禾谷类作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (1, 1, '水稻', '南粳9108', 140, 20, 32, 60, 85, 30000, 60000, '喜温喜水，适期移栽或直播，分蘖期追肥，生长中后期保持浅水层并适时晒田，注意防倒伏。', 'active'),
  (2, 1, '小麦', '济麦22', 230, 10, 25, 50, 75, 30000, 60000, '半冬性品种，适期播种，合理密植，拔节期追肥，注意清沟排水，防止渍害和倒伏。', 'active'),
  (3, 1, '玉米', '郑单958', 110, 18, 32, 55, 80, 30000, 60000, '喜温喜光，适期播种，合理密植，大喇叭口期重施攻穗肥，注意抗旱排涝。', 'active'),
  (4, 1, '大麦', '苏啤3号', 210, 8, 22, 50, 75, 30000, 60000, '较耐寒耐旱，适期播种，控制氮肥用量防止倒伏，成熟后及时收获。', 'active'),
  (5, 1, '燕麦', '地方品种', 105, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (6, 1, '黑麦', '早熟类型', 113, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (7, 1, '小黑麦', '中熟类型', 122, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (8, 1, '薏苡', '晚熟类型', 130, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (9, 1, '菰米', '鲜食品种', 139, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (10, 1, '籽粒苋', '加工品种', 147, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 2. 杂粮类作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (11, 2, '谷子', '晋谷21号', 115, 18, 30, 45, 70, 30000, 60000, '耐旱耐瘠，适期春播或夏播，及时间苗定苗，拔节期追肥，注意防鸟害。', 'active'),
  (12, 2, '高粱', '晋杂22号', 120, 20, 32, 45, 75, 30000, 60000, '喜温耐旱，不耐涝，合理密植，拔节期追肥，生长后期注意排水。', 'active'),
  (13, 2, '荞麦', '甜荞', 75, 15, 28, 55, 80, 25000, 50000, '生育期短，喜凉爽湿润，忌高温干旱，适期晚播，花期保持土壤湿润。', 'active'),
  (14, 2, '青稞', '白青稞', 130, 5, 20, 45, 70, 30000, 60000, '耐寒耐旱，适合冷凉地区种植，适期早播，控制播深，防止倒伏。', 'active'),
  (15, 2, '黍子', '地方品种', 82, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (16, 2, '苦荞', '早熟类型', 89, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (17, 2, '藜麦', '中熟类型', 96, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (18, 2, '龙爪稷', '晚熟类型', 102, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (19, 2, '珍珠粟', '鲜食品种', 109, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (20, 2, '穇子', '加工品种', 116, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 3. 豆类作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (21, 3, '大豆', '黑农48', 120, 18, 30, 55, 80, 30000, 60000, '喜温喜光，需轮作，适期播种，花荚期保持土壤湿润，注意防治食心虫。', 'active'),
  (22, 3, '蚕豆', '大粒蚕豆', 210, 8, 22, 55, 80, 25000, 50000, '喜凉爽湿润，忌高温，秋播或早春播，花期适量灌溉，雨季注意排水。', 'active'),
  (23, 3, '豌豆', '中豌6号', 180, 8, 22, 50, 75, 25000, 50000, '半耐寒，喜凉爽，适期秋播或春播，保持土壤湿润，忌积水。', 'active'),
  (24, 3, '绿豆', '明绿豆', 85, 20, 32, 50, 75, 30000, 60000, '生育期短，耐旱耐瘠，适期夏播，及时间苗，成熟后分批收获。', 'active'),
  (25, 3, '赤小豆', '地方品种', 120, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (26, 3, '鹰嘴豆', '早熟类型', 130, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (27, 3, '小扁豆', '中熟类型', 139, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (28, 3, '木豆', '晚熟类型', 149, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (29, 3, '羽扇豆', '鲜食品种', 158, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (30, 3, '利马豆', '加工品种', 168, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 4. 薯芋类作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (31, 4, '马铃薯', '荷兰十五', 100, 15, 25, 55, 80, 25000, 50000, '喜冷凉，块茎膨大期需充足水分和钾肥，忌连作，注意培土防止块茎变绿。', 'active'),
  (32, 4, '甘薯', '烟薯25', 150, 20, 32, 55, 80, 30000, 60000, '喜温喜光，耐旱怕涝，适宜疏松沙壤土，起垄栽培，适时翻蔓控旺。', 'active'),
  (33, 4, '芋头', '荔浦芋', 200, 20, 32, 60, 85, 20000, 45000, '喜高温高湿，选水肥条件好的地块，分期培土促发不定根，保持土壤湿润。', 'active'),
  (34, 4, '山药', '铁棍山药', 210, 20, 30, 55, 80, 25000, 50000, '喜温暖，宜深耕和排水良好的砂质土，需搭架引蔓，忌连作。', 'active'),
  (35, 4, '木薯', '地方品种', 112, 15, 28, 50, 80, 20000, 50000, '宜选择疏松深厚土壤，起垄栽培，块根/块茎膨大期保持土壤湿润，忌连作。', 'active'),
  (36, 4, '魔芋', '早熟类型', 122, 15, 28, 50, 80, 20000, 50000, '宜选择疏松深厚土壤，起垄栽培，块根/块茎膨大期保持土壤湿润，忌连作。', 'active'),
  (37, 4, '菊芋', '中熟类型', 130, 15, 28, 50, 80, 20000, 50000, '宜选择疏松深厚土壤，起垄栽培，块根/块茎膨大期保持土壤湿润，忌连作。', 'active'),
  (38, 4, '葛根', '晚熟类型', 140, 15, 28, 50, 80, 20000, 50000, '宜选择疏松深厚土壤，起垄栽培，块根/块茎膨大期保持土壤湿润，忌连作。', 'active'),
  (39, 4, '芭蕉芋', '鲜食品种', 148, 15, 28, 50, 80, 20000, 50000, '宜选择疏松深厚土壤，起垄栽培，块根/块茎膨大期保持土壤湿润，忌连作。', 'active'),
  (40, 4, '竹芋', '加工品种', 158, 15, 28, 50, 80, 20000, 50000, '宜选择疏松深厚土壤，起垄栽培，块根/块茎膨大期保持土壤湿润，忌连作。', 'active');

-- 5. 油料作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (41, 5, '油菜', '秦优10号', 220, 10, 25, 55, 80, 30000, 60000, '半冬性品种，适期播种，蕾薹期和花期需水较多，注意清沟排水。', 'active'),
  (42, 5, '花生', '豫花22号', 130, 22, 32, 55, 80, 30000, 60000, '喜温，宜沙壤土或壤土，起垄栽培，花针入土期保持湿润，注意轮作。', 'active'),
  (43, 5, '向日葵', '油葵', 110, 18, 30, 45, 70, 30000, 60000, '喜光耐旱，怕涝，适期播种，现蕾期追肥浇水，注意辅助授粉。', 'active'),
  (44, 5, '芝麻', '白芝麻', 90, 20, 32, 50, 75, 30000, 60000, '喜温喜光，怕涝，选排灌方便的地块，适期早播，及时间苗定苗。', 'active'),
  (45, 5, '油用亚麻', '地方品种', 90, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (46, 5, '红花', '早熟类型', 97, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (47, 5, '紫苏', '中熟类型', 104, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (48, 5, '蓖麻', '晚熟类型', 112, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (49, 5, '油茶', '鲜食品种', 119, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (50, 5, '油棕', '加工品种', 126, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active');

-- 6. 糖料作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (51, 6, '甘蔗', '桂糖42号', 300, 20, 35, 60, 85, 30000, 60000, '喜高温高湿，需深耕并重施有机肥，生长期保持土壤湿润，适时培土防倒伏。', 'active'),
  (52, 6, '甜菜', '糖用甜菜', 160, 10, 25, 55, 80, 25000, 50000, '喜冷凉，选疏松肥沃、排水良好的土壤，及时间苗定苗，控制氮肥用量。', 'active'),
  (53, 6, '甜高粱', '甜高粱', 130, 18, 32, 50, 75, 30000, 60000, '喜温耐旱，生物量大，适期播种，合理密植，后期注意防倒伏。', 'active'),
  (54, 6, '甜叶菊', '甜叶菊', 150, 15, 28, 55, 80, 25000, 50000, '喜温湿润，可扦插或育苗移栽，缓苗期保持湿润，采收前适当控水控氮。', 'active'),
  (55, 6, '糖棕', '地方品种', 135, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (56, 6, '糖槭', '早熟类型', 146, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (57, 6, '罗汉果', '中熟类型', 157, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (58, 6, '甜茶', '晚熟类型', 167, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (59, 6, '甘草', '鲜食品种', 178, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (60, 6, '菊苣', '加工品种', 189, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 7. 纤维作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (61, 7, '棉花', '陆地棉', 160, 20, 32, 50, 75, 30000, 60000, '喜温喜光，适期播种，合理密植，花铃期保持水分，注意整枝和病虫监测。', 'active'),
  (62, 7, '苎麻', '青壳麻', 210, 18, 30, 60, 85, 25000, 50000, '多年生，喜温暖湿润，一年可多次收割，冬季培土施肥，麻园忌积水。', 'active'),
  (63, 7, '亚麻（纤维用）', '纤维用亚麻', 100, 10, 22, 55, 80, 25000, 50000, '喜凉爽湿润，生育期短，适期早播，密度均匀，注意排水。', 'active'),
  (64, 7, '黄麻', '长果黄麻', 140, 22, 32, 65, 90, 25000, 50000, '喜高温多湿，选水肥充足地块，适期播种，及时间苗定苗，及时收获。', 'active'),
  (65, 7, '大麻', '地方品种', 120, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (66, 7, '红麻', '早熟类型', 130, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (67, 7, '青麻', '中熟类型', 139, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (68, 7, '蕉麻', '晚熟类型', 149, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (69, 7, '剑麻', '鲜食品种', 158, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (70, 7, '酒椰', '加工品种', 168, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 8. 绿肥与覆盖作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (71, 8, '紫云英', '紫云英', 180, 10, 22, 60, 85, 20000, 50000, '越年生绿肥，喜湿润，可稻田套播或旱地条播，盛花期翻压还田。', 'active'),
  (72, 8, '毛叶苕子', '毛叶苕子', 170, 8, 22, 50, 80, 25000, 50000, '耐寒耐旱，秋播或春播，可与主栽作物套作，初花期翻压。', 'active'),
  (73, 8, '田菁', '田菁', 110, 20, 32, 55, 85, 30000, 60000, '喜温耐盐碱，适期春播或夏播，生长期耐旱，注意适期翻压。', 'active'),
  (74, 8, '白三叶', '白三叶', 120, 10, 25, 55, 80, 20000, 45000, '多年生匍匐草本，耐践踏，宜湿润且排水良好的地块，保持适度刈割。', 'active'),
  (75, 8, '红三叶', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (76, 8, '草木樨', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (77, 8, '沙打旺', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (78, 8, '柽麻', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (79, 8, '箭筈豌豆', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (80, 8, '猪屎豆', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 9. 饲料牧草（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (81, 9, '紫花苜蓿', '紫花苜蓿', 120, 12, 28, 45, 75, 30000, 60000, '多年生，喜光耐旱，怕涝，播前精细整地，现蕾至初花期刈割。', 'active'),
  (82, 9, '黑麦草', '多年生黑麦草', 100, 10, 25, 55, 80, 25000, 50000, '多年生，喜凉爽湿润，适期秋播或春播，保持土壤湿润，及时刈割。', 'active'),
  (83, 9, '苏丹草', '苏丹草', 110, 20, 32, 45, 75, 30000, 60000, '一年生，喜温耐旱，适期春播，分蘖期追肥，抽穗前刈割。', 'active'),
  (84, 9, '皇竹草', '皇竹草', 120, 18, 35, 55, 85, 30000, 60000, '多年生，喜高温高湿，需充足水肥，分蘖力强，适期多次刈割。', 'active'),
  (85, 9, '象草', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (86, 9, '狼尾草', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (87, 9, '羊草', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (88, 9, '披碱草', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (89, 9, '老芒麦', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (90, 9, '牛鞭草', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 10. 叶菜类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (91, 10, '小白菜', '青梗小白菜', 35, 15, 25, 60, 85, 15000, 30000, '速生叶菜，喜冷凉，可周年播种，保持土壤湿润，及时间苗和防虫。', 'active'),
  (92, 10, '菠菜', '冬菠菜', 45, 10, 22, 55, 80, 15000, 30000, '耐寒，喜凉爽，春秋播种，保持土壤湿润，避免高温和长日照抽薹。', 'active'),
  (93, 10, '生菜', '奶油生菜', 60, 12, 24, 60, 85, 15000, 30000, '喜冷凉，忌高温，可育苗移栽，保持土壤湿润，结球期适当控水。', 'active'),
  (94, 10, '芹菜', '西芹', 90, 12, 25, 60, 85, 15000, 30000, '喜冷凉湿润，需充足水分，及时间苗，高温季节注意遮阴。', 'active'),
  (95, 10, '苋菜', '地方品种', 38, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (96, 10, '蕹菜', '早熟类型', 40, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (97, 10, '茼蒿', '中熟类型', 44, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (98, 10, '芥蓝', '晚熟类型', 46, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (99, 10, '菜心', '鲜食品种', 50, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (100, 10, '木耳菜', '加工品种', 52, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 11. 结球叶菜类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (101, 11, '大白菜', '秋播大白菜', 90, 10, 25, 55, 80, 20000, 40000, '半耐寒，莲座期和结球期需水肥充足，合理密植，注意防软腐病和菜青虫。', 'active'),
  (102, 11, '结球甘蓝', '中甘11号', 95, 10, 25, 60, 85, 20000, 40000, '喜冷凉，结球期保持土壤湿润，合理密植，注意防虫。', 'active'),
  (103, 11, '结球生菜', '结球生菜', 70, 10, 22, 60, 80, 15000, 30000, '喜凉爽，忌高温长日照，育苗移栽，结球期适当控水防裂球。', 'active'),
  (104, 11, '羽衣甘蓝', '羽衣甘蓝', 80, 10, 24, 55, 80, 20000, 40000, '较耐寒，可多次采摘嫩叶，保持土壤湿润，注意防治菜青虫。', 'active'),
  (105, 11, '紫甘蓝', '地方品种', 60, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (106, 11, '抱子甘蓝', '早熟类型', 65, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (107, 11, '花椰菜', '中熟类型', 70, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (108, 11, '西兰花', '晚熟类型', 74, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (109, 11, '球茎甘蓝', '鲜食品种', 79, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (110, 11, '皱叶甘蓝', '加工品种', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 12. 根菜类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (111, 12, '萝卜', '白萝卜', 70, 15, 25, 55, 80, 20000, 40000, '半耐寒，忌高温，选疏松深厚土壤，肉质根膨大期保持土壤湿润。', 'active'),
  (112, 12, '胡萝卜', '红皮胡萝卜', 110, 15, 25, 55, 80, 20000, 40000, '喜冷凉，需疏松深厚土壤，及时间苗，肉质根膨大期均匀供水防裂。', 'active'),
  (113, 12, '根用芥菜', '根用芥菜', 90, 10, 22, 55, 80, 20000, 40000, '半耐寒，选疏松土壤，肉质根膨大期追肥，注意排水。', 'active'),
  (114, 12, '辣根', '辣根', 240, 10, 22, 55, 80, 20000, 40000, '多年生，喜冷凉，根茎繁殖，需深耕土壤，避免连作。', 'active'),
  (115, 12, '牛蒡', '地方品种', 68, 15, 28, 55, 80, 20000, 40000, '选择疏松深厚土壤，及时间苗定苗，肉质根膨大期均匀供水。', 'active'),
  (116, 12, '芜菁', '早熟类型', 73, 15, 28, 55, 80, 20000, 40000, '选择疏松深厚土壤，及时间苗定苗，肉质根膨大期均匀供水。', 'active'),
  (117, 12, '根芹', '中熟类型', 78, 15, 28, 55, 80, 20000, 40000, '选择疏松深厚土壤，及时间苗定苗，肉质根膨大期均匀供水。', 'active'),
  (118, 12, '甜菜根', '晚熟类型', 84, 15, 28, 55, 80, 20000, 40000, '选择疏松深厚土壤，及时间苗定苗，肉质根膨大期均匀供水。', 'active'),
  (119, 12, '欧防风', '鲜食品种', 89, 15, 28, 55, 80, 20000, 40000, '选择疏松深厚土壤，及时间苗定苗，肉质根膨大期均匀供水。', 'active'),
  (120, 12, '山葵', '加工品种', 94, 15, 28, 55, 80, 20000, 40000, '选择疏松深厚土壤，及时间苗定苗，肉质根膨大期均匀供水。', 'active');

-- 13. 茄果类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (121, 13, '番茄', '粉果番茄', 110, 18, 30, 55, 80, 30000, 60000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，及时整枝疏果。', 'active'),
  (122, 13, '茄子', '紫长茄', 100, 20, 32, 55, 80, 30000, 60000, '喜温，需充足光照和肥水，门茄坐果后追肥，注意整枝和防虫。', 'active'),
  (123, 13, '辣椒', '朝天椒', 110, 20, 32, 55, 80, 30000, 60000, '喜温热，耐旱怕涝，起垄栽培，开花坐果期保持水肥，注意防虫。', 'active'),
  (124, 13, '甜椒', '彩椒', 100, 18, 30, 55, 80, 30000, 60000, '喜温喜光，适宜保护地栽培，避免高温和强光直射，注意整枝。', 'active'),
  (125, 13, '酸浆', '地方品种', 75, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (126, 13, '香瓜茄', '早熟类型', 81, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (127, 13, '树番茄', '中熟类型', 87, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (128, 13, '樱桃番茄', '晚熟类型', 93, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (129, 13, '小米辣', '鲜食品种', 99, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (130, 13, '灯笼果', '加工品种', 105, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active');

-- 14. 瓜类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (131, 14, '黄瓜', '津优35号', 90, 20, 32, 60, 85, 25000, 50000, '喜温湿，需吊蔓或搭架，结果期勤浇水追肥，注意通风降湿。', 'active'),
  (132, 14, '西瓜', '京欣1号', 90, 22, 35, 50, 75, 30000, 60000, '喜高温干燥，宜沙壤土，需整枝压蔓，坐果后控制浇水，避免裂果。', 'active'),
  (133, 14, '甜瓜', '网纹甜瓜', 80, 22, 35, 55, 80, 30000, 60000, '喜温喜光，怕涝，适宜沙壤土，单蔓或双蔓整枝，坐果后适当控水。', 'active'),
  (134, 14, '南瓜', '贝贝南瓜', 95, 20, 32, 55, 80, 30000, 60000, '喜温，适应性强，蔓生需留足空间，坐果后追施钾肥。', 'active'),
  (135, 14, '丝瓜', '地方品种', 68, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (136, 14, '苦瓜', '早熟类型', 73, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (137, 14, '冬瓜', '中熟类型', 78, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (138, 14, '瓠瓜', '晚熟类型', 84, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (139, 14, '佛手瓜', '鲜食品种', 89, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active'),
  (140, 14, '蛇瓜', '加工品种', 94, 18, 32, 55, 85, 25000, 50000, '喜温喜光，需支架或吊蔓，开花坐果期保持水肥均衡，注意整枝疏果。', 'active');

-- 15. 豆类蔬菜（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (141, 15, '菜豆', '架豆', 80, 18, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active'),
  (142, 15, '豇豆', '长豇豆', 85, 20, 32, 55, 80, 25000, 50000, '喜温耐热，需搭架，结荚期水肥充足，及时采收。', 'active'),
  (143, 15, '扁豆', '紫扁豆', 120, 18, 30, 55, 80, 25000, 50000, '喜温，蔓生需支架，耐旱怕涝，注意引蔓上架。', 'active'),
  (144, 15, '四棱豆', '四棱豆', 150, 22, 35, 60, 85, 25000, 50000, '喜高温多湿，需搭架，生育期长，花期保持水分，及时采收嫩荚。', 'active'),
  (145, 15, '荷兰豆', '地方品种', 68, 15, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active'),
  (146, 15, '甜豆', '早熟类型', 73, 15, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active'),
  (147, 15, '刀豆', '中熟类型', 78, 15, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active'),
  (148, 15, '龙爪豆', '晚熟类型', 84, 15, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active'),
  (149, 15, '翼豆', '鲜食品种', 89, 15, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active'),
  (150, 15, '菜用蚕豆', '加工品种', 94, 15, 30, 55, 80, 25000, 50000, '喜温，需搭架，忌连作，花期保持土壤湿润，及时采收嫩荚。', 'active');

-- 16. 葱蒜类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (151, 16, '大葱', '章丘大葱', 150, 15, 28, 50, 75, 25000, 50000, '耐寒喜凉，需培土软化，生长前期适度控水，后期保持湿润。', 'active'),
  (152, 16, '洋葱', '黄皮洋葱', 130, 15, 26, 50, 75, 25000, 50000, '喜冷凉，鳞茎膨大期需充足光照，控氮增钾，注意排水。', 'active'),
  (153, 16, '大蒜', '紫皮大蒜', 210, 12, 25, 50, 75, 25000, 50000, '秋播为主，需经低温春化，鳞茎膨大期保持湿润，采收前适当控水。', 'active'),
  (154, 16, '韭菜', '宽叶韭菜', 120, 12, 26, 55, 80, 20000, 40000, '多年生，可多次收割，保持土壤湿润，每次收割后追肥。', 'active'),
  (155, 16, '韭葱', '地方品种', 105, 12, 28, 50, 80, 20000, 45000, '选择疏松肥沃、排水良好的土壤，适期播种或定植，鳞茎膨大期保持水分。', 'active'),
  (156, 16, '细香葱', '早熟类型', 113, 12, 28, 50, 80, 20000, 45000, '选择疏松肥沃、排水良好的土壤，适期播种或定植，鳞茎膨大期保持水分。', 'active'),
  (157, 16, '小葱', '中熟类型', 122, 12, 28, 50, 80, 20000, 45000, '选择疏松肥沃、排水良好的土壤，适期播种或定植，鳞茎膨大期保持水分。', 'active'),
  (158, 16, '分葱', '晚熟类型', 130, 12, 28, 50, 80, 20000, 45000, '选择疏松肥沃、排水良好的土壤，适期播种或定植，鳞茎膨大期保持水分。', 'active'),
  (159, 16, '藠头', '鲜食品种', 139, 12, 28, 50, 80, 20000, 45000, '选择疏松肥沃、排水良好的土壤，适期播种或定植，鳞茎膨大期保持水分。', 'active'),
  (160, 16, '熊葱', '加工品种', 147, 12, 28, 50, 80, 20000, 45000, '选择疏松肥沃、排水良好的土壤，适期播种或定植，鳞茎膨大期保持水分。', 'active');

-- 17. 食用菌类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (161, 17, '香菇', '香菇808', 120, 15, 28, 75, 95, 200, 1000, '木屑菌包栽培，发菌期避光，出菇期加强通风、温差刺激和湿度管理。', 'active'),
  (162, 17, '平菇', '平菇', 60, 15, 28, 75, 95, 200, 1000, '熟料袋栽，发菌期控光，出菇期保持高湿和通风，分批采收。', 'active'),
  (163, 17, '金针菇', '白色金针菇', 60, 10, 22, 75, 95, 200, 1000, '瓶栽或袋栽，发菌后低温催蕾，需遮光和控湿。', 'active'),
  (164, 17, '黑木耳', '黑木耳', 90, 15, 28, 80, 95, 200, 1000, '木屑袋栽，发菌期避光，出耳期加强通风和散射光，干湿交替管理。', 'active'),
  (165, 17, '杏鲍菇', '地方品种', 68, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (166, 17, '茶树菇', '早熟类型', 73, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (167, 17, '猴头菇', '中熟类型', 78, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (168, 17, '鸡腿菇', '晚熟类型', 84, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (169, 17, '白灵菇', '鲜食品种', 89, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (170, 17, '羊肚菌', '加工品种', 94, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active');

-- 18. 水生蔬菜（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (171, 18, '莲藕', '鄂莲5号', 150, 20, 32, 75, 95, 25000, 50000, '水田或浅塘栽培，水位先浅后深，后期保持浅水，施足有机肥。', 'active'),
  (172, 18, '茭白', '双季茭白', 140, 18, 30, 75, 95, 25000, 50000, '浅水栽培，水位相对稳定，分期追肥，注意防黑粉病和虫害。', 'active'),
  (173, 18, '菱角', '红菱', 120, 20, 32, 75, 95, 25000, 50000, '水面或浅水栽培，保持水位和养分，及时采摘成熟果实。', 'active'),
  (174, 18, '荸荠', '广西马蹄', 150, 20, 30, 75, 95, 25000, 50000, '水田栽培，前期浅水、后期湿润，球茎膨大期保持土壤湿润。', 'active'),
  (175, 18, '水芹', '地方品种', 112, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (176, 18, '豆瓣菜', '早熟类型', 122, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (177, 18, '莼菜', '中熟类型', 130, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (178, 18, '蒲菜', '晚熟类型', 140, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (179, 18, '水芋', '鲜食品种', 148, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (180, 18, '慈姑', '加工品种', 158, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active');

-- 19. 芽苗菜类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (181, 19, '绿豆芽', '绿豆', 6, 20, 30, 70, 90, 100, 500, '清水浸泡后控温保湿催芽，全程遮光，定时淋水，防止积水烂根。', 'active'),
  (182, 19, '黄豆芽', '黄豆', 7, 20, 30, 70, 90, 100, 500, '精选饱满豆粒，浸泡后避光催芽，定期淋水，保持通风。', 'active'),
  (183, 19, '豌豆苗', '豌豆', 12, 15, 25, 65, 85, 5000, 15000, '浅盘或基质栽培，前期遮光，苗期逐步见光，保持湿度。', 'active'),
  (184, 19, '萝卜苗', '萝卜', 10, 18, 25, 65, 85, 5000, 15000, '种子催芽后浅盘栽培，遮光至出苗，保持基质湿润。', 'active'),
  (185, 19, '荞麦苗', '地方品种', 8, 18, 30, 70, 90, 100, 5000, '精选种子，控温保湿催芽，全程遮光或弱光，定时淋水，防积水。', 'active'),
  (186, 19, '葵花苗', '早熟类型', 8, 18, 30, 70, 90, 100, 5000, '精选种子，控温保湿催芽，全程遮光或弱光，定时淋水，防积水。', 'active'),
  (187, 19, '香椿苗', '中熟类型', 9, 18, 30, 70, 90, 100, 5000, '精选种子，控温保湿催芽，全程遮光或弱光，定时淋水，防积水。', 'active'),
  (188, 19, '花生芽', '晚熟类型', 9, 18, 30, 70, 90, 100, 5000, '精选种子，控温保湿催芽，全程遮光或弱光，定时淋水，防积水。', 'active'),
  (189, 19, '黑豆苗', '鲜食品种', 10, 18, 30, 70, 90, 100, 5000, '精选种子，控温保湿催芽，全程遮光或弱光，定时淋水，防积水。', 'active'),
  (190, 19, '小麦苗', '加工品种', 10, 18, 30, 70, 90, 100, 5000, '精选种子，控温保湿催芽，全程遮光或弱光，定时淋水，防积水。', 'active');

-- 20. 仁果类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (191, 20, '苹果', '红富士', 1460, 8, 28, 50, 75, 30000, 60000, '温带落叶果树，需冷量，喜光，栽植嫁接苗，重视整形修剪和疏花疏果。', 'active'),
  (192, 20, '梨', '黄冠梨', 1095, 10, 28, 50, 75, 30000, 60000, '喜光喜湿润，需配置授粉树，合理修剪，果实发育期保持水分均衡。', 'active'),
  (193, 20, '山楂', '大金星', 1095, 10, 28, 50, 75, 30000, 60000, '耐寒耐旱，喜光，适应性强，注意整形修剪和花后肥水。', 'active'),
  (194, 20, '枇杷', '白沙枇杷', 1095, 15, 30, 60, 85, 25000, 50000, '常绿小乔木，喜温暖湿润，怕霜冻，适当疏花疏果，雨季防积水。', 'active'),
  (195, 20, '沙果', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (196, 20, '海棠果', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (197, 20, '榅桲', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (198, 20, '西洋梨', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (199, 20, '南果梨', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (200, 20, '库尔勒香梨', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 21. 核果类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (201, 21, '桃', '湖景蜜露', 1095, 10, 30, 50, 75, 30000, 60000, '喜光，需冷量，适栽于疏松土壤，重视夏季修剪和疏果，忌积水。', 'active'),
  (202, 21, '李', '三华李', 1095, 10, 30, 55, 80, 30000, 60000, '喜温湿，需配置授粉树，合理修剪，果实膨大期保持土壤湿润。', 'active'),
  (203, 21, '杏', '金太阳', 1095, 8, 28, 45, 75, 30000, 60000, '耐旱喜光，怕涝，花期防霜冻，适宜排水良好的壤土。', 'active'),
  (204, 21, '樱桃', '美早', 1460, 8, 26, 50, 75, 30000, 60000, '喜光，需冷量，怕涝，需配置授粉树，果实发育期防裂果。', 'active'),
  (205, 21, '油桃', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (206, 21, '黄桃', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (207, 21, '蟠桃', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (208, 21, '梅', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (209, 21, '西梅', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (210, 21, '杏李', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 22. 浆果与小浆果（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (211, 22, '葡萄', '阳光玫瑰', 730, 12, 32, 50, 75, 30000, 60000, '需搭架，喜光，冬季修剪，花后疏果套袋，控制灌水以提高品质。', 'active'),
  (212, 22, '草莓', '红颜', 180, 12, 26, 55, 80, 20000, 40000, '喜冷凉，需高垄栽培，果实发育期保持湿润，注意通风防灰霉病。', 'active'),
  (213, 22, '蓝莓', '蓝丰', 1095, 12, 28, 55, 80, 30000, 60000, '喜酸性土壤，需冷量，浅根怕涝，覆盖保墒，合理修剪。', 'active'),
  (214, 22, '树莓', '红树莓', 730, 12, 28, 55, 80, 25000, 50000, '喜冷凉，需支架，忌积水，二年生枝结果后及时剪除。', 'active'),
  (215, 22, '黑莓', '地方品种', 548, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (216, 22, '醋栗', '早熟类型', 591, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (217, 22, '鹅莓', '中熟类型', 635, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (218, 22, '沙棘', '晚熟类型', 679, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (219, 22, '越橘', '鲜食品种', 723, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (220, 22, '枸杞', '加工品种', 766, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active');

-- 23. 柑橘类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (221, 23, '柑橘', '温州蜜柑', 1095, 15, 32, 60, 85, 30000, 60000, '喜温暖湿润，怕冻，适宜微酸性土壤，控氮增钾，注意疏果。', 'active'),
  (222, 23, '橙', '纽荷尔脐橙', 1460, 15, 32, 60, 85, 30000, 60000, '喜光喜温，适宜排灌良好的红壤或壤土，花期和膨果期注意水分均衡。', 'active'),
  (223, 23, '柚', '琯溪蜜柚', 1460, 15, 32, 60, 85, 30000, 60000, '喜温暖湿润，需控制树势，疏花疏果，避免果园积水。', 'active'),
  (224, 23, '柠檬', '尤力克', 1095, 15, 32, 60, 85, 30000, 60000, '喜温暖，怕霜冻，需充足光照，果实生长期保持水肥稳定。', 'active'),
  (225, 23, '葡萄柚', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (226, 23, '青柠', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (227, 23, '佛手柑', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (228, 23, '酸橙', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (229, 23, '金柑', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (230, 23, '香橼', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 24. 热带亚热带水果（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (231, 24, '香蕉', '巴西蕉', 330, 20, 35, 65, 90, 30000, 60000, '喜高温高湿，需防风，选背风向阳地块，保持土壤湿润。', 'active'),
  (232, 24, '芒果', '台农1号', 1095, 20, 35, 55, 85, 30000, 60000, '喜热耐旱，怕霜冻，花期控水，果实发育期保持水分，需修剪整形。', 'active'),
  (233, 24, '菠萝', '巴厘菠萝', 540, 20, 35, 60, 85, 30000, 60000, '喜暖耐旱，适宜酸性沙壤土，需充足光照，注意轮作和防寒。', 'active'),
  (234, 24, '荔枝', '桂味', 1460, 18, 35, 60, 85, 30000, 60000, '喜暖湿，怕霜冻，需冷凉干燥条件诱导花芽，结果期防裂果。', 'active'),
  (235, 24, '龙眼', '地方品种', 548, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (236, 24, '杨桃', '早熟类型', 591, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (237, 24, '番石榴', '中熟类型', 635, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (238, 24, '莲雾', '晚熟类型', 679, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (239, 24, '百香果', '鲜食品种', 723, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (240, 24, '木瓜', '加工品种', 766, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 25. 坚果类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (241, 25, '核桃', '香玲', 1460, 10, 30, 50, 75, 30000, 60000, '喜光，深根性，需深厚土壤，注意防涝，合理修剪和疏果。', 'active'),
  (242, 25, '板栗', '燕山早丰', 1460, 10, 30, 55, 80, 30000, 60000, '喜光耐旱，忌积水，需配置授粉树，保持土壤排水良好。', 'active'),
  (243, 25, '巴旦木', '薄壳巴旦木', 1095, 12, 32, 40, 70, 30000, 60000, '耐旱喜光，怕涝，需配置授粉树，幼树整形，成熟期防鸟害。', 'active'),
  (244, 25, '榛子', '平欧杂种榛', 1095, 8, 28, 50, 75, 30000, 60000, '喜光耐寒，需配置授粉树，萌蘖力强，注意除萌和整形。', 'active'),
  (245, 25, '开心果', '地方品种', 1095, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (246, 25, '夏威夷果', '早熟类型', 1183, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (247, 25, '碧根果', '中熟类型', 1270, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (248, 25, '松子', '晚熟类型', 1358, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (249, 25, '榧子', '鲜食品种', 1445, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (250, 25, '杏仁', '加工品种', 1533, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 26. 特色水果（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (251, 26, '柿', '次郎甜柿', 1095, 10, 30, 50, 75, 30000, 60000, '喜光，深根性，怕涝，多采用嫁接繁殖，注意疏果和防柿蒂虫。', 'active'),
  (252, 26, '猕猴桃', '徐香', 1095, 12, 28, 60, 85, 25000, 50000, '需搭建棚架，配置雌雄株，喜湿润怕涝，果实膨大期保持水肥。', 'active'),
  (253, 26, '石榴', '突尼斯软籽', 1095, 15, 32, 45, 75, 30000, 60000, '喜光耐旱，怕涝，需充足光照，适当疏花疏果，冬季注意防寒。', 'active'),
  (254, 26, '火龙果', '红心火龙果', 730, 20, 35, 55, 85, 30000, 60000, '仙人掌科，需支柱栽培，耐旱怕涝，花期夜间管理，注意防寒。', 'active'),
  (255, 26, '桑葚', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (256, 26, '无花果', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (257, 26, '酸枣', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (258, 26, '沙枣', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (259, 26, '杨梅', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (260, 26, '余甘子', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 27. 药用植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (261, 27, '人参', '园参', 1825, 10, 25, 60, 85, 8000, 20000, '喜冷凉阴湿，需遮阴栽培，忌连作，土壤疏松肥沃，注意控水防烂根。', 'active'),
  (262, 27, '三七', '三七', 1095, 15, 28, 60, 85, 8000, 20000, '喜温暖阴湿，需遮阴栽培，忌强光直射，保持土壤湿润但不积水。', 'active'),
  (263, 27, '黄芪', '蒙古黄芪', 730, 10, 28, 45, 75, 30000, 60000, '喜光耐旱，深根性，选土层深厚、排水良好的沙壤土，忌连作。', 'active'),
  (264, 27, '当归', '岷归', 730, 10, 25, 55, 80, 20000, 40000, '喜冷凉湿润，育苗移栽，怕高温强光，保持土壤湿润，注意排水。', 'active'),
  (265, 27, '党参', '地方品种', 548, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (266, 27, '西洋参', '早熟类型', 591, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (267, 27, '丹参', '中熟类型', 635, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (268, 27, '白术', '晚熟类型', 679, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (269, 27, '茯苓', '鲜食品种', 723, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (270, 27, '川芎', '加工品种', 766, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 28. 香辛料作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (271, 28, '花椒', '大红袍', 1095, 12, 30, 45, 75, 30000, 60000, '喜光耐旱，怕涝，需修剪整形，花期防霜冻，及时采摘。', 'active'),
  (272, 28, '八角', '八角', 2190, 18, 32, 60, 85, 20000, 50000, '喜温暖湿润，幼树需遮阴，适宜深厚酸性土壤，成年树喜光。', 'active'),
  (273, 28, '胡椒', '黑胡椒', 1095, 20, 32, 65, 90, 20000, 45000, '攀援藤本，需支柱，喜高温高湿，忌积水，及时修剪。', 'active'),
  (274, 28, '肉桂', '肉桂', 2190, 18, 32, 65, 90, 20000, 45000, '喜温暖湿润，幼树需遮阴，成年树喜光，宜排水良好的酸性土壤。', 'active'),
  (275, 28, '丁香', '地方品种', 90, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (276, 28, '肉豆蔻', '早熟类型', 97, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (277, 28, '荜茇', '中熟类型', 104, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (278, 28, '草果', '晚熟类型', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (279, 28, '小茴香', '鲜食品种', 119, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (280, 28, '砂仁', '加工品种', 126, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 29. 香草类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (281, 29, '罗勒', '甜罗勒', 70, 18, 30, 55, 80, 20000, 40000, '喜温喜光，可播种或扦插繁殖，及时摘心促分枝，保持土壤湿润。', 'active'),
  (282, 29, '薄荷', '留兰香', 90, 15, 28, 55, 80, 20000, 40000, '多年生，可用匍匐茎繁殖，喜湿润耐寒，定期刈割。', 'active'),
  (283, 29, '迷迭香', '迷迭香', 120, 15, 28, 45, 75, 30000, 60000, '喜光耐旱，怕涝，需排水良好的中性至微碱性土壤，适当修剪。', 'active'),
  (284, 29, '百里香', '百里香', 120, 12, 26, 45, 75, 25000, 50000, '喜光耐旱，怕湿涝，需疏松排水土壤，及时采摘嫩枝。', 'active'),
  (285, 29, '薰衣草', '地方品种', 68, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (286, 29, '香茅', '早熟类型', 73, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (287, 29, '龙蒿', '中熟类型', 78, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (288, 29, '鼠尾草', '晚熟类型', 84, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (289, 29, '牛至', '鲜食品种', 89, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (290, 29, '马郁兰', '加工品种', 94, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active');

-- 30. 茶与饮料作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (291, 30, '茶树', '福鼎大白茶', 1095, 15, 30, 60, 85, 15000, 40000, '多年生常绿灌木，喜温暖湿润和漫射光，需酸性土壤，定期修剪和采摘。', 'active'),
  (292, 30, '咖啡', '阿拉比卡', 1095, 18, 32, 60, 85, 20000, 40000, '多年生灌木或小乔木，喜温暖，幼树需遮阴，忌霜冻和积水。', 'active'),
  (293, 30, '可可', '克里奥罗', 1460, 20, 32, 65, 90, 15000, 35000, '喜高温多湿，幼树需遮阴，需深厚且排水良好的土壤，注意防风。', 'active'),
  (294, 30, '啤酒花', '青岛大花', 120, 15, 28, 55, 80, 30000, 60000, '多年生攀援植物，需搭架引蔓，喜光，宜肥沃疏松土壤，注意排水。', 'active'),
  (295, 30, '茉莉', '地方品种', 274, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (296, 30, '桂花', '早熟类型', 296, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (297, 30, '玫瑰', '中熟类型', 318, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (298, 30, '马黛茶', '晚熟类型', 339, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (299, 30, '菊花', '鲜食品种', 361, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (300, 30, '桑叶', '加工品种', 383, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active');

-- 31. 野生果树（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (301, 31, '山葡萄', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (302, 31, '山桃', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (303, 31, '山杏', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (304, 31, '野山楂', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (305, 31, '山梨', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (306, 31, '软枣猕猴桃', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (307, 31, '狗枣猕猴桃', '抗逆类型', 1215, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (308, 31, '葛枣猕猴桃', '耐贮类型', 1281, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (309, 31, '刺梨', '高产类型', 1347, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (310, 31, '酸梅', '优质类型', 1413, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 32. 热带果树（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (311, 32, '榴莲', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (312, 32, '山竹', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (313, 32, '红毛丹', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (314, 32, '蛇皮果', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (315, 32, '面包果', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (316, 32, '波罗蜜', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (317, 32, '椰子', '抗逆类型', 1215, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (318, 32, '牛油果', '耐贮类型', 1281, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (319, 32, '椰枣', '高产类型', 1347, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (320, 32, '人心果', '优质类型', 1413, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 33. 亚热带果树（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (321, 33, '黄皮', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (322, 33, '橄榄', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (323, 33, '乌榄', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (324, 33, '毛叶枣', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (325, 33, '释迦', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (326, 33, '番荔枝', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (327, 33, '刺果番荔枝', '抗逆类型', 1215, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (328, 33, '蛋黄果', '耐贮类型', 1281, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (329, 33, '星苹果', '高产类型', 1347, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (330, 33, '费约果', '优质类型', 1413, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 34. 温带果树（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (331, 34, '酸樱桃', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (332, 34, '毛樱桃', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (333, 34, '欧李', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (334, 34, '钙果', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (335, 34, '秋子梨', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (336, 34, '白梨', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (337, 34, '砂梨', '抗逆类型', 1215, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (338, 34, '新疆梨', '耐贮类型', 1281, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (339, 34, '杜梨', '高产类型', 1347, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (340, 34, '豆梨', '优质类型', 1413, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 35. 常绿果树（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (341, 35, '嘉宝果', '地方品种', 821, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (342, 35, '神秘果', '早熟类型', 887, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (343, 35, '巴西樱桃', '中熟类型', 953, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (344, 35, '太平洋榅桲', '晚熟类型', 1018, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (345, 35, '斐济果', '鲜食品种', 1084, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (346, 35, '山陀儿', '加工品种', 1150, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (347, 35, '罗望子', '抗逆类型', 1215, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (348, 35, '毛柿', '耐贮类型', 1281, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (349, 35, '印度枣', '高产类型', 1347, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (350, 35, '台湾青枣', '优质类型', 1413, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 36. 野生浆果（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (351, 36, '蓝靛果', '地方品种', 548, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (352, 36, '黑加仑', '早熟类型', 591, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (353, 36, '红醋栗', '中熟类型', 635, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (354, 36, '白醋栗', '晚熟类型', 679, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (355, 36, '云莓', '鲜食品种', 723, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (356, 36, '红豆越橘', '加工品种', 766, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (357, 36, '笃斯越橘', '抗逆类型', 810, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (358, 36, '唐棣', '耐贮类型', 854, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (359, 36, '北极莓', '高产类型', 898, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active'),
  (360, 36, '库页悬钩子', '优质类型', 942, 12, 28, 55, 80, 25000, 50000, '多年生小浆果或藤本，需支架或棚架，注意修剪和果实采后管理。', 'active');

-- 37. 野生蔬菜（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (361, 37, '荠菜', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (362, 37, '马齿苋', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (363, 37, '蒲公英', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (364, 37, '灰灰菜', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (365, 37, '苣荬菜', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (366, 37, '刺嫩芽', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (367, 37, '费菜', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (368, 37, '地肤', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (369, 37, '野苋菜', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (370, 37, '猪毛菜', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 38. 食用花类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (371, 38, '黄花菜', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (372, 38, '霸王花', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (373, 38, '洛神花', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (374, 38, '木棉花', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (375, 38, '鸡蛋花', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (376, 38, '夜来香', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (377, 38, '百合花', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (378, 38, '紫荆花', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (379, 38, '月季花', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (380, 38, '芭蕉花', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 39. 木本蔬菜（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (381, 39, '香椿', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (382, 39, '枸杞芽', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (383, 39, '刺五加', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (384, 39, '楤木芽', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (385, 39, '杜仲芽', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (386, 39, '辣木叶', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (387, 39, '榆钱', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (388, 39, '构树穗', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (389, 39, '山苍子叶', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (390, 39, '五加芽', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 40. 竹笋类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (391, 40, '毛竹笋', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (392, 40, '麻竹笋', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (393, 40, '雷竹笋', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (394, 40, '箭竹笋', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (395, 40, '苦竹笋', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (396, 40, '桂竹笋', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (397, 40, '哺鸡竹笋', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (398, 40, '方竹笋', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (399, 40, '水竹笋', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (400, 40, '甜竹笋', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 41. 蕨类蔬菜（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (401, 41, '蕨菜', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (402, 41, '薇菜', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (403, 41, '红毛蕨菜', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (404, 41, '荚果蕨', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (405, 41, '猴腿蕨', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (406, 41, '紫萁', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (407, 41, '水蕨', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (408, 41, '蹄盖蕨', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (409, 41, '凤尾蕨', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (410, 41, '海金沙', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 42. 野生菌类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (411, 42, '松茸', '地方品种', 68, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (412, 42, '牛肝菌', '早熟类型', 73, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (413, 42, '鸡枞', '中熟类型', 78, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (414, 42, '竹荪', '晚熟类型', 84, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (415, 42, '干巴菌', '鲜食品种', 89, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (416, 42, '红菇', '加工品种', 94, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (417, 42, '鸡油菌', '抗逆类型', 100, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (418, 42, '乳菇', '耐贮类型', 105, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (419, 42, '块菌', '高产类型', 111, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (420, 42, '松乳菇', '优质类型', 116, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active');

-- 43. 药用根类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (421, 43, '桔梗', '地方品种', 548, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (422, 43, '地黄', '早熟类型', 591, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (423, 43, '何首乌', '中熟类型', 635, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (424, 43, '柴胡', '晚熟类型', 679, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (425, 43, '紫菀', '鲜食品种', 723, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (426, 43, '防风', '加工品种', 766, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (427, 43, '牛膝', '抗逆类型', 810, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (428, 43, '牡丹', '耐贮类型', 854, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (429, 43, '芍药', '高产类型', 898, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (430, 43, '天花粉', '优质类型', 942, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 44. 药用全草类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (431, 44, '益母草', '地方品种', 548, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (432, 44, '鱼腥草', '早熟类型', 591, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (433, 44, '荆芥', '中熟类型', 635, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (434, 44, '藿香', '晚熟类型', 679, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (435, 44, '穿心莲', '鲜食品种', 723, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (436, 44, '板蓝根', '加工品种', 766, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (437, 44, '半枝莲', '抗逆类型', 810, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (438, 44, '白花蛇舌草', '耐贮类型', 854, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (439, 44, '夏枯草', '高产类型', 898, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (440, 44, '车前草', '优质类型', 942, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 45. 药用花类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (441, 45, '金银花', '地方品种', 548, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (442, 45, '槐花', '早熟类型', 591, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (443, 45, '木槿花', '中熟类型', 635, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (444, 45, '栀子花', '晚熟类型', 679, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (445, 45, '腊梅花', '鲜食品种', 723, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (446, 45, '合欢花', '加工品种', 766, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (447, 45, '厚朴花', '抗逆类型', 810, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (448, 45, '辛夷花', '耐贮类型', 854, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (449, 45, '款冬花', '高产类型', 898, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (450, 45, '旋覆花', '优质类型', 942, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 46. 药用果实种子类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (451, 46, '山茱萸', '地方品种', 548, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (452, 46, '决明子', '早熟类型', 591, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (453, 46, '五味子', '中熟类型', 635, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (454, 46, '连翘', '晚熟类型', 679, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (455, 46, '金樱子', '鲜食品种', 723, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (456, 46, '女贞子', '加工品种', 766, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (457, 46, '马兜铃', '抗逆类型', 810, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (458, 46, '枳壳', '耐贮类型', 854, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (459, 46, '陈皮', '高产类型', 898, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (460, 46, '使君子', '优质类型', 942, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 47. 药用皮类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (461, 47, '杜仲', '地方品种', 548, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (462, 47, '厚朴', '早熟类型', 591, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (463, 47, '黄柏', '中熟类型', 635, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (464, 47, '合欢皮', '晚熟类型', 679, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (465, 47, '秦皮', '鲜食品种', 723, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (466, 47, '地骨皮', '加工品种', 766, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (467, 47, '桑白皮', '抗逆类型', 810, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (468, 47, '苦楝皮', '耐贮类型', 854, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (469, 47, '牡丹皮', '高产类型', 898, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (470, 47, '五加皮', '优质类型', 942, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 48. 药用真菌类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (471, 48, '灵芝', '地方品种', 90, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (472, 48, '冬虫夏草', '早熟类型', 97, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (473, 48, '猪苓', '中熟类型', 104, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (474, 48, '桑黄', '晚熟类型', 112, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (475, 48, '云芝', '鲜食品种', 119, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (476, 48, '马勃', '加工品种', 126, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (477, 48, '蜜环菌', '抗逆类型', 133, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (478, 48, '蛹虫草', '耐贮类型', 140, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (479, 48, '雷丸', '高产类型', 148, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active'),
  (480, 48, '银耳', '优质类型', 155, 15, 28, 75, 95, 200, 1000, '培养基灭菌，控温控湿，注意通风和散射光，分批采收。', 'active');

-- 49. 芳香油植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (481, 49, '白兰', '地方品种', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (482, 49, '柠檬桉', '早熟类型', 122, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (483, 49, '香叶天竺葵', '中熟类型', 130, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (484, 49, '玫瑰木', '晚熟类型', 140, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (485, 49, '檀香', '鲜食品种', 148, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (486, 49, '广藿香', '加工品种', 158, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (487, 49, '依兰', '抗逆类型', 166, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (488, 49, '丁香罗勒', '耐贮类型', 176, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (489, 49, '香紫苏', '高产类型', 184, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (490, 49, '岩兰草', '优质类型', 194, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 50. 香料果实类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (491, 50, '豆蔻', '地方品种', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (492, 50, '红豆蔻', '早熟类型', 122, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (493, 50, '草豆蔻', '中熟类型', 130, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (494, 50, '白豆蔻', '晚熟类型', 140, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (495, 50, '山胡椒', '鲜食品种', 148, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (496, 50, '木姜子', '加工品种', 158, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (497, 50, '荜澄茄', '抗逆类型', 166, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (498, 50, '众香果', '耐贮类型', 176, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (499, 50, '多香果', '高产类型', 184, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (500, 50, '山苍子', '优质类型', 194, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 51. 香料种子类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (501, 51, '芫荽籽', '地方品种', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (502, 51, '孜然', '早熟类型', 122, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (503, 51, '莳萝籽', '中熟类型', 130, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (504, 51, '葛缕子', '晚熟类型', 140, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (505, 51, '葫芦巴', '鲜食品种', 148, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (506, 51, '芹菜籽', '加工品种', 158, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (507, 51, '茴芹', '抗逆类型', 166, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (508, 51, '洋茴香', '耐贮类型', 176, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (509, 51, '黑种草', '高产类型', 184, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (510, 51, '芥菜籽', '优质类型', 194, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 52. 香料树皮类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (511, 52, '阴香', '地方品种', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (512, 52, '香桂', '早熟类型', 122, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (513, 52, '柴桂', '中熟类型', 130, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (514, 52, '锡兰肉桂', '晚熟类型', 140, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (515, 52, '印尼肉桂', '鲜食品种', 148, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (516, 52, '越南肉桂', '加工品种', 158, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (517, 52, '月桂', '抗逆类型', 166, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (518, 52, '香叶', '耐贮类型', 176, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (519, 52, '桂皮', '高产类型', 184, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (520, 52, '乌药', '优质类型', 194, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 53. 香料叶类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (521, 53, '咖喱叶', '地方品种', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (522, 53, '山胡椒叶', '早熟类型', 122, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (523, 53, '木姜子叶', '中熟类型', 130, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (524, 53, '花椒叶', '晚熟类型', 140, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (525, 53, '肉桂叶', '鲜食品种', 148, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (526, 53, '姜叶', '加工品种', 158, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (527, 53, '假蒟叶', '抗逆类型', 166, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (528, 53, '蒌叶', '耐贮类型', 176, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (529, 53, '香樟叶', '高产类型', 184, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (530, 53, '紫苏叶', '优质类型', 194, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 54. 香料根茎类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (531, 54, '姜', '地方品种', 112, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (532, 54, '高良姜', '早熟类型', 122, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (533, 54, '姜黄', '中熟类型', 130, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (534, 54, '山奈', '晚熟类型', 140, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (535, 54, '莪术', '鲜食品种', 148, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (536, 54, '郁金', '加工品种', 158, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (537, 54, '白芷', '抗逆类型', 166, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (538, 54, '木香', '耐贮类型', 176, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (539, 54, '菖蒲', '高产类型', 184, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active'),
  (540, 54, '甘松', '优质类型', 194, 18, 30, 50, 80, 20000, 50000, '喜温暖和充足光照，适期播种或扦插，保持通风，及时采收。', 'active');

-- 55. 木本香草类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (541, 55, '刺山柑', '地方品种', 274, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (542, 55, '杜松', '早熟类型', 296, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (543, 55, '香桃木', '中熟类型', 318, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (544, 55, '蜡梅', '晚熟类型', 339, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (545, 55, '众香树', '鲜食品种', 361, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (546, 55, '柠檬香桃木', '加工品种', 383, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (547, 55, '白千层', '抗逆类型', 405, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (548, 55, '沙针', '耐贮类型', 427, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (549, 55, '香叶树', '高产类型', 449, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (550, 55, '山肉桂', '优质类型', 471, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active');

-- 56. 草本香草类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (551, 56, '洋甘菊', '地方品种', 68, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (552, 56, '香蜂草', '早熟类型', 73, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (553, 56, '猫薄荷', '中熟类型', 78, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (554, 56, '莳萝', '晚熟类型', 84, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (555, 56, '欧芹', '鲜食品种', 89, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (556, 56, '细叶芹', '加工品种', 94, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (557, 56, '香菜', '抗逆类型', 100, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (558, 56, '茴香', '耐贮类型', 105, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (559, 56, '香薷', '高产类型', 111, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active'),
  (560, 56, '缬草', '优质类型', 116, 15, 28, 50, 80, 20000, 45000, '喜光或半阴，选择排水良好的土壤，保持土壤湿润，及时采摘嫩叶。', 'active');

-- 57. 茶用植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (561, 57, '大叶苦丁茶', '地方品种', 274, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (562, 57, '小叶苦丁茶', '早熟类型', 296, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (563, 57, '藤茶', '中熟类型', 318, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (564, 57, '竹叶茶', '晚熟类型', 339, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (565, 57, '柳叶茶', '鲜食品种', 361, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (566, 57, '松针茶', '加工品种', 383, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (567, 57, '柏叶茶', '抗逆类型', 405, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (568, 57, '荷叶茶', '耐贮类型', 427, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (569, 57, '枇杷叶茶', '高产类型', 449, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active'),
  (570, 57, '银杏叶茶', '优质类型', 471, 15, 30, 60, 85, 15000, 45000, '根据植株习性提供适度遮阴或光照，保持土壤湿润，定期修剪和采收。', 'active');

-- 58. 蜜源植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (571, 58, '刺槐', '地方品种', 274, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (572, 58, '荆条', '早熟类型', 296, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (573, 58, '紫椴', '中熟类型', 318, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (574, 58, '白刺花', '晚熟类型', 339, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (575, 58, '鸭脚木', '鲜食品种', 361, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (576, 58, '柃木', '加工品种', 383, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (577, 58, '盐肤木', '抗逆类型', 405, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (578, 58, '椴树', '耐贮类型', 427, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (579, 58, '山乌桕', '高产类型', 449, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active'),
  (580, 58, '野桂花', '优质类型', 471, 15, 30, 50, 80, 20000, 50000, '花期前加强水肥管理，花期避免喷药，注意保护传粉昆虫。', 'active');

-- 59. 天然色素植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (581, 59, '栀子', '地方品种', 274, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (582, 59, '苏木', '早熟类型', 296, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (583, 59, '茜草', '中熟类型', 318, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (584, 59, '紫草', '晚熟类型', 339, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (585, 59, '胭脂树', '鲜食品种', 361, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (586, 59, '万寿菊', '加工品种', 383, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (587, 59, '藏红花', '抗逆类型', 405, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (588, 59, '红曲', '耐贮类型', 427, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (589, 59, '黄栌', '高产类型', 449, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (590, 59, '蓝靛', '优质类型', 471, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 60. 橡胶树脂植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (591, 60, '橡胶树', '地方品种', 274, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (592, 60, '漆树', '早熟类型', 296, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (593, 60, '松树', '中熟类型', 318, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (594, 60, '云杉', '晚熟类型', 339, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (595, 60, '冷杉', '鲜食品种', 361, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (596, 60, '达玛树', '加工品种', 383, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (597, 60, '没药树', '抗逆类型', 405, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (598, 60, '乳香树', '耐贮类型', 427, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (599, 60, '安息香树', '高产类型', 449, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (600, 60, '糖胶树', '优质类型', 471, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 61. 植物源农药（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (601, 61, '除虫菊', '地方品种', 274, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (602, 61, '印楝', '早熟类型', 296, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (603, 61, '鱼藤', '中熟类型', 318, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (604, 61, '苦参', '晚熟类型', 339, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (605, 61, '烟草', '鲜食品种', 361, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (606, 61, '百部', '加工品种', 383, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (607, 61, '苦楝', '抗逆类型', 405, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (608, 61, '雷公藤', '耐贮类型', 427, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (609, 61, '羊角拗', '高产类型', 449, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (610, 61, '毒芹', '优质类型', 471, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 62. 能源植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (611, 62, '麻风树', '地方品种', 274, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (612, 62, '柳枝稷', '早熟类型', 296, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (613, 62, '芒草', '中熟类型', 318, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (614, 62, '王草', '晚熟类型', 339, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (615, 62, '绿玉树', '鲜食品种', 361, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (616, 62, '霍霍巴', '加工品种', 383, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (617, 62, '油桐', '抗逆类型', 405, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (618, 62, '山桐子', '耐贮类型', 427, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (619, 62, '光皮树', '高产类型', 449, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (620, 62, '黄连木', '优质类型', 471, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 63. 水生经济作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (621, 63, '芦苇', '地方品种', 112, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (622, 63, '香蒲', '早熟类型', 122, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (623, 63, '灯心草', '中熟类型', 130, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (624, 63, '水葱', '晚熟类型', 140, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (625, 63, '水烛', '鲜食品种', 148, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (626, 63, '睡莲', '加工品种', 158, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (627, 63, '王莲', '抗逆类型', 166, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (628, 63, '浮萍', '耐贮类型', 176, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (629, 63, '满江红', '高产类型', 184, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (630, 63, '水竹叶', '优质类型', 194, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active');

-- 64. 草本油料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (631, 64, '油莎豆', '地方品种', 112, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (632, 64, '月见草', '早熟类型', 122, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (633, 64, '玻璃苣', '中熟类型', 130, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (634, 64, '亚麻荠', '晚熟类型', 140, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (635, 64, '黑芥', '鲜食品种', 148, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (636, 64, '白芥', '加工品种', 158, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (637, 64, '芝麻菜', '抗逆类型', 166, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (638, 64, '播娘蒿', '耐贮类型', 176, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (639, 64, '沙芥', '高产类型', 184, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (640, 64, '山芥菜', '优质类型', 194, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active');

-- 65. 木本油料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (641, 65, '油橄榄', '地方品种', 548, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (642, 65, '文冠果', '早熟类型', 591, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (643, 65, '油渣果', '中熟类型', 635, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (644, 65, '油瓜', '晚熟类型', 679, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (645, 65, '元宝枫', '鲜食品种', 723, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (646, 65, '毛梾', '加工品种', 766, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (647, 65, '接骨木', '抗逆类型', 810, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (648, 65, '乌桕', '耐贮类型', 854, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (649, 65, '油用牡丹', '高产类型', 898, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (650, 65, '油用芍药', '优质类型', 942, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active');

-- 66. 青贮饲料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (651, 66, '青贮玉米', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (652, 66, '青贮大麦', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (653, 66, '青贮燕麦', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (654, 66, '青贮黑麦', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (655, 66, '青贮高粱', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (656, 66, '青贮甜高粱', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (657, 66, '青贮苜蓿', '抗逆类型', 111, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (658, 66, '青贮黑麦草', '耐贮类型', 117, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (659, 66, '青贮象草', '高产类型', 123, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (660, 66, '青贮皇竹草', '优质类型', 129, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 67. 块根块茎饲料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (661, 67, '饲用甘薯', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (662, 67, '饲用马铃薯', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (663, 67, '饲用木薯', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (664, 67, '饲用菊芋', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (665, 67, '饲用甜菜', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (666, 67, '饲用芜菁', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (667, 67, '饲用胡萝卜', '抗逆类型', 111, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (668, 67, '饲用蕉芋', '耐贮类型', 117, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (669, 67, '饲用魔芋', '高产类型', 123, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (670, 67, '饲用山药', '优质类型', 129, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 68. 水生饲料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (671, 68, '水浮莲', '地方品种', 75, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (672, 68, '水葫芦', '早熟类型', 81, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (673, 68, '水花生', '中熟类型', 87, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (674, 68, '大薸', '晚熟类型', 93, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (675, 68, '芜萍', '鲜食品种', 99, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (676, 68, '紫背浮萍', '加工品种', 105, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (677, 68, '水鳖', '抗逆类型', 111, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (678, 68, '黑藻', '耐贮类型', 117, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (679, 68, '苦草', '高产类型', 123, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active'),
  (680, 68, '金鱼藻', '优质类型', 129, 18, 32, 75, 95, 25000, 50000, '保持水位稳定，施足基肥，及时采收，注意水体管理。', 'active');

-- 69. 木本饲料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (681, 69, '合欢', '地方品种', 274, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (682, 69, '银合欢', '早熟类型', 296, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (683, 69, '柠条', '中熟类型', 318, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (684, 69, '胡枝子', '晚熟类型', 339, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (685, 69, '紫穗槐', '鲜食品种', 361, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (686, 69, '羊柴', '加工品种', 383, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (687, 69, '花棒', '抗逆类型', 405, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (688, 69, '沙柳', '耐贮类型', 427, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (689, 69, '构树', '高产类型', 449, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (690, 69, '桑树', '优质类型', 471, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 70. 豆科绿肥（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (691, 70, '光叶苕子', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (692, 70, '蓝花苕子', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (693, 70, '黄花苜蓿', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (694, 70, '草莓三叶', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (695, 70, '柱花草', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (696, 70, '大翼豆', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (697, 70, '南洋楹', '抗逆类型', 111, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (698, 70, '合萌', '耐贮类型', 117, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (699, 70, '山黧豆', '高产类型', 123, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (700, 70, '多花木兰', '优质类型', 129, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 71. 非豆科绿肥（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (701, 71, '二月兰', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (702, 71, '肥田萝卜', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (703, 71, '肥田油菜', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (704, 71, '肥田芥菜', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (705, 71, '肥田黑麦', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (706, 71, '肥田燕麦', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (707, 71, '肥田荞麦', '抗逆类型', 111, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (708, 71, '肥田藜', '耐贮类型', 117, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (709, 71, '肥田苋', '高产类型', 123, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (710, 71, '肥田黑麦草', '优质类型', 129, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 72. 禾本科牧草（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (711, 72, '鸭茅', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (712, 72, '无芒雀麦', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (713, 72, '冰草', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (714, 72, '猫尾草', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (715, 72, '新麦草', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (716, 72, '墨西哥玉米草', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (717, 72, '大刍草', '抗逆类型', 111, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (718, 72, '俯仰臂形草', '耐贮类型', 117, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (719, 72, '非洲狗尾草', '高产类型', 123, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (720, 72, '东非狼尾草', '优质类型', 129, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 73. 豆科牧草（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (721, 73, '百脉根', '地方品种', 75, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (722, 73, '红豆草', '早熟类型', 81, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (723, 73, '白花草木樨', '中熟类型', 87, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (724, 73, '黄花草木樨', '晚熟类型', 93, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (725, 73, '光叶紫花苕', '鲜食品种', 99, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (726, 73, '大花三叶草', '加工品种', 105, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (727, 73, '波斯三叶草', '抗逆类型', 111, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (728, 73, '绛三叶', '耐贮类型', 117, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (729, 73, '埃及三叶草', '高产类型', 123, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (730, 73, '天蓝苜蓿', '优质类型', 129, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 74. 草坪草（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (731, 74, '草地早熟禾', '地方品种', 274, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (732, 74, '高羊茅', '早熟类型', 296, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (733, 74, '紫羊茅', '中熟类型', 318, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (734, 74, '匍匐剪股颖', '晚熟类型', 339, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (735, 74, '细弱剪股颖', '鲜食品种', 361, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (736, 74, '结缕草', '加工品种', 383, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (737, 74, '狗牙根', '抗逆类型', 405, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (738, 74, '野牛草', '耐贮类型', 427, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (739, 74, '假俭草', '高产类型', 449, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active'),
  (740, 74, '马蹄金', '优质类型', 471, 12, 28, 45, 80, 25000, 60000, '精细整地，适期播种，合理施肥，适期刈割或翻压。', 'active');

-- 75. 固沙植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (741, 75, '梭梭', '地方品种', 274, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (742, 75, '沙拐枣', '早熟类型', 296, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (743, 75, '沙蒿', '中熟类型', 318, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (744, 75, '柽柳', '晚熟类型', 339, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (745, 75, '白梭梭', '鲜食品种', 361, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (746, 75, '沙冬青', '加工品种', 383, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (747, 75, '沙米', '抗逆类型', 405, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (748, 75, '沙鞭', '耐贮类型', 427, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (749, 75, '沙生冰草', '高产类型', 449, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (750, 75, '白刺', '优质类型', 471, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active');

-- 76. 水土保持植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (751, 76, '马桑', '地方品种', 274, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (752, 76, '黄荆', '早熟类型', 296, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (753, 76, '野葛', '中熟类型', 318, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (754, 76, '葛藤', '晚熟类型', 339, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (755, 76, '香根草', '鲜食品种', 361, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (756, 76, '百喜草', '加工品种', 383, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (757, 76, '马蔺', '抗逆类型', 405, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (758, 76, '芦竹', '耐贮类型', 427, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (759, 76, '五节芒', '高产类型', 449, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (760, 76, '旱柳', '优质类型', 471, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active');

-- 77. 盐生植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (761, 77, '碱蓬', '地方品种', 274, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (762, 77, '盐角草', '早熟类型', 296, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (763, 77, '海篷子', '中熟类型', 318, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (764, 77, '碱茅', '晚熟类型', 339, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (765, 77, '盐爪爪', '鲜食品种', 361, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (766, 77, '盐生草', '加工品种', 383, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (767, 77, '海芦笋', '抗逆类型', 405, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (768, 77, '滨藜', '耐贮类型', 427, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (769, 77, '盐地碱蓬', '高产类型', 449, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (770, 77, '海马齿', '优质类型', 471, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active');

-- 78. 耐阴作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (771, 78, '黄连', '地方品种', 274, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (772, 78, '天麻', '早熟类型', 296, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (773, 78, '细辛', '中熟类型', 318, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (774, 78, '玉竹', '晚熟类型', 339, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (775, 78, '黄精', '鲜食品种', 361, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (776, 78, '重楼', '加工品种', 383, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (777, 78, '石斛', '抗逆类型', 405, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (778, 78, '金线莲', '耐贮类型', 427, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (779, 78, '阴地蕨', '高产类型', 449, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (780, 78, '鹿蹄草', '优质类型', 471, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active');

-- 79. 野生纤维作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (781, 79, '罗布麻', '地方品种', 274, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (782, 79, '芨芨草', '早熟类型', 296, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (783, 79, '龙须草', '中熟类型', 318, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (784, 79, '棕榈', '晚熟类型', 339, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (785, 79, '芒萁', '鲜食品种', 361, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (786, 79, '芭蕉', '加工品种', 383, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (787, 79, '苘麻', '抗逆类型', 405, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (788, 79, '荨麻', '耐贮类型', 427, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (789, 79, '火麻', '高产类型', 449, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (790, 79, '红藤', '优质类型', 471, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 80. 其他药用植物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (791, 80, '白及', '地方品种', 274, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (792, 80, '半夏', '早熟类型', 296, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (793, 80, '贝母', '中熟类型', 318, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (794, 80, '麦冬', '晚熟类型', 339, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (795, 80, '天门冬', '鲜食品种', 361, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (796, 80, '知母', '加工品种', 383, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (797, 80, '沙参', '抗逆类型', 405, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (798, 80, '百合', '耐贮类型', 427, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (799, 80, '远志', '高产类型', 449, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (800, 80, '延胡索', '优质类型', 471, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 81. 攀援作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (801, 81, '栝楼', '地方品种', 274, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (802, 81, '绞股蓝', '早熟类型', 296, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (803, 81, '西番莲', '中熟类型', 318, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (804, 81, '杠柳', '晚熟类型', 339, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (805, 81, '络石', '鲜食品种', 361, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (806, 81, '常春藤', '加工品种', 383, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (807, 81, '凌霄', '抗逆类型', 405, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (808, 81, '紫藤', '耐贮类型', 427, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (809, 81, '木通', '高产类型', 449, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active'),
  (810, 81, '鸡血藤', '优质类型', 471, 15, 30, 55, 85, 25000, 50000, '需支架或搭架，适期播种或栽植，注意引蔓和修剪。', 'active');

-- 82. 荒漠经济作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (811, 82, '肉苁蓉', '地方品种', 548, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (812, 82, '锁阳', '早熟类型', 591, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (813, 82, '沙葱', '中熟类型', 635, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (814, 82, '苦豆子', '晚熟类型', 679, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (815, 82, '骆驼刺', '鲜食品种', 723, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (816, 82, '沙木蓼', '加工品种', 766, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (817, 82, '霸王', '抗逆类型', 810, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (818, 82, '沙生柽柳', '耐贮类型', 854, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (819, 82, '沙旋覆花', '高产类型', 898, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active'),
  (820, 82, '沙地柏', '优质类型', 942, 10, 30, 40, 80, 25000, 60000, '选择适应本地气候的种苗，按固沙、水土保持或生态修复要求栽植，成活后适度管理。', 'active');

-- 83. 林下经济作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (821, 83, '林下人参', '地方品种', 548, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (822, 83, '林下灵芝', '早熟类型', 591, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (823, 83, '林下天麻', '中熟类型', 635, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (824, 83, '林下猪苓', '晚熟类型', 679, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (825, 83, '林下黄精', '鲜食品种', 723, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (826, 83, '林下石斛', '加工品种', 766, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (827, 83, '林下重楼', '抗逆类型', 810, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (828, 83, '林下细辛', '耐贮类型', 854, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (829, 83, '林下贝母', '高产类型', 898, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active'),
  (830, 83, '林下金银花', '优质类型', 942, 12, 28, 60, 85, 10000, 30000, '选择遮阴或林下环境，要求土壤湿润、排水良好，注意防除杂草和病虫草害。', 'active');

-- 84. 热带经济作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (831, 84, '香草兰', '地方品种', 548, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (832, 84, '槟榔', '早熟类型', 591, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (833, 84, '腰果', '中熟类型', 635, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (834, 84, '木棉', '晚熟类型', 679, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (835, 84, '龙舌兰', '鲜食品种', 723, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (836, 84, '瓜拉纳', '加工品种', 766, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (837, 84, '巴西莓', '抗逆类型', 810, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (838, 84, '古布阿苏', '耐贮类型', 854, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (839, 84, '皮奎', '高产类型', 898, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (840, 84, '卡姆果', '优质类型', 942, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 85. 亚热带经济作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (841, 85, '香榧', '地方品种', 548, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (842, 85, '薄壳山核桃', '早熟类型', 591, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (843, 85, '红豆杉', '中熟类型', 635, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (844, 85, '喜树', '晚熟类型', 679, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (845, 85, '银杏', '鲜食品种', 723, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (846, 85, '蒲葵', '加工品种', 766, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (847, 85, '香樟', '抗逆类型', 810, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (848, 85, '木荷', '耐贮类型', 854, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (849, 85, '杜英', '高产类型', 898, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (850, 85, '红楠', '优质类型', 942, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 86. 温带经济作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (851, 86, '红松', '地方品种', 548, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (852, 86, '核桃楸', '早熟类型', 591, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (853, 86, '水曲柳', '中熟类型', 635, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (854, 86, '黄檗', '晚熟类型', 679, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (855, 86, '蒙古栎', '鲜食品种', 723, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (856, 86, '糠椴', '加工品种', 766, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (857, 86, '胡桃楸', '抗逆类型', 810, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (858, 86, '春榆', '耐贮类型', 854, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (859, 86, '山荆子', '高产类型', 898, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (860, 86, '山杨', '优质类型', 942, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 87. 寒地作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (861, 87, '寒地水稻', '地方品种', 90, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (862, 87, '寒地小麦', '早熟类型', 97, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (863, 87, '寒地玉米', '中熟类型', 104, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (864, 87, '寒地大豆', '晚熟类型', 112, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (865, 87, '寒地马铃薯', '鲜食品种', 119, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (866, 87, '寒地油菜', '加工品种', 126, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (867, 87, '寒地甜菜', '抗逆类型', 133, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (868, 87, '寒地大麦', '耐贮类型', 140, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (869, 87, '寒地燕麦', '高产类型', 148, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (870, 87, '寒地黑麦', '优质类型', 155, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 88. 高原作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (871, 88, '高原青稞', '地方品种', 90, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (872, 88, '高原燕麦', '早熟类型', 97, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (873, 88, '高原荞麦', '中熟类型', 104, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (874, 88, '高原马铃薯', '晚熟类型', 112, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (875, 88, '高原油菜', '鲜食品种', 119, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (876, 88, '高原豌豆', '加工品种', 126, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (877, 88, '高原蚕豆', '抗逆类型', 133, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (878, 88, '高原藜麦', '耐贮类型', 140, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (879, 88, '高原甜菜', '高产类型', 148, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (880, 88, '高原亚麻', '优质类型', 155, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 89. 设施栽培作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (881, 89, '设施番茄', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (882, 89, '设施黄瓜', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (883, 89, '设施辣椒', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (884, 89, '设施茄子', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (885, 89, '设施草莓', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (886, 89, '设施甜瓜', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (887, 89, '设施西瓜', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (888, 89, '设施生菜', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (889, 89, '设施芹菜', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (890, 89, '设施菜豆', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 90. 露地栽培作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (891, 90, '露地白菜', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (892, 90, '露地萝卜', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (893, 90, '露地甘蓝', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (894, 90, '露地洋葱', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (895, 90, '露地大蒜', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (896, 90, '露地菠菜', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (897, 90, '露地胡萝卜', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (898, 90, '露地马铃薯', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (899, 90, '露地玉米', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (900, 90, '露地大豆', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 91. 越冬作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (901, 91, '越冬小麦', '地方品种', 135, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (902, 91, '越冬大麦', '早熟类型', 146, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (903, 91, '越冬油菜', '中熟类型', 157, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (904, 91, '越冬蚕豆', '晚熟类型', 167, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (905, 91, '越冬豌豆', '鲜食品种', 178, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (906, 91, '越冬菠菜', '加工品种', 189, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (907, 91, '越冬洋葱', '抗逆类型', 200, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (908, 91, '越冬大蒜', '耐贮类型', 211, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (909, 91, '越冬紫云英', '高产类型', 221, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (910, 91, '越冬黑麦', '优质类型', 232, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 92. 高蛋白作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (911, 92, '高蛋白大豆', '地方品种', 90, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (912, 92, '高蛋白豌豆', '早熟类型', 97, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (913, 92, '高蛋白蚕豆', '中熟类型', 104, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (914, 92, '高蛋白绿豆', '晚熟类型', 112, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (915, 92, '高蛋白鹰嘴豆', '鲜食品种', 119, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (916, 92, '高蛋白小扁豆', '加工品种', 126, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (917, 92, '高蛋白羽扇豆', '抗逆类型', 133, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (918, 92, '高蛋白木豆', '耐贮类型', 140, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (919, 92, '高蛋白菜豆', '高产类型', 148, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (920, 92, '高蛋白花生', '优质类型', 155, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 93. 高淀粉作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (921, 93, '高淀粉玉米', '地方品种', 90, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (922, 93, '高淀粉马铃薯', '早熟类型', 97, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (923, 93, '高淀粉甘薯', '中熟类型', 104, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (924, 93, '高淀粉木薯', '晚熟类型', 112, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (925, 93, '高淀粉山药', '鲜食品种', 119, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (926, 93, '高淀粉芋头', '加工品种', 126, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (927, 93, '高淀粉莲藕', '抗逆类型', 133, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (928, 93, '高淀粉荸荠', '耐贮类型', 140, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (929, 93, '高淀粉葛根', '高产类型', 148, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (930, 93, '高淀粉魔芋', '优质类型', 155, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 94. 高油作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (931, 94, '高油大豆', '地方品种', 90, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (932, 94, '高油花生', '早熟类型', 97, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (933, 94, '高油油菜', '中熟类型', 104, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (934, 94, '高油向日葵', '晚熟类型', 112, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (935, 94, '高油芝麻', '鲜食品种', 119, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (936, 94, '高油亚麻', '加工品种', 126, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (937, 94, '高油红花', '抗逆类型', 133, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (938, 94, '高油油茶', '耐贮类型', 140, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (939, 94, '高油油棕', '高产类型', 148, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (940, 94, '高油橄榄', '优质类型', 155, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active');

-- 95. 高纤维作物（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (941, 95, '高纤维棉花', '地方品种', 120, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (942, 95, '高纤维苎麻', '早熟类型', 130, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (943, 95, '高纤维大麻', '中熟类型', 139, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (944, 95, '高纤维亚麻', '晚熟类型', 149, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (945, 95, '高纤维黄麻', '鲜食品种', 158, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (946, 95, '高纤维红麻', '加工品种', 168, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (947, 95, '高纤维青麻', '抗逆类型', 178, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (948, 95, '高纤维剑麻', '耐贮类型', 187, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (949, 95, '高纤维蕉麻', '高产类型', 197, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active'),
  (950, 95, '高纤维酒椰', '优质类型', 206, 15, 30, 50, 80, 25000, 55000, '根据资源用途选择栽培环境，合理密植，注意水肥管理和采收期。', 'active');

-- 96. 药食同源（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (951, 96, '芡实', '地方品种', 274, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (952, 96, '黑豆', '早熟类型', 296, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (953, 96, '白扁豆', '中熟类型', 318, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (954, 96, '覆盆子', '晚熟类型', 339, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (955, 96, '益智仁', '鲜食品种', 361, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (956, 96, '莲子', '加工品种', 383, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (957, 96, '佛手', '抗逆类型', 405, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (958, 96, '代代花', '耐贮类型', 427, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (959, 96, '槐米', '高产类型', 449, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active'),
  (960, 96, '郁李仁', '优质类型', 471, 15, 28, 55, 85, 10000, 40000, '根据药用部位选择阴凉或向阳环境，忌连作，保持土壤湿润，注意排水。', 'active');

-- 97. 药用果类（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (961, 97, '药用苹果', '地方品种', 548, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (962, 97, '药用梨', '早熟类型', 591, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (963, 97, '药用桃', '中熟类型', 635, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (964, 97, '药用李', '晚熟类型', 679, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (965, 97, '药用杏', '鲜食品种', 723, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (966, 97, '药用樱桃', '加工品种', 766, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (967, 97, '药用山楂', '抗逆类型', 810, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (968, 97, '药用枇杷', '耐贮类型', 854, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (969, 97, '药用杨梅', '高产类型', 898, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active'),
  (970, 97, '药用猕猴桃', '优质类型', 942, 12, 30, 50, 80, 25000, 60000, '多年生果树，选择向阳、排水良好的地块，嫁接苗定植，注意整形修剪、疏花疏果和肥水管理。', 'active');

-- 98. 药用蔬菜（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (971, 98, '药用白菜', '地方品种', 68, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (972, 98, '药用甘蓝', '早熟类型', 73, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (973, 98, '药用萝卜', '中熟类型', 78, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (974, 98, '药用胡萝卜', '晚熟类型', 84, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (975, 98, '药用菠菜', '鲜食品种', 89, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (976, 98, '药用芹菜', '加工品种', 94, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (977, 98, '药用生菜', '抗逆类型', 100, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (978, 98, '药用番茄', '耐贮类型', 105, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (979, 98, '药用黄瓜', '高产类型', 111, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active'),
  (980, 98, '药用南瓜', '优质类型', 116, 15, 28, 55, 80, 15000, 50000, '选择疏松肥沃土壤，适期播种或育苗移栽，保持土壤湿润，及时采收。', 'active');

-- 99. 药用粮谷（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (981, 99, '药用稻米', '地方品种', 90, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (982, 99, '药用小麦', '早熟类型', 97, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (983, 99, '药用玉米', '中熟类型', 104, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (984, 99, '药用大麦', '晚熟类型', 112, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (985, 99, '药用高粱', '鲜食品种', 119, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (986, 99, '药用谷子', '加工品种', 126, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (987, 99, '药用荞麦', '抗逆类型', 133, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (988, 99, '药用燕麦', '耐贮类型', 140, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (989, 99, '药用薏苡', '高产类型', 148, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active'),
  (990, 99, '药用青稞', '优质类型', 155, 15, 30, 50, 80, 30000, 60000, '选择排灌良好的地块，适期播种，合理密植，注意轮作和肥水管理。', 'active');

-- 100. 药用油料（10 条）
INSERT INTO `crops` (`id`, `category_id`, `name`, `variety`, `growth_cycle_days`, `suitable_temp_min`, `suitable_temp_max`, `suitable_humidity_min`, `suitable_humidity_max`, `suitable_light_min`, `suitable_light_max`, `requirements`, `status`) VALUES
  (991, 100, '药用油菜', '地方品种', 112, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (992, 100, '药用花生', '早熟类型', 122, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (993, 100, '药用向日葵', '中熟类型', 130, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (994, 100, '药用芝麻', '晚熟类型', 140, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (995, 100, '药用亚麻', '鲜食品种', 148, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (996, 100, '药用红花', '加工品种', 158, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (997, 100, '药用紫苏', '抗逆类型', 166, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (998, 100, '药用蓖麻', '耐贮类型', 176, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (999, 100, '药用油茶', '高产类型', 184, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active'),
  (1000, 100, '药用油棕', '优质类型', 194, 15, 30, 45, 80, 25000, 60000, '选择排水良好、光照充足的地块，适期播种或栽植，注意肥水管理。', 'active');

COMMIT;

-- =====================================================================
-- 初始化完成
-- 可用以下语句核对：
--   SELECT COUNT(*) FROM information_schema.tables
--    WHERE table_schema='smart_agriculture';            -- 应为 19
--   SELECT COUNT(*) FROM permissions;                   -- 应为 102
--   SELECT COUNT(*) FROM crop_categories;               -- 应为 100
--   SELECT COUNT(*) FROM crops;                         -- 应为 1000
--   SELECT username, real_name, status FROM users;      -- admin
-- =====================================================================

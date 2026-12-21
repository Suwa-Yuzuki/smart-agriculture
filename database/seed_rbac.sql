-- =====================================================================
-- 智慧农业信息管理平台 2.1 RBAC、内置用户与系统配置种子
-- 生成脚本：database/seeds/build_seeds.py（可重复执行）
-- 内置角色：admin（全部权限）、user（用户端菜单+普通用户API）
-- 初始用户：admin / Admin@123456（must_change_password=1）；user1 / User@123456
-- =====================================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';
USE `smart_agriculture_v2`;

START TRANSACTION;

-- 1. 内置角色
DROP TEMPORARY TABLE IF EXISTS `_seed_roles`;

CREATE TEMPORARY TABLE `_seed_roles` (`name` VARCHAR(50), `code` VARCHAR(50), `description` VARCHAR(255), `status` VARCHAR(10), `is_system` TINYINT) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT INTO `_seed_roles` (`name`,`code`,`description`,`status`,`is_system`) VALUES
('系统管理员','admin','内置系统管理员角色，拥有全部菜单、按钮和接口权限及全平台数据范围；不可删除、停用或减少权限','active',1),
('普通用户','user','内置普通用户角色，拥有用户端菜单与本人数据范围内的业务接口权限；不含管理端、审批、配置与用户角色管理权限','active',1);

UPDATE `roles` r JOIN `_seed_roles` s ON s.`code` = r.`code` SET r.`name` = s.`name`, r.`description` = s.`description`, r.`status` = s.`status`, r.`is_system` = s.`is_system`, r.`updated_at` = CURRENT_TIMESTAMP;
INSERT INTO `roles` (`name`,`code`,`description`,`status`,`is_system`,`created_at`,`updated_at`) SELECT s.`name`,s.`code`,s.`description`,s.`status`,s.`is_system`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM `_seed_roles` s LEFT JOIN `roles` r ON r.`code` = s.`code` WHERE r.`id` IS NULL;
DROP TEMPORARY TABLE IF EXISTS `_seed_roles`;


-- 2. 内置用户（bcrypt cost=10；种子执行会重置为初始密码与强制改密标记）
DROP TEMPORARY TABLE IF EXISTS `_seed_users`;

CREATE TEMPORARY TABLE `_seed_users` (`username` VARCHAR(50), `password_hash` VARCHAR(255), `real_name` VARCHAR(50), `status` VARCHAR(10), `must_change_password` TINYINT) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT INTO `_seed_users` (`username`,`password_hash`,`real_name`,`status`,`must_change_password`) VALUES
('admin','$2a$10$oYBIraepTd1aEfvKlLNHsuqUqNIDKe03pJOE8V3ddbrDFVb3016BG','系统管理员','active',1),
('user1','$2a$10$jKIevBYoui7BRbiYP2/UDuEQ82r.twcFk4uoubmS..7NrU42MPvgS','示范用户','active',0);

UPDATE `users` u JOIN `_seed_users` s ON s.`username` = u.`username` SET u.`password_hash` = s.`password_hash`, u.`real_name` = s.`real_name`, u.`status` = s.`status`, u.`must_change_password` = s.`must_change_password`, u.`token_version` = 0, u.`updated_at` = CURRENT_TIMESTAMP;
INSERT INTO `users` (`username`,`password_hash`,`real_name`,`status`,`must_change_password`,`token_version`,`created_at`,`updated_at`) SELECT s.`username`,s.`password_hash`,s.`real_name`,s.`status`,s.`must_change_password`,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM `_seed_users` s LEFT JOIN `users` u ON u.`username` = s.`username` WHERE u.`id` IS NULL;
DROP TEMPORARY TABLE IF EXISTS `_seed_users`;


-- 3. 权限树（菜单 30 项 + API 55 项 = 85 项）
DROP TEMPORARY TABLE IF EXISTS `_seed_permissions`;

CREATE TEMPORARY TABLE `_seed_permissions` (`name` VARCHAR(100), `code` VARCHAR(100), `type` VARCHAR(10), `portal` VARCHAR(10), `parent_code` VARCHAR(100), `route_path` VARCHAR(200), `component` VARCHAR(200), `icon` VARCHAR(50), `sort` INT UNSIGNED, `description` VARCHAR(255)) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT INTO `_seed_permissions` (`name`,`code`,`type`,`portal`,`parent_code`,`route_path`,`component`,`icon`,`sort`,`description`) VALUES
('首页','user:dashboard','menu','user',NULL,'/user/home',NULL,'HomeFilled',1,'用户端菜单权限：首页'),
('农场环境模拟与生长周期','user:simulation','menu','user',NULL,'/user/farms',NULL,'Histogram',2,'用户端菜单权限：农场环境模拟与生长周期'),
('农场申请与配置版本','user:farms','menu','user',NULL,'/user/farms',NULL,'OfficeBuilding',3,'用户端菜单权限：农场申请与配置版本'),
('种植模拟与环境配置','user:sim-config','menu','user',NULL,'/user/simulation-config',NULL,'Setting',4,'用户端菜单权限：种植模拟与环境配置'),
('种植批次管理','user:batches','menu','user',NULL,'/user/batches',NULL,'Calendar',5,'用户端菜单权限：种植批次管理'),
('农事与采收管理','user:farming','menu','user',NULL,'/user/farming-harvest',NULL,'Tools',6,'用户端菜单权限：农事与采收管理'),
('环境监测数据管理','user:environment','menu','user',NULL,'/user/environment-observations',NULL,'Sunny',7,'用户端菜单权限：环境监测数据管理'),
('智能预警管理','user:warnings','menu','user',NULL,'/user/warnings',NULL,'Bell',8,'用户端菜单权限：智能预警管理'),
('模拟报告','user:reports','menu','user',NULL,'/user/reports',NULL,'Document',9,'用户端菜单权限：模拟报告'),
('农业数据统计分析','user:statistics','menu','user',NULL,'/user/statistics',NULL,'TrendCharts',10,'用户端菜单权限：农业数据统计分析'),
('通知消息','user:notifications','menu','user',NULL,'/user/notifications',NULL,'Message',11,'用户端菜单权限：通知消息'),
('作物档案与气候场景','user:crops','menu','user',NULL,'/user/reference',NULL,'Grape',12,'用户端菜单权限：作物档案与气候场景'),
('个人中心','user:profile','menu','user',NULL,'/user/profile',NULL,'User',13,'用户端菜单权限：个人中心'),
('系统首页','admin:dashboard','menu','admin',NULL,'/admin/home',NULL,'HomeFilled',1,'管理端菜单权限：系统首页'),
('审批中心','admin:approvals','menu','admin',NULL,'/admin/approvals',NULL,'Stamp',2,'管理端菜单权限：审批中心'),
('农场管理','admin:farms','menu','admin',NULL,'/admin/farms',NULL,'OfficeBuilding',3,'管理端菜单权限：农场管理'),
('种植批次管理','admin:batches','menu','admin',NULL,'/admin/batches',NULL,'Calendar',4,'管理端菜单权限：种植批次管理'),
('农事与采收管理','admin:farming','menu','admin',NULL,'/admin/farming-harvest',NULL,'Tools',5,'管理端菜单权限：农事与采收管理'),
('种植模拟与环境配置','admin:sim-config','menu','admin',NULL,'/admin/simulation-config',NULL,'Setting',6,'管理端菜单权限：种植模拟与环境配置'),
('环境监测数据管理','admin:environment','menu','admin',NULL,'/admin/environment-observations',NULL,'Sunny',7,'管理端菜单权限：环境监测数据管理'),
('智能预警管理','admin:warnings','menu','admin',NULL,'/admin/warnings',NULL,'Bell',8,'管理端菜单权限：智能预警管理'),
('模拟报告审核','admin:reports','menu','admin',NULL,'/admin/reports',NULL,'DocumentChecked',9,'管理端菜单权限：模拟报告审核'),
('农业数据统计分析','admin:statistics','menu','admin',NULL,'/admin/statistics',NULL,'TrendCharts',10,'管理端菜单权限：农业数据统计分析'),
('作物档案管理','admin:crops','menu','admin',NULL,'/admin/crops',NULL,'Grape',11,'管理端菜单权限：作物档案管理'),
('气候场景管理','admin:climates','menu','admin',NULL,'/admin/climates',NULL,'Location',12,'管理端菜单权限：气候场景管理'),
('用户管理','admin:users','menu','admin',NULL,'/admin/users',NULL,'UserFilled',13,'管理端菜单权限：用户管理'),
('角色权限管理','admin:roles','menu','admin',NULL,'/admin/roles',NULL,'Lock',14,'管理端菜单权限：角色权限管理'),
('系统配置','admin:config','menu','admin',NULL,'/admin/system-configs',NULL,'SetUp',15,'管理端菜单权限：系统配置'),
('操作日志','admin:logs','menu','admin',NULL,'/admin/operation-logs',NULL,'Tickets',16,'管理端菜单权限：操作日志'),
('通知消息','admin:notifications','menu','admin',NULL,'/admin/notifications',NULL,'Message',17,'管理端菜单权限：通知消息'),
('查看农场','farm:view','api','common','user:farms',NULL,NULL,NULL,101,'查看本人或全部农场'),
('创建农场','farm:create','api','common','user:farms',NULL,NULL,NULL,102,'新建农场申请'),
('编辑农场','farm:update','api','common','user:farms',NULL,NULL,NULL,103,'修改农场资料并生成配置版本'),
('提交农场申请','farm:submit','api','user','user:farms',NULL,NULL,NULL,104,'提交农场审批'),
('管理区域','region:manage','api','common','user:farms',NULL,NULL,NULL,105,'新增、编辑、删除区域'),
('提交配置版本','farm-config:submit','api','common','user:farms',NULL,NULL,NULL,106,'提交农场配置版本审批'),
('查看批次','batch:view','api','common','user:batches',NULL,NULL,NULL,107,'查询种植批次'),
('管理批次','batch:manage','api','common','user:batches',NULL,NULL,NULL,108,'新增、编辑、删除批次'),
('查看农事','farming:view','api','common','user:farming',NULL,NULL,NULL,109,'查询农事记录'),
('管理农事','farming:manage','api','common','user:farming',NULL,NULL,NULL,110,'新增、编辑、删除农事记录'),
('查看采收','harvest:view','api','common','user:farming',NULL,NULL,NULL,111,'查询采收记录'),
('管理采收','harvest:manage','api','common','user:farming',NULL,NULL,NULL,112,'新增、编辑、删除人工采收记录'),
('查看模拟与环境观测','simulation:view','api','common','user:simulation',NULL,NULL,NULL,113,'查看模拟运行进度、环境观测与历史'),
('启动模拟运行','simulation:start','api','common','user:simulation',NULL,NULL,NULL,114,'开始自动或手动时间推进'),
('推进模拟运行','simulation:advance','api','common','user:simulation',NULL,NULL,NULL,115,'手动推进模拟日期'),
('结束模拟运行','simulation:finish','api','common','user:simulation',NULL,NULL,NULL,116,'结束运行并生成报告草稿'),
('复现模拟运行','simulation:replay','api','common','user:simulation',NULL,NULL,NULL,117,'按种子、配置与快照复现模拟序列'),
('查看预警','warning:view','api','common','user:warnings',NULL,NULL,NULL,118,'查询预警与详情'),
('处理预警','warning:handle','api','user','user:warnings',NULL,NULL,NULL,119,'处理或不处理预警'),
('催办预警','warning:remind','api','admin','admin:warnings',NULL,NULL,NULL,120,'对超时未处理预警发送催办'),
('查看模拟报告','report:view','api','common','user:reports',NULL,NULL,NULL,121,'查看模拟报告与审核结果'),
('编辑报告说明','report:edit','api','user','user:reports',NULL,NULL,NULL,122,'补充草稿或已驳回报告的摘要'),
('提交报告审核','report:submit','api','user','user:reports',NULL,NULL,NULL,123,'提交或重新提交模拟报告'),
('审核模拟报告','report:review','api','admin','admin:reports',NULL,NULL,NULL,124,'通过、驳回或作废模拟报告'),
('提醒提交报告','report:remind','api','admin','admin:reports',NULL,NULL,NULL,125,'对未提交报告发送提醒'),
('销毁管理员来源报告草稿','report:destroy','api','admin','admin:reports',NULL,NULL,NULL,126,'仅可销毁管理员来源运行生成的草稿'),
('查看审批','approval:view','api','admin','admin:approvals',NULL,NULL,NULL,127,'查看农场、配置版本与报告审批'),
('审批审核','approval:review','api','admin','admin:approvals',NULL,NULL,NULL,128,'审核农场申请、配置版本与报告'),
('查看统计','statistics:view','api','common','user:statistics',NULL,NULL,NULL,129,'查看农业数据统计分析'),
('查看作物档案','crop:view','api','common','user:crops',NULL,NULL,NULL,130,'查询作物分类、档案、条件、方式与模板'),
('维护作物档案','crop:manage','api','admin','admin:crops',NULL,NULL,NULL,131,'维护作物分类、档案、条件、方式与模板'),
('查看气候场景','climate:view','api','common','user:crops',NULL,NULL,NULL,132,'查询内置城市与可见自定义气候场景'),
('管理气候场景','climate:manage','api','admin','admin:climates',NULL,NULL,NULL,133,'维护自定义气候场景与四季气候、灾害概率'),
('查看系统配置','config:view','api','admin','admin:config',NULL,NULL,NULL,134,'查看系统配置'),
('修改系统配置','config:update','api','admin','admin:config',NULL,NULL,NULL,135,'修改系统配置'),
('查看操作日志','log:view','api','admin','admin:logs',NULL,NULL,NULL,136,'查询操作日志'),
('查看用户','user:view','api','admin','admin:users',NULL,NULL,NULL,137,'查询用户列表与详情'),
('新建用户','user:create','api','admin','admin:users',NULL,NULL,NULL,138,'新增用户并分配角色'),
('编辑用户','user:update','api','admin','admin:users',NULL,NULL,NULL,139,'编辑用户资料'),
('启停用户','user:status','api','admin','admin:users',NULL,NULL,NULL,140,'启用或停用用户'),
('分配用户角色','user:assign-role','api','admin','admin:users',NULL,NULL,NULL,141,'为用户分配角色'),
('重置用户密码','user:reset-password','api','admin','admin:users',NULL,NULL,NULL,142,'重置临时密码并强制改密'),
('查看角色','role:view','api','admin','admin:roles',NULL,NULL,NULL,143,'查询角色与权限'),
('新建角色','role:create','api','admin','admin:roles',NULL,NULL,NULL,144,'新增自定义角色'),
('编辑角色','role:update','api','admin','admin:roles',NULL,NULL,NULL,145,'编辑角色名称、说明与状态'),
('删除角色','role:delete','api','admin','admin:roles',NULL,NULL,NULL,146,'删除未被使用的自定义角色'),
('分配角色权限','role:assign-permission','api','admin','admin:roles',NULL,NULL,NULL,147,'为角色分配权限'),
('查看权限树','permission:view','api','admin','admin:roles',NULL,NULL,NULL,148,'查看权限树'),
('查看个人资料','profile:view','api','common','user:profile',NULL,NULL,NULL,149,'查看本人资料'),
('修改个人资料','profile:update','api','common','user:profile',NULL,NULL,NULL,150,'修改本人姓名、手机号、邮箱'),
('修改本人密码','profile:password','api','common','user:profile',NULL,NULL,NULL,151,'修改本人密码'),
('查看全平台数据','data:view-all','api','admin','admin:statistics',NULL,NULL,NULL,152,'数据范围标识：查看全部用户数据'),
('查看首页','dashboard:view','api','common','user:dashboard',NULL,NULL,NULL,153,'查看用户端/管理端首页数据'),
('查看通知','notification:view','api','common','user:notifications',NULL,NULL,NULL,154,'查看本人通知与未读数'),
('发送报告提交提醒','notification:manage','api','admin','admin:notifications',NULL,NULL,NULL,155,'管理端提醒未提交报告');

UPDATE `permissions` p JOIN `_seed_permissions` s ON s.`code` = p.`code` SET p.`name` = s.`name`, p.`type` = s.`type`, p.`portal` = s.`portal`, p.`route_path` = s.`route_path`, p.`component` = s.`component`, p.`icon` = s.`icon`, p.`sort` = s.`sort`, p.`description` = s.`description`, p.`updated_at` = CURRENT_TIMESTAMP;
INSERT INTO `permissions` (`parent_id`,`name`,`code`,`type`,`portal`,`route_path`,`component`,`icon`,`sort`,`description`,`created_at`,`updated_at`) SELECT NULL,s.`name`,s.`code`,s.`type`,s.`portal`,s.`route_path`,s.`component`,s.`icon`,s.`sort`,s.`description`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM `_seed_permissions` s LEFT JOIN `permissions` p ON p.`code` = s.`code` WHERE p.`id` IS NULL;
UPDATE `permissions` p JOIN `_seed_permissions` s ON s.`code` = p.`code` LEFT JOIN `permissions` parent ON parent.`code` = s.`parent_code` SET p.`parent_id` = parent.`id`;
DROP TEMPORARY TABLE IF EXISTS `_seed_permissions`;


-- 4. 用户-角色关联（admin→admin，user1→user）
INSERT IGNORE INTO `user_roles` (`user_id`,`role_id`,`created_at`) SELECT u.`id`, r.`id`, CURRENT_TIMESTAMP FROM `users` u JOIN `roles` r ON r.`code` = 'admin' WHERE u.`username` = 'admin';
INSERT IGNORE INTO `user_roles` (`user_id`,`role_id`,`created_at`) SELECT u.`id`, r.`id`, CURRENT_TIMESTAMP FROM `users` u JOIN `roles` r ON r.`code` = 'user' WHERE u.`username` = 'user1';

-- 5. 角色-权限关联（内置角色重灌为固定集合；自定义角色不受影响）
DELETE rp FROM `role_permissions` rp JOIN `roles` r ON r.`id` = rp.`role_id` WHERE r.`code` IN ('admin','user');
INSERT INTO `role_permissions` (`role_id`,`permission_id`,`created_at`) SELECT r.`id`, p.`id`, CURRENT_TIMESTAMP FROM `roles` r CROSS JOIN `permissions` p WHERE r.`code` = 'admin';
INSERT INTO `role_permissions` (`role_id`,`permission_id`,`created_at`) SELECT r.`id`, p.`id`, CURRENT_TIMESTAMP FROM `roles` r JOIN `permissions` p WHERE r.`code` = 'user' AND p.`code` IN ('user:dashboard','user:simulation','user:farms','user:sim-config','user:batches','user:farming','user:environment','user:warnings','user:reports','user:statistics','user:notifications','user:crops','user:profile','farm:view','farm:create','farm:update','farm:submit','region:manage','farm-config:submit','batch:view','batch:manage','farming:view','farming:manage','harvest:view','harvest:manage','simulation:view','simulation:start','simulation:advance','simulation:finish','simulation:replay','warning:view','warning:handle','report:view','report:edit','report:submit','statistics:view','crop:view','climate:view','profile:view','profile:update','profile:password','dashboard:view','notification:view');

-- 6. 系统配置（2.1 键；不再保留 v1 采样周期/模拟开关）
DELETE FROM `system_configs` WHERE `config_key` IN ('simulation_enabled','sampling_interval_seconds');
DROP TEMPORARY TABLE IF EXISTS `_seed_system_configs`;

CREATE TEMPORARY TABLE `_seed_system_configs` (`config_key` VARCHAR(100), `config_value` VARCHAR(1000), `description` VARCHAR(255)) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT INTO `_seed_system_configs` (`config_key`,`config_value`,`description`) VALUES
('platform_name','智慧农业信息管理平台','平台名称，显示于登录页与系统标题'),
('warning_reminder_hours','48','预警催办等待时限（小时），默认48'),
('env_warning_consecutive_days','3','环境指标连续越限达到该天数后生成阈值预警'),
('yield_fluctuation_pct','10','无未处理减产预警时，产量在预计值上下的浮动比例（%）'),
('handled_loss_min_pct','10','处理预警后单批最小减产比例（%）'),
('handled_loss_max_pct','30','处理预警后单批最大减产比例（%）'),
('unhandled_loss_min_pct','50','存在未处理且影响产量的预警时单批最小减产比例（%）'),
('unhandled_loss_max_pct','70','存在未处理且影响产量的预警时单批最大减产比例（%）'),
('auto_handling_probability_pct','50','自动模式中新预警被随机判定为已处理的概率（%）'),
('single_active_batch_enforced','true','为 true 时同一区域只允许一个未采收活动批次'),
('generic_variety_terms','地方品种、早熟类型、中熟类型、晚熟类型、早熟品种、中熟品种、晚熟品种、鲜食品种、加工品种、糖用类型','品种泛化词集合，顿号分隔');

UPDATE `system_configs` c JOIN `_seed_system_configs` s ON s.`config_key` = c.`config_key` SET c.`config_value` = s.`config_value`, c.`description` = s.`description`, c.`updated_by` = (SELECT `id` FROM `users` WHERE `username` = 'admin'), c.`updated_at` = CURRENT_TIMESTAMP;
INSERT INTO `system_configs` (`config_key`,`config_value`,`description`,`updated_by`,`created_at`,`updated_at`) SELECT s.`config_key`,s.`config_value`,s.`description`,(SELECT `id` FROM `users` WHERE `username` = 'admin'),CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM `_seed_system_configs` s LEFT JOIN `system_configs` c ON c.`config_key` = s.`config_key` WHERE c.`id` IS NULL;
DROP TEMPORARY TABLE IF EXISTS `_seed_system_configs`;


COMMIT;

# 智慧农业信息管理平台

基于 Vue 3 与 Node.js 的智慧农业信息管理平台（专科毕业设计）。系统采用前后端分离架构，包含用户端与后台管理端，覆盖农场/区域、作物、种植批次、农事与采收、模拟设备、环境监测、阈值预警、实时推送和数据统计等业务。

## 技术栈

- 前端：Vue 3、Vite 5、Vue Router 4、Pinia 2、Element Plus、ECharts 5、Socket.IO Client、Axios
- 后端：Node.js、Express 4、Sequelize 6、MySQL 8.0+、Socket.IO、JWT、bcryptjs
- 数据库：MySQL（`smart_agriculture`）

## 目录结构

```text
smart-agriculture/
├── frontend/          # Vue 3 前端工程（认证、RBAC、农场区域与作物页面）
├── backend/           # Express 后端工程（认证、RBAC、基础档案接口）
├── database/          # 数据库执行脚本（与设计资料中的 SQL 保持同步）
├── docs/              # 需求规格说明书与需求阶段图集
├── design/            # 概要设计资料（文档、SQL、设计图，保持原样保留）
├── .vscode/           # 推荐的扩展与编辑器设置
├── .gitignore
└── README.md
```

## 当前状态

- 已完成需求规格说明书与概要设计说明书（含功能设计、数据库设计、流程图、接口概览）。
- 项目目录已按需求规格说明书附录 A 整理，主目录迁入 `smart-agriculture/`，并保留 `design/` 设计资料。
- 数据库初始化脚本已导入，19 张表、权限、角色、管理员和系统配置与设计一致。

## 当前已实现

当前迭代已实现登录认证、RBAC 与农场/区域、作物档案基础能力：

- 用户端注册，注册用户自动关联普通用户角色。
- 用户端与管理端登录，管理端入口校验管理端菜单权限。
- JWT 认证、账号状态校验和 `token_version` 校验；修改密码、重置密码或停用账号后旧令牌立即失效。
- 初始管理员及被重置密码的用户登录后强制修改密码。
- 个人资料修改与本人密码修改。
- 用户管理：分页查询、新增、编辑、启停、角色分配、重置密码和删除保护。
- 角色权限管理：角色维护、权限树查询、角色权限配置；内置角色和系统管理员角色受保护。
- 登录失败限制：同一 IP 与用户名组合 15 分钟内连续失败 5 次后临时限制登录。
- 登录、退出、用户与角色权限变更写入 `operation_logs`。
- 农场管理：分页查询（名称、状态）、详情（含区域概览）、新增、编辑、删除；存在区域、设备、种植计划、批次、阈值、环境数据或预警引用时禁止删除，可停用保留历史数据。
- 区域管理：按农场查询、同农场内名称唯一、归属校验；存在设备、阈值、种植计划、批次、环境数据或预警引用时禁止删除。
- 作物分类：按排序号和名称展示，支持新增、编辑、删除；被作物档案引用时禁止删除。
- 作物档案：支持名称/品种、分类、状态筛选，维护品种、生长周期、温度/湿度/光照上下限和种植要求；上下限填写两侧时校验下限小于上限，详情页展示适种条件并注明种植要求不参与预警判断；被种植计划或批次引用时禁止删除。
- 前端用户端已开放农场管理（按农场展开区域/地块）和农作物管理（分类筛选、作物卡片、种植要求详情），均为只读查看。
- 管理端已开放农场与区域管理（区域抽屉维护）和农作物档案管理（作物档案与作物分类两个标签页）。
- 前端还包含登录、注册、个人中心、首页、用户管理、角色权限管理及 403/404 页面。

尚未实现：种植计划与批次、农事与采收、设备、环境监测与模拟任务、阈值、预警、Socket.IO 推送、统计图表、系统配置管理页面和操作日志查询页面。

## 本地运行

### 1. 准备数据库

环境要求：MySQL 8.0 及以上、Node.js 18 LTS 及以上。请在空数据库或已确认可重建的环境中导入：

```powershell
mysql -u root -p --default-character-set=utf8mb4 < database/smart_agriculture.sql
```

脚本会创建数据库结构、内置角色、权限、初始管理员和三项系统配置。初始管理员登录名为 `admin`，初始密码为 `Admin@123456`，首次登录必须修改密码。

### 2. 启动后端

```powershell
cd backend
npm install
Copy-Item .env.example .env
# 按本机环境修改 .env 中的数据库连接、JWT_SECRET、CORS_ORIGIN 等配置
npm run dev
```

默认监听 `http://127.0.0.1:3000`。健康检查：

```text
GET http://127.0.0.1:3000/api/health
```

返回 `database: "connected"` 即表示后端已成功连接 MySQL。数据库连接信息只保存在被 `.gitignore` 排除的 `backend/.env` 中，不要提交到仓库。

### 3. 启动前端

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

开发服务器默认运行在 `http://localhost:5173`，并将 `/api`、`/socket.io` 代理到后端 `http://127.0.0.1:3000`。构建和代码检查：

```powershell
npm run build
npm run lint
```

启动后访问：

- 用户端登录：`http://localhost:5173/login`
- 用户端注册：`http://localhost:5173/register`
- 管理端登录：`http://localhost:5173/admin/login`

使用初始管理员 `admin / Admin@123456` 登录管理端后，系统会先跳转到个人中心要求修改初始密码；修改成功后使用新密码重新登录。

## 设计文档

- 需求规格说明书：[docs/智慧农业信息管理平台-需求规格说明书-v1.0.md](docs/智慧农业信息管理平台-需求规格说明书-v1.0.md)
- 概要设计说明书：[design/智慧农业信息管理平台-概要设计说明书-v1.0.docx](design/智慧农业信息管理平台-概要设计说明书-v1.0.docx)（同时提供 Markdown 源稿）
- 数据库初始化脚本：[database/smart_agriculture.sql](database/smart_agriculture.sql)（与 [design/database/smart_agriculture.sql](design/database/smart_agriculture.sql) 保持一致）
- 设计图与交付物索引：[design/README.md](design/README.md)

## 开发约定

- 前后端分离开发，前端通过 REST API 读写业务数据，通过 Socket.IO 接收实时环境和预警消息。
- 所有权限校验在服务端完成，前端菜单和按钮隐藏只用于体验优化。
- 环境数据由后端定时任务模拟生成并持久化；不接入真实传感器或外部天气数据。
- 环境数值单位：温度 ℃、湿度 %、光照 lx；面积单位亩；产量单位 kg。
- 真实 `.env`、`node_modules`、构建产物和日志文件不提交到 Git 仓库。

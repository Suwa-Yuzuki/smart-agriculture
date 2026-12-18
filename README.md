# 智慧农业信息管理平台

基于 Vue 3 与 Node.js 的智慧农业信息管理平台（专科毕业设计）。系统采用前后端分离架构，包含用户端与后台管理端，覆盖农场/区域、作物、种植批次、农事与采收、模拟设备、环境监测、阈值预警、实时推送和数据统计等业务。

## 技术栈

- 前端：Vue 3、Vite 5、Vue Router 4、Pinia 2、Element Plus、ECharts 5、Socket.IO Client、Axios
- 后端：Node.js、Express 4、Sequelize 6、MySQL 8.0+、Socket.IO、JWT、bcryptjs
- 数据库：MySQL（`smart_agriculture`）

## 目录结构

```text
smart-agriculture/
├── frontend/          # Vue 3 前端工程（已初始化，业务页面待实现）
├── backend/           # Express 后端工程（已初始化，目前提供健康检查接口）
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
- 前端与后端工程已初始化并安装依赖；前端可通过构建，后端健康检查可正常连接数据库。
- 认证、RBAC、业务 CRUD、环境模拟任务、预警引擎、Socket.IO 推送、统计页面等业务功能尚未实现，下一步按概要设计逐步开发。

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

# 智慧农业信息管理平台 V2.2

## Windows 一键启动

1. 下载 [Windows x64 便携总包](https://github.com/Suwa-Yuzuki/smart-agriculture/releases/download/V2.2.1/SmartAgriculture-Windows-x64.zip)，完整解压到可写目录。
2. 双击 `SmartAgriculture/Start.bat`，等待浏览器打开。首次自动建立数据库。用户端和管理端的实际地址显示在启动窗口中。
3. 普通用户为 `user1`，初始密码为 `User@123456`。管理员为 `admin`，初始密码为 `Admin@123456`，首次登录需修改。使用后回到启动窗口按回车键停止。

适用 Windows 10/11 x64，包含前端、后端、Node.js 和独立 MySQL，仅监听本机回环地址。若系统缺少 [Microsoft VC++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe)，请先安装。每次自动分配端口，无需输入电脑原有的 MySQL 密码。首次仅导入基础资料，重启沿用 `%LOCALAPPDATA%\SmartAgriculture\v2`。停止程序后可备份整个目录，内含密钥，请勿对外发送。

GitHub Packages 中的同一份 ZIP 为 OCI 文件包，可用 `oras pull ghcr.io/suwa-yuzuki/smart-agriculture:v2.2.1` 获取。双击运行只需要上面的 ZIP，无需 Docker。GitHub 自动生成的 Source code 压缩包用于开发，未包含运行时。

### 重新构建便携包

在 Windows x64 的 PowerShell 7 中准备 Node.js 26.15.0、对应的 LICENSE 文件和 MySQL Community Server 26.10.0 ZIP 解压目录，让 `node.exe`、`mysqld.exe` 位于 PATH。输出目录须为新目录。验证脚本在临时用户目录中测试首次初始化、两个登录入口、作物数据和重启持久化。

```powershell
./packaging/windows/build.ps1 -Output D:\AgriBuild -NodeLicense D:\node-LICENSE
Expand-Archive D:\AgriBuild\SmartAgriculture-Windows-x64.zip D:\AgriCheck
node packaging/windows/check.cjs D:\AgriCheck\SmartAgriculture
```

以下为开发版的配置与运行说明。

基于 Vue 3 与 Node.js 的智慧农业信息管理平台（专科毕业设计）。2.0 版本从“设备定时采样 + 阈值预警”重构为“农场配置版本 → 批次与农事 → 按日时间推进 → 自然/阈值预警 → 模拟报告审核 → 自动采收与统计”的完整业务闭环，包含用户端与管理端两个入口。

## V2.2 更新

- 用户端和管理端采用分组导航和功能搜索。首页集中展示农场概况、模拟进度、预警和报告待办，登录页提供三套 SVG 插画。
- 农场列表可切换卡片和表格。详情页提供分区导航，批次、监测、统计、审批和预警支持折叠筛选。
- 修正生长周期到期判断、人工采收与批次状态同步、报告作废后的批次状态，以及自动模拟遇到灾害前一天提醒时的暂停行为。
- 沿用 2.1 数据库结构和模拟算法版本。新建数据库请使用 [完整初始化脚本](database/smart_agriculture_v2.sql)。脚本包含基础资料和初始账号，在已有库中重复执行不会清空业务数据。

## 版本背景

2.1 是在 2.0 基础上的小版本更新：在不新增业务表的前提下，将“多配置版本/配置版本审批”收口为“每个农场唯一配置”，增加模拟前置审批、唯一外部气候侦测器与每区域侦测器、自动时间模拟与暂停/继续/修改生长周期/重置、灾害预警忽略后的再次提醒与灾害日锁定，并同步调整产量区间、批次可采收状态、环境监测范围与农事自动填报。引擎算法版本为 `sim-2.1.0`。

- 4 个主工作台：农场环境模拟与生长周期、种植模拟与环境配置、智能预警管理、农业数据统计分析
- 3 个数据视图：种植批次管理、农事与采收管理、环境监测数据管理
- 支撑层：审批与消息、认证与个人中心、用户/角色权限、系统配置/操作日志、作物档案与气候场景

## 技术栈

- 前端：Vue 3、Vite 5、Vue Router 4、Pinia 2、Element Plus、ECharts 5、Socket.IO Client、Axios
- 后端：Node.js、Express 4、Sequelize 6、MySQL 8.0+、Socket.IO、JWT、bcryptjs
- 数据库：`smart_agriculture_v2`（2.1 的 32 张业务表；旧库 `smart_agriculture` 保留不动）
- 部署形态：单实例 Node.js 进程，REST + Socket.IO + 进程内模拟 Worker；不引入 Redis/MQ

## 目录结构

```text
smart-agriculture/
├── frontend/          # Vue 3 前端（2.1 页面、路由、API 与共享组件）
├── backend/           # Express 后端（32 表模型、业务服务、Socket.IO、模拟引擎）
├── database/          # 2.1 数据库结构与 A/B/气候/RBAC 种子
│   ├── smart_agriculture_v2.sql
│   ├── schema_v2.sql
│   ├── seed_rbac.sql / seed_reference.sql
│   └── seeds/
├── docs/              # 2.0 需求/设计文档、2.1 更新日志、参考表 A/B
├── design/            # 2.0 概要设计说明书、8 张设计图与数据库设计资料
├── 模拟记录/          # 第一次至第三次端到端模拟记录与截图
├── 访问日志/          # 运行时生成：按客户端 IP 归档的访问日志（本机/各 IP 文件夹）
├── start-all.bat      # Windows 一键启动入口
├── start-all.ps1      # 启动控制台（固定状态栏 + 实时接口日志 + 自动打开检测 + 启停按钮）
├── .vscode/
├── .gitignore
└── README.md
```

## 2.1 核心能力

### 农场、区域与唯一配置

- 管理员新建农场时直接建立唯一生效配置；普通用户新建农场草稿并提交，管理员审批通过后建立唯一生效配置，不再生成“v1 空草稿”或“配置版本待审批”。
- 每个农场仅维护一份配置，前端不再显示版本号、版本状态、版本审批，也不提供“创建版本/提交版本”；区域、12 项阈值与侦测器修改直接作用于该唯一配置。配置只能在无活动模拟运行时维护。
- 区域按创建顺序固定追加 `[A区]`、`[B区]`、`[C区]`，与作物是否重名无关；面积受农场总面积约束；启用单活动批次约束时同一区域只能有一个 planned/growing/harvestable 批次。
- 删除当前配置要求农场没有种植批次和历史模拟运行记录；删除后不会自动生成新版本，需要时由用户手动重新创建。

### 模拟前置、时间推进与按日引擎

- 开始模拟前需满足：农场审批通过且存在唯一配置；所有区域已填写种植方式；至少存在一个 planned/growing 批次；农场配置 1 个外部气候侦测器且每个非露天区域配置 1 个区域模拟侦测器；最近一次模拟前置审批已通过且区域种植方案指纹未变化。区域或农场气候发生变化后审批自动失效，需要重新提交。
- 外部气候侦测器每农场最多 1 个，自动覆盖全部指标；每个非露天区域最多 1 个区域模拟侦测器；露天区域不允许新增区域侦测器；侦测器编码和名称留空时自动生成。
- 用户端开始模拟时只需填写生长周期（天）与随机种子，运行默认为自动时间推进；支持暂停、继续、暂停时修改生长周期、重置模拟。模拟过程中离开页面或刷新会自动请求暂停并保留进度，返回后可继续。
- 运行启动时固化唯一配置、气候快照、批次快照、随机种子和算法版本 `sim-2.1.0`。
- 输入文档 A 的 29 个城市四季气候与六类灾害概率；按季节-年份抽样灾害事件，提前 5 天生成预警；外部环境不虚构湿度和光照，受控环境不生成降雨量。
- 环境阈值预警按区域阈值与连续越限（默认 3 天）生成；人工气候和无土栽培免疫自然灾害/外部环境，设施栽培仍受影响。环境观测严格按外部/区域侦测器门控生成，监测列表可按 `environmentScope=external|facility` 分别查看露天环境与设施环境。
- 新预警不再自动处理，全部以 pending 生成；用户忽略后状态为 unhandled。自然灾害预警在提前 5 天生成后，若用户忽略，将在灾害发生日前一天（D-1）再次提醒并可再次处理；自动模拟在 D-1 提醒出现时自动暂停，处理后可继续（手动模拟由用户自行推进）。仍为 pending 的预警到达灾害发生日自动转为 unhandled 并锁定，之后不可再处理。D-1 仍存在未处理自然灾害预警时，管理端收到催办通知。
- 运行推进期间按文档 B 自动为批次填报农事记录（`source_type=simulation`、`simulation_run_id`）；重置运行会清理本次运行生成的环境观测、预警、自动填报农事与批次快照，并将参与本次运行的批次恢复为 planned。
- 生长状态：planned / growing / harvestable / harvested。有效生长周期使用运行生长周期（自动运行的目标天数或手动运行的已推进天数）；达到或超过批次启动时固化的作物生长周期时标为 harvestable，否则为 growing。运行结束只对 harvestable 批次估算调整产量；报告审核通过后仅 harvestable 批次变为 harvested 并生成自动采收。人工采收记录累计面积覆盖批次面积后，批次同步转为 harvested 并释放单活动批次占用；删除/调小人工采收记录导致覆盖面积不足且不存在模拟自动采收时，批次恢复到运行快照或农场当前日期对应的状态。
- 产量按“已处理预警取 10%—30%、未处理且影响产量的预警取 50%—70% 的最大减产率、不叠加”或 ±10% 浮动计算；依据启动时快照，不受之后主数据修改影响。

### 报告、审批与自动采收

- 报告生命周期：`draft → pending_review → approved / rejected / voided`。已提交后内容冻结；已驳回可补充摘要后重新提交；已通过和已作废为终态。
- 报告审核处理采收冲突：已有人工/历史自动采收时需逐批选择 `merge` 或 `append`，否则返回 409 冲突清单。报告作废时，本次运行内仍为 harvestable 且尚未转 harvested 的批次恢复为 growing，用户可在同一批次上继续推进/补录批次并重新出报告；已人工采收完成的批次保持 harvested。
- 审核通过后仅对报告内 `harvestable` 批次按“批次 + 运行”生成/更新自动采收（`source=simulation`），生长中批次不采收；可采收批次状态置 harvested，风险状态保留运行结果。
- 用户不能销毁已生成报告；仅管理员可物理销毁本人或管理端发起的草稿，销毁后运行置 voided，纠错另起运行。

### 其它模块

- 作物与气候：100 个分类、1000 条作物、12000 条适种条件、27042 条通用/城市种植方式推荐、8039 条文档 B 农事模板、29 个内置城市四季气候与六类灾害概率。
- 预警管理：新预警统一为 pending，由用户手动处理/忽略；支持 5 天前置自然灾害预警、阈值连续越限预警、忽略后 D-1 再次提醒、灾害日锁定及管理员催办。
- 通知与实时通信：审批、报告、催办等业务通知；Socket.IO 使用 JWT 鉴权，按 `user:{id}` / `admins` 房间定向推送。
- 仪表盘与审批中心：管理端首页展示待审模拟前置审批；审批中心分为农场申请、模拟审批、报告审核，模拟审批详情展示区域及种植方式。
- 统计与首页：统计只读取已通过报告、采收、农事、预警等业务数据；用户仅本人农场，管理员可查看全部并筛选。
- 旧设备、采样周期、阈值独立配置、种植计划等 v1 路由不再挂载；v1 数据库与旧文件保留作历史参考。

## 数据库与参考数据

- [`database/smart_agriculture_v2.sql`](database/smart_agriculture_v2.sql)：2.1 结构 + 全部种子，可重复执行。
- [`database/schema_v2.sql`](database/schema_v2.sql)：32 张表结构（70 个外键）。
- [`database/seeds/`](database/seeds/)：A/B、气候、权限与验证数据；含解析脚本、JSON 中间文件和种子说明。

实际导入规模：

| 数据项 | 行数 |
|---|---:|
| 作物分类 / 作物 | 100 / 1000 |
| 适种条件 | 12000（每作物 12 行） |
| 种植方式推荐 | 27042（通用 1910 + 城市推荐 25132） |
| 农事模板 | 8039（播种 1000 / 施肥 2938 / 灌溉 2153 / 除草 1948） |
| 内置气候场景 / 四季气候 / 灾害概率 | 29 / 116 / 116 |
| 权限 / 内置角色 / 初始用户 | 85 / 2 / 2 |

说明：设计 4.8 估算种植方式约 4.1 万条；文档 A 每城市仅给一个主推荐方式且不推荐城市不生成，实际按 27042 条入库。水生作物部分溶解氧/二氧化碳条件为不等式原文（mg/L），保留在 `raw_value` 与管理单位中。

## 本地运行

### 一键启动（Windows）

配置好 MySQL 并导入 2.1 数据库后，直接双击项目根目录的 [`start-all.bat`](start-all.bat)。脚本会：

- 检查 Node.js/npm，缺失时安装前后端依赖；
- 缺少 `.env` 时从 `.env.example` 复制；
- 打开“启动控制台”桌面窗口：顶部固定显示后端/前端状态、本机与局域网地址、操作按钮，下方独立滚动显示接口访问日志；
- 启动前检查 3000/5173：若是本平台已运行的实例则复用；若端口被其他程序占用，则自动改用后续空闲端口启动，并同步调整后端 PORT、前端 Vite 端口、Vite 代理目标、CORS 与页面地址，控制台状态栏会显示实际端口。控制台提供“启动服务/停止服务”按钮，本次托管启动的服务可在停止后重新启动，关闭窗口时也会自动停止；
- 等待服务就绪后先检测网站是否已在浏览器/Vite 连接中打开：已打开则不再打开新页面，未打开时才自动打开登录页（可用 `--no-browser` 关闭自动打开）。

#### 访问日志与 IP 归档

接口访问日志写入 `backend/logs/access.log`（汇总，供控制台实时显示），同时按来源 IP 归档到项目根目录：

```text
访问日志/
├── 本机/访问日志.txt          # 本机或本机局域网 IP 发起的请求
├── 172.20.10.3/访问日志.txt   # 同一网络其他设备，按真实来源 IP 分文件夹
└── ...
```

每行日志包含：

```text
IP=172.20.10.3 | 时区=Asia/Tokyo (UTC+09:00) | 时间=2026-12-20 16:55:39 | 接口=POST /api/farms | 行为=创建农场申请 | 设备=电脑 | 范围=非本机 | 操作人=user1 | 参数=name=示例农场 | 状态=200 | 耗时=20.5ms
```

- 前端会把客户端时区通过 `X-Client-Timezone` 传给后端，时间按客户端时区显示；
- Vite 代理会把真实来源 IP 通过 `X-Forwarded-For` 传给后端，后端使用 `trust proxy` 记录真实 IP（本机、本机局域网 IP 归入“本机”）；
- 行为由后端路由翻译为中文动作，参数做摘要且自动排除密码、令牌等敏感字段；
- 关闭启动器会立即清空控制台里的实时日志显示，下一次启动只显示本次启动后的新请求；`访问日志` 中的文件日志保留。

#### 局域网访问

前端 Vite 默认监听 `0.0.0.0:5173`，端口被占用时会由启动控制台改用后续空闲端口；启动控制台会自动检测当前局域网 IPv4，并在顶部显示 `http://<局域网IP>:<实际端口>/login`。首次使用时，控制台会提示以管理员权限添加一条对应实际端口的 Windows 防火墙规则，放行专用/域网络的 TCP；同意一次后同一网络设备即可访问网站。若跳过授权，可点击控制台右上角“局域网访问”重试，或手动执行（把端口替换为控制台显示的实际端口）：

```powershell
netsh advfirewall firewall add rule name="SmartAgriculture2.0-LAN-5173" dir=in action=allow protocol=TCP localport=5173 profile=private,domain remoteip=localsubnet enable=yes
```

后端 CORS 也会自动合并当前前端端口与局域网地址；`.env` 中已包含本机默认地址，若更换网络或需要固定地址，可在 `CORS_ORIGIN` 中追加 `http://<新的局域网IP>:<实际端口>`。若默认端口上残留旧前端但后端无法复用时，控制台会自动改用新端口启动前端，不会因为旧进程占着端口而无法启动。

可选参数：`--no-browser`（不自动打开浏览器）、`--no-firewall`（不弹出防火墙授权提示）。保持启动控制台窗口打开；关闭窗口会停止本次启动器托管的后端/前端服务。

### 1. 准备数据库

要求 MySQL 8.0+、Node.js 18 LTS 及以上。以下命令会把 2.1 结构和种子导入 `smart_agriculture_v2`（不删除旧库 `smart_agriculture`）：

```powershell
mysql -u root -p --default-character-set=utf8mb4 < database/smart_agriculture_v2.sql
```

从 2.0 升级已有数据库时，先备份 `smart_agriculture_v2`，再执行：

```powershell
cd backend
npm install
npm run migrate:2.1
```

迁移脚本会补充 2.1 字段与枚举、将侦测器收口为每区域 0/1 个和每农场 0/1 个外部气候侦测器、补齐已处理预警产量区间配置、清理未被历史运行/审批引用的冗余配置版本，并将现有区域显示名按创建顺序统一为 `[A区]/[B区]/[C区]`（同时同步配置快照）。

数据库连接配置位于 `backend/.env`：

```dotenv
DB_NAME=smart_agriculture_v2
DB_USER=root
DB_PASSWORD=root
DB_TIMEZONE=+08:00
```

### 2. 启动后端

```powershell
cd backend
npm install
Copy-Item .env.example .env
# 按本机环境修改 .env 中的数据库连接、JWT_SECRET、CORS_ORIGIN 等
npm run dev
```

默认监听 `http://127.0.0.1:3000`，健康检查：

```text
GET http://127.0.0.1:3000/api/health
```

模拟 Worker 由 `simulationRunService` 加载时自动启动，并在启动时扫描 `running` 且 `mode=auto` 的运行继续推进；每个模拟日默认间隔 1000ms，便于观察进度并在预警弹窗出现时暂停/处理，可通过环境变量 `SIMULATION_STEP_INTERVAL_MS` 调整（测试可设为 0），测试时可用环境变量 `SIMULATION_WORKER_DISABLED=true` 关闭。

### 3. 启动前端

```powershell
cd frontend
npm install
npm run dev
```

开发服务器默认 `http://127.0.0.1:5173`，`/api` 与 `/socket.io` 代理到 `127.0.0.1:3000`。启动控制台会自动通过 `SMART_AGRI_BACKEND_PORT` 把实际后端端口传给 Vite 代理。生产构建：

```powershell
npm run build
npm run lint
```

入口：

- 用户端登录：`http://127.0.0.1:5173/login`
- 用户端注册：`http://127.0.0.1:5173/register`
- 管理端登录：`http://127.0.0.1:5173/admin/login`

### 初始账号

- 管理员：`admin / Admin@123456`。首次登录会被强制跳转到个人中心修改密码，修改后重新登录。
- 普通用户：`user1 / User@123456`（已激活，可直接进入用户端）。
- 用户注册后自动关联普通用户角色；管理端入口要求 admin 角色及管理端菜单权限。

## 权限与接口

- 后端路由同时校验 JWT、角色、权限码和农场归属；普通用户只能访问本人农场，管理员可访问全部。
- 权限码示例：`farm:view`、`farm:create`、`region:manage`、`farm-config:submit`、`simulation:start`、`simulation:advance`、`warning:handle`、`report:submit`、`report:review`、`approval:review`、`statistics:view`、`data:view-all`。
- REST 接口按主题挂载：`/api/auth`、`/api/system`、`/api/users`、`/api/roles`、`/api/permissions`、`/api/crop-categories`、`/api/crops`、`/api/climate-locations`、`/api/farms`、`/api/farm-regions`、`/api/farm-config-versions`、`/api/approvals`、`/api/planting-batches`、`/api/farming-records`、`/api/harvest-records`、`/api/simulation-runs`、`/api/simulation-reports`、`/api/warnings`、`/api/environment-observations`、`/api/statistics`、`/api/dashboard`、`/api/notifications`、`/api/system-configs`、`/api/operation-logs`。2.1 新增或调整的接口包括：`GET /api/farms/:id/simulation-readiness`、`POST /api/farms/:id/simulation-approval`、`POST /api/simulation-runs/:id/pause|resume|reset`、`PATCH /api/simulation-runs/:id/duration`、`DELETE /api/farm-config-versions/:id`。
- Socket.IO 事件：`approval:update`、`simulation:progress`、`simulation:completed`、`warning:new`、`warning:update`、`warning:handled`、`warning:reminded`、`warning:repopup`、`report:submitted`、`report:reviewed`、`notification:new`。
- 详细接口与字段见 [`design/智慧农业信息管理平台-概要设计说明书-v2.0.docx`](design/智慧农业信息管理平台-概要设计说明书-v2.0.docx) 第 5 章；环境观测/统计/首页字段说明见 [`docs/环境观测-统计-首页接口字段说明-v2.0.md`](docs/环境观测-统计-首页接口字段说明-v2.0.md)。

## 验证

后端：

```powershell
cd backend
npm run test:engine        # 模拟引擎纯逻辑测试，25 项通过
npm run test:simulation    # 真实 MySQL 端到端模拟流程回归（232 项断言）
npm run test:2.1           # 2.1 配置/审批/侦测器/暂停继续/重置/预警端到端测试（106 项断言）
```

前端：

```powershell
cd frontend
npm run lint
npm run build
```

V2.2 本轮验证结果：

- 模拟引擎自测 25/25 通过：随机种子复现、季节灾害 5 天预警、人工气候/无土免疫、外部/受控指标边界、连续越限去重、已处理 10%—30%/未处理 50%—70% 减产不叠加、pending 结束转 unhandled 等。
- 模拟流程回归 232 项断言通过（手动/自动推进、预警处理、报告提交/冲突 merge+append/审核、销毁、驳回重提、复算、跨用户权限、用户端草稿 canDestroy、报告作废后 harvestable 批次恢复 growing 等）。
- 2.1 端到端测试 106 项断言通过（管理员/普通用户农场唯一配置、区域 A/B/C 命名、配置删除与重建、外部/区域侦测器、模拟前置审批及失效重提、自动时间推进、暂停/修改周期/继续/重置、环境 external/facility 范围、自动填报农事、等周期可采收、可采收批次与报告审批、人工采收批次释放、结束转未处理、D-1 提醒、灾害日锁定、忽略后重新处理）。
- 前端 `npm run lint` 与 `npm run build` 通过。

端到端模拟记录保存在 `模拟记录/`：第一次（1.0）为 [`智慧农业信息管理平台-模拟记录.docx`](模拟记录/第一次模拟/智慧农业信息管理平台-模拟记录.docx)；第二次（2.0）为 [`智慧农业信息管理平台-2.0模拟记录.docx`](模拟记录/第二次模拟/智慧农业信息管理平台-2.0模拟记录.docx)；第三次（2.1）为 [`智慧农业信息管理平台-2.1模拟记录.docx`](模拟记录/第三次模拟/智慧农业信息管理平台-2.1模拟记录.docx)（Markdown 源文件：[`智慧农业信息管理平台-2.1模拟记录.md`](模拟记录/第三次模拟/智慧农业信息管理平台-2.1模拟记录.md)）。各记录对应的截图均位于同目录的 `screenshots/`。

## 文档

- 2.1 小版本更新日志：[docs/智慧农业信息管理平台2.1小版本更新日志（优化版）.docx](docs/智慧农业信息管理平台2.1小版本更新日志（优化版）.docx)
- 需求规格说明书：[docs/智慧农业信息管理平台-需求规格说明书-v2.0.docx](docs/智慧农业信息管理平台-需求规格说明书-v2.0.docx)
- 概要设计说明书：[design/智慧农业信息管理平台-概要设计说明书-v2.0.docx](design/智慧农业信息管理平台-概要设计说明书-v2.0.docx)
- 使用说明：[docs/智慧农业信息管理平台-使用说明-v2.0.docx](docs/智慧农业信息管理平台-使用说明-v2.0.docx)
- 系统设计图集：[docs/智慧农业信息管理平台-系统设计图集-v2.0.docx](docs/智慧农业信息管理平台-系统设计图集-v2.0.docx)
- 作物参考表 A：[docs/农作物分类与作物档案参考表（附代表城市气候与灾害统计）.docx](docs/农作物分类与作物档案参考表（附代表城市气候与灾害统计）.docx)
- 农事记录表 B：[docs/农作物农事记录表（1000种作物·按亩用量）.docx](docs/农作物农事记录表（1000种作物·按亩用量）.docx)

## 边界与说明

- V2.2 当前只做后台代码模拟，不接入真实传感器、物联网、MQTT、硬件网关、设备控制、实时气象 API 或第三方农业平台；页面上的“模拟”标识必须保留。
- 不含移动 App/小程序、多组织租户、订单支付、病虫害识别、自动灌溉/控制、短信/公众号、报表导出；P1 项（如作物档案维护、批次农事计划生成、操作日志查询等）按当前实现提供或保留为后续增强。
- 文档 A/B 是参考数据源；AI/导入的中间 JSON、种子校验与导入说明位于 `database/seeds/`。
- 真实 `.env`、`node_modules`、构建产物与日志不提交到 Git 仓库。

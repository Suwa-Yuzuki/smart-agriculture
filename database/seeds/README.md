# smart_agriculture_v2 种子与校验说明

本目录由 `build_seeds.py` 从 `docs/` 下的文档A（v1.4）与文档B（v1.0）生成，供 `database/smart_agriculture_v2.sql` 与后端 Sequelize 模型使用。不修改 `smart_agriculture` 旧库。

## 文件

| 文件 | 说明 |
| --- | --- |
| `build_seeds.py` | 解析文档A/B、生成中间 JSON 与 SQL 的脚本（Python + python-docx） |
| `seed_rbac.sql` | 内置角色、用户、85 项权限、角色授权、9 项系统配置（`database/seed_rbac.sql` 为同一内容的根目录副本） |
| `seed_reference.sql` | 100 分类、1000 作物、12000 条件、27042 种植方式推荐、29 城市、116 四季气候、116 灾害概率、8039 农事模板（`database/seed_reference.sql` 为同一内容的根目录副本） |
| `*_*.json` | 规范化中间数据（crop_categories / crops / crop_conditions / crop_planting_methods / crop_operation_templates / climate_* / permissions） |
| `seed_validation.json` | 生成期校验结果、数量、说明与未解析/解析差异记录 |
| `verify_db.js` | 对实际库与 Sequelize 模型做回归校验，输出 `verification_result.json` |
| `verification_result.json` | 实际导入后的各表行数、权限/登录兼容性、关联别名、断言结果 |

## 初始化与重复执行

```powershell
# 一键建库、32 张表、全部种子（可重复执行；不会删除旧库 smart_agriculture）
mysql -uroot -proot --default-character-set=utf8mb4 < database/smart_agriculture_v2.sql

# 也可在已有库上单独重跑种子
mysql -uroot -proot --default-character-set=utf8mb4 smart_agriculture_v2 < database/seeds/seed_rbac.sql
mysql -uroot -proot --default-character-set=utf8mb4 smart_agriculture_v2 < database/seeds/seed_reference.sql

# 校验实际库与模型
node database/seeds/verify_db.js

# 重新解析文档并生成种子（需要 python-docx）
python database/seeds/build_seeds.py
```

- 结构脚本：`database/schema_v2.sql`（32 张表；`farms.active_config_version_id` 循环外键使用条件 DDL，重复执行不报错）。
- 种子策略：分类/作物/条件/模板/气候等按自然键 `UPDATE + INSERT` 幂等写入并保留已有主键；`crop_planting_methods` 无下游外键，采用清空重灌，保证推荐集合与文档一致。
- **注意**：重跑 `seed_rbac.sql` 会把 `admin`、`user1` 的密码重置为种子初始密码并恢复 `must_change_password`（admin=1、user1=0），同时把 `admin`/`user` 角色权限恢复为初始固定集合；`user_roles` 只保证内置两个账号的关联，不清除其他用户角色。

## 种子规模（实际导入后）

| 表 | 行数 |
| --- | --- |
| crop_categories | 100 |
| crops | 1000 |
| crop_conditions | 12000（每作物固定12行） |
| crop_planting_methods | 27042（通用 1910 + 城市推荐 25132） |
| crop_operation_templates | 8039（播种1000 / 施肥2938 / 灌溉2153 / 除草1948） |
| climate_locations | 29（全部内置） |
| climate_season_profiles | 116 |
| climate_hazard_profiles | 116 |
| permissions | 85（菜单 30：用户端13 + 管理端17；API 55） |
| roles / users | 2 / 2 |
| user_roles / role_permissions | 2 / 128（admin 85 + user 43） |
| system_configs | 9 |

## 内置账号与配置

- `admin / Admin@123456`，`must_change_password=1`，角色 `admin`（全部 85 项权限）。
- `user1 / User@123456`，`must_change_password=0`，姓名“示范用户”，角色 `user`（13 个用户端菜单 + 30 个普通用户 API；不含管理端、审批、审核/催办、配置、用户角色、`crop:manage`、`climate:manage`、`data:view-all`、`log:view`、`notification:manage`，含 `notification:view`、`dashboard:view`、`simulation:replay`）。
- 系统配置键：`platform_name`、`warning_reminder_hours`、`env_warning_consecutive_days`、`yield_fluctuation_pct`、`unhandled_loss_min_pct`、`unhandled_loss_max_pct`、`auto_handling_probability_pct`、`single_active_batch_enforced`、`generic_variety_terms`（“、”分隔）。
- 权限菜单路由按约定写入 `permissions.route_path`；API 权限按业务归属挂在对应菜单下，`portal` 为 `user`/`admin`/`common`。

## 解析说明与差异

1. 文档A气候表城市名“东莞市”“景洪（西双版纳）”按设计 29 城市名称规范为“东莞”“景洪”，与种植方式城市推荐文本匹配；`climate_locations.description` 记录原名。
2. 气候表“地面气压”原单位为 hPa，设计存储单位为 kPa，已除以 10（如 943.0 hPa → 94.30 kPa）。
3. 适种条件数值型存 `min_value/max_value/unit` 并保留 `raw_value`；`water/soil/nutrient` 仅存 `raw_value`。36 种水生作物的氧气/二氧化碳为不等式（如“溶解氧≥5 mg/L”“游离CO₂≤20 mg/L”），解析为单侧下限/上限并保留 mg/L 单位。
4. 种植方式只保存实际推荐关系：通用方式列出适用项，城市推荐为每城市 1 个主推荐，不推荐城市不生成记录。实际 27042 条，低于设计 4.8 的“约 4.1 万条”估算，以解析结果为准。
5. 文档B模板按分号条目逐条解析，共 8039 条；多物料施肥（如“商品有机肥 500 kg/亩 + 复合肥 20 kg/亩”）合并一行，`material` 用“+”连接物料、`amount_per_mu` 为合计（520），逐物料明细需回查文档B或中间 JSON。播种量全部为空、除草 `amount_per_mu=0` 且物料为“人工/机械除草”；44 条“—（无需施肥/除草）”说明保留为 day_offset=0、amount=0 的模板。
6. 生成期 `seed_validation.json` 的 `anomalies` 为 0；`verification_result.json` 的断言全部通过（退出码 0）。

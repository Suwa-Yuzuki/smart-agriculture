# -*- coding: utf-8 -*-
"""从文档A/B与概要设计生成 2.0 数据库种子。

用法（在项目根目录）:
    python database/seeds/build_seeds.py

输出:
    database/seeds/*.json            规范化中间数据（审计用）
    database/seeds/seed_rbac.sql     RBAC、内置用户、系统配置
    database/seeds/seed_reference.sql 文档A/B、29城市与农事模板
    database/smart_agriculture_v2.sql 结构 + 全部种子（可一键初始化）
    database/seeds/seed_validation.json 生成期校验结果

只读文档A/B，不修改原始文件。所有 SQL 可重复执行（自然键 upsert /
对未被引用的推荐与关联子表采用清空重灌）。
"""
from __future__ import annotations

import glob
import json
import os
import re
import sys
from collections import Counter, OrderedDict
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP

import docx

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.abspath(os.path.join(HERE, '..', '..'))
DOCS = os.path.join(PROJECT, 'docs')
DBDIR = os.path.dirname(HERE)

# ---------------------------------------------------------------------------
# 常量与版本
# ---------------------------------------------------------------------------
REF_A = 'A:v1.4'
REF_B = 'B:v1.0'

# 固定 12 项适种条件（顺序即 sort_order）
CONDITION_DEFS = [
    ('temperature', '温度', '℃', True),
    ('humidity', '湿度', '%', True),
    ('light', '光照', 'lx', True),
    ('water', '水分', None, False),
    ('soil', '土壤', None, False),
    ('nutrient', '养分', None, False),
    ('oxygen', '氧气', '%', True),
    ('co2', '二氧化碳', 'ppm', True),
    ('pressure', '气压', 'kPa', True),
    ('ph', 'pH', None, True),
    ('wind_speed', '风速', 'm/s', True),
    ('rainfall', '降雨量', 'mm', True),
]
CONDITION_LABELS = {item[0]: item[1] for item in CONDITION_DEFS}
CONDITION_ORDER = {item[0]: index + 1 for index, item in enumerate(CONDITION_DEFS)}
NUMERIC_CONDITIONS = {item[0] for item in CONDITION_DEFS if item[3]}

METHOD_CODE = OrderedDict([
    ('露天种植', 'open_field'),
    ('设施栽培', 'protected_cultivation'),
    ('人工气候干预种植', 'climate_controlled'),
    ('水培', 'hydroponics'),
    ('气雾栽培', 'aeroponics'),
    ('基质栽培', 'substrate'),
])
METHOD_CODE_VALUES = list(METHOD_CODE.values())

SEASONS = ['spring', 'summer', 'autumn', 'winter']
SEASON_CN = {'spring': '春季', 'summer': '夏季', 'autumn': '秋季', 'winter': '冬季'}

# 文档A气候表使用“东莞市/景洪（西双版纳）”，设计第3.6节29城市使用“东莞/景洪”；
# 统一种子名称以便与种植方式城市推荐和前端城市列表一致。
CITY_ALIAS = {
    '东莞市': '东莞',
    '景洪（西双版纳）': '景洪',
}
CITY_ORDER = [
    '漠河', '塔河', '呼玛', '哈尔滨', '长春', '沈阳', '北京', '济南', '郑州',
    '上海', '武汉', '东莞', '海口', '景洪', '湛江', '乌鲁木齐', '银川',
    '呼和浩特', '拉萨', '格尔木', '那曲', '杭州', '成都', '西安', '兰州',
    '西宁', '吐鲁番', '喀什', '敦煌',
]

# 内置用户与密码散列（bcrypt cost=10）
ADMIN_PASSWORD_HASH = '$2a$10$oYBIraepTd1aEfvKlLNHsuqUqNIDKe03pJOE8V3ddbrDFVb3016BG'  # Admin@123456
USER1_PASSWORD_HASH = '$2a$10$jKIevBYoui7BRbiYP2/UDuEQ82r.twcFk4uoubmS..7NrU42MPvgS'  # User@123456

GENERIC_TERMS = '、'.join([
    '地方品种', '早熟类型', '中熟类型', '晚熟类型', '早熟品种', '中熟品种',
    '晚熟品种', '鲜食品种', '加工品种', '糖用类型',
])

# ---------------------------------------------------------------------------
# 权限定义（2.0 菜单 + API）
# ---------------------------------------------------------------------------
# (code, name, type, portal, parent_code, route_path, component, icon, sort, description)
USER_MENUS = [
    ('user:dashboard', '首页', '/user/home', 'HomeFilled', 1),
    ('user:simulation', '农场环境模拟与生长周期', '/user/farms', 'Histogram', 2),
    ('user:farms', '农场申请与配置版本', '/user/farms', 'OfficeBuilding', 3),
    ('user:sim-config', '种植模拟与环境配置', '/user/simulation-config', 'Setting', 4),
    ('user:batches', '种植批次管理', '/user/batches', 'Calendar', 5),
    ('user:farming', '农事与采收管理', '/user/farming-harvest', 'Tools', 6),
    ('user:environment', '环境监测数据管理', '/user/environment-observations', 'Sunny', 7),
    ('user:warnings', '智能预警管理', '/user/warnings', 'Bell', 8),
    ('user:reports', '模拟报告', '/user/reports', 'Document', 9),
    ('user:statistics', '农业数据统计分析', '/user/statistics', 'TrendCharts', 10),
    ('user:notifications', '通知消息', '/user/notifications', 'Message', 11),
    ('user:crops', '作物档案与气候场景', '/user/reference', 'Grape', 12),
    ('user:profile', '个人中心', '/user/profile', 'User', 13),
]
ADMIN_MENUS = [
    ('admin:dashboard', '系统首页', '/admin/home', 'HomeFilled', 1),
    ('admin:approvals', '审批中心', '/admin/approvals', 'Stamp', 2),
    ('admin:farms', '农场管理', '/admin/farms', 'OfficeBuilding', 3),
    ('admin:batches', '种植批次管理', '/admin/batches', 'Calendar', 4),
    ('admin:farming', '农事与采收管理', '/admin/farming-harvest', 'Tools', 5),
    ('admin:sim-config', '种植模拟与环境配置', '/admin/simulation-config', 'Setting', 6),
    ('admin:environment', '环境监测数据管理', '/admin/environment-observations', 'Sunny', 7),
    ('admin:warnings', '智能预警管理', '/admin/warnings', 'Bell', 8),
    ('admin:reports', '模拟报告审核', '/admin/reports', 'DocumentChecked', 9),
    ('admin:statistics', '农业数据统计分析', '/admin/statistics', 'TrendCharts', 10),
    ('admin:crops', '作物档案管理', '/admin/crops', 'Grape', 11),
    ('admin:climates', '气候场景管理', '/admin/climates', 'Location', 12),
    ('admin:users', '用户管理', '/admin/users', 'UserFilled', 13),
    ('admin:roles', '角色权限管理', '/admin/roles', 'Lock', 14),
    ('admin:config', '系统配置', '/admin/system-configs', 'SetUp', 15),
    ('admin:logs', '操作日志', '/admin/operation-logs', 'Tickets', 16),
    ('admin:notifications', '通知消息', '/admin/notifications', 'Message', 17),
]

# (code, name, portal, parent_code, description)
API_PERMISSIONS = [
    ('farm:view', '查看农场', 'common', 'user:farms', '查看本人或全部农场'),
    ('farm:create', '创建农场', 'common', 'user:farms', '新建农场申请'),
    ('farm:update', '编辑农场', 'common', 'user:farms', '修改农场资料并生成配置版本'),
    ('farm:submit', '提交农场申请', 'user', 'user:farms', '提交农场审批'),
    ('region:manage', '管理区域', 'common', 'user:farms', '新增、编辑、删除区域'),
    ('farm-config:submit', '提交配置版本', 'common', 'user:farms', '提交农场配置版本审批'),
    ('batch:view', '查看批次', 'common', 'user:batches', '查询种植批次'),
    ('batch:manage', '管理批次', 'common', 'user:batches', '新增、编辑、删除批次'),
    ('farming:view', '查看农事', 'common', 'user:farming', '查询农事记录'),
    ('farming:manage', '管理农事', 'common', 'user:farming', '新增、编辑、删除农事记录'),
    ('harvest:view', '查看采收', 'common', 'user:farming', '查询采收记录'),
    ('harvest:manage', '管理采收', 'common', 'user:farming', '新增、编辑、删除人工采收记录'),
    ('simulation:view', '查看模拟与环境观测', 'common', 'user:simulation', '查看模拟运行进度、环境观测与历史'),
    ('simulation:start', '启动模拟运行', 'common', 'user:simulation', '开始自动或手动时间推进'),
    ('simulation:advance', '推进模拟运行', 'common', 'user:simulation', '手动推进模拟日期'),
    ('simulation:finish', '结束模拟运行', 'common', 'user:simulation', '结束运行并生成报告草稿'),
    ('simulation:replay', '复现模拟运行', 'common', 'user:simulation', '按种子、配置与快照复现模拟序列'),
    ('warning:view', '查看预警', 'common', 'user:warnings', '查询预警与详情'),
    ('warning:handle', '处理预警', 'user', 'user:warnings', '处理或不处理预警'),
    ('warning:remind', '催办预警', 'admin', 'admin:warnings', '对超时未处理预警发送催办'),
    ('report:view', '查看模拟报告', 'common', 'user:reports', '查看模拟报告与审核结果'),
    ('report:edit', '编辑报告说明', 'user', 'user:reports', '补充草稿或已驳回报告的摘要'),
    ('report:submit', '提交报告审核', 'user', 'user:reports', '提交或重新提交模拟报告'),
    ('report:review', '审核模拟报告', 'admin', 'admin:reports', '通过、驳回或作废模拟报告'),
    ('report:remind', '提醒提交报告', 'admin', 'admin:reports', '对未提交报告发送提醒'),
    ('report:destroy', '销毁管理员来源报告草稿', 'admin', 'admin:reports', '仅可销毁管理员来源运行生成的草稿'),
    ('approval:view', '查看审批', 'admin', 'admin:approvals', '查看农场、配置版本与报告审批'),
    ('approval:review', '审批审核', 'admin', 'admin:approvals', '审核农场申请、配置版本与报告'),
    ('statistics:view', '查看统计', 'common', 'user:statistics', '查看农业数据统计分析'),
    ('crop:view', '查看作物档案', 'common', 'user:crops', '查询作物分类、档案、条件、方式与模板'),
    ('crop:manage', '维护作物档案', 'admin', 'admin:crops', '维护作物分类、档案、条件、方式与模板'),
    ('climate:view', '查看气候场景', 'common', 'user:crops', '查询内置城市与可见自定义气候场景'),
    ('climate:manage', '管理气候场景', 'admin', 'admin:climates', '维护自定义气候场景与四季气候、灾害概率'),
    ('config:view', '查看系统配置', 'admin', 'admin:config', '查看系统配置'),
    ('config:update', '修改系统配置', 'admin', 'admin:config', '修改系统配置'),
    ('log:view', '查看操作日志', 'admin', 'admin:logs', '查询操作日志'),
    ('user:view', '查看用户', 'admin', 'admin:users', '查询用户列表与详情'),
    ('user:create', '新建用户', 'admin', 'admin:users', '新增用户并分配角色'),
    ('user:update', '编辑用户', 'admin', 'admin:users', '编辑用户资料'),
    ('user:status', '启停用户', 'admin', 'admin:users', '启用或停用用户'),
    ('user:assign-role', '分配用户角色', 'admin', 'admin:users', '为用户分配角色'),
    ('user:reset-password', '重置用户密码', 'admin', 'admin:users', '重置临时密码并强制改密'),
    ('role:view', '查看角色', 'admin', 'admin:roles', '查询角色与权限'),
    ('role:create', '新建角色', 'admin', 'admin:roles', '新增自定义角色'),
    ('role:update', '编辑角色', 'admin', 'admin:roles', '编辑角色名称、说明与状态'),
    ('role:delete', '删除角色', 'admin', 'admin:roles', '删除未被使用的自定义角色'),
    ('role:assign-permission', '分配角色权限', 'admin', 'admin:roles', '为角色分配权限'),
    ('permission:view', '查看权限树', 'admin', 'admin:roles', '查看权限树'),
    ('profile:view', '查看个人资料', 'common', 'user:profile', '查看本人资料'),
    ('profile:update', '修改个人资料', 'common', 'user:profile', '修改本人姓名、手机号、邮箱'),
    ('profile:password', '修改本人密码', 'common', 'user:profile', '修改本人密码'),
    ('data:view-all', '查看全平台数据', 'admin', 'admin:statistics', '数据范围标识：查看全部用户数据'),
    ('dashboard:view', '查看首页', 'common', 'user:dashboard', '查看用户端/管理端首页数据'),
    ('notification:view', '查看通知', 'common', 'user:notifications', '查看本人通知与未读数'),
    ('notification:manage', '发送报告提交提醒', 'admin', 'admin:notifications', '管理端提醒未提交报告'),
]

# 普通用户角色默认授予的 API 权限（管理端、审批/审核/配置/用户角色/数据全量等除外）
USER_ROLE_API_CODES = [
    'farm:view', 'farm:create', 'farm:update', 'farm:submit', 'region:manage',
    'farm-config:submit',
    'batch:view', 'batch:manage',
    'farming:view', 'farming:manage', 'harvest:view', 'harvest:manage',
    'simulation:view', 'simulation:start', 'simulation:advance', 'simulation:finish',
    'simulation:replay',
    'warning:view', 'warning:handle',
    'report:view', 'report:edit', 'report:submit',
    'statistics:view', 'crop:view', 'climate:view',
    'profile:view', 'profile:update', 'profile:password',
    'dashboard:view', 'notification:view',
]
USER_ROLE_MENU_CODES = [item[0] for item in USER_MENUS]

SYSTEM_CONFIGS = [
    ('platform_name', '智慧农业信息管理平台', '平台名称，显示于登录页与系统标题'),
    ('warning_reminder_hours', '48', '预警催办等待时限（小时），默认48'),
    ('env_warning_consecutive_days', '3', '环境指标连续越限达到该天数后生成阈值预警'),
    ('yield_fluctuation_pct', '10', '无未处理减产预警时，产量在预计值上下的浮动比例（%）'),
    ('unhandled_loss_min_pct', '50', '存在未处理且影响产量的预警时单批最小减产比例（%）'),
    ('unhandled_loss_max_pct', '60', '存在未处理且影响产量的预警时单批最大减产比例（%）'),
    ('auto_handling_probability_pct', '50', '自动模式中新预警被随机判定为已处理的概率（%）'),
    ('single_active_batch_enforced', 'true', '为 true 时同一区域只允许一个未采收活动批次'),
    ('generic_variety_terms', GENERIC_TERMS, '品种泛化词集合，顿号分隔'),
]


# ---------------------------------------------------------------------------
# 工具
# ---------------------------------------------------------------------------
def find_doc(size: int) -> str:
    matches = [path for path in glob.glob(os.path.join(DOCS, '*.docx')) if os.path.getsize(path) == size]
    if len(matches) != 1:
        raise RuntimeError(f'无法唯一定位大小 {size} 的文档，匹配 {matches}')
    return matches[0]


def clean(text: str) -> str:
    return re.sub(r'\s+', ' ', (text or '').replace('\u3000', ' ')).strip()


def to_num(value: str):
    value = clean(value).replace(',', '')
    number = float(value)
    return round(number, 2)


def sql_literal(value) -> str:
    if value is None:
        return 'NULL'
    if isinstance(value, bool):
        return '1' if value else '0'
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return f'{Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)}'
    text = str(value)
    if text == '':
        return "''"
    text = text.replace('\\', '\\\\').replace("'", "''").replace('\r', ' ').replace('\n', ' ')
    return "'" + text + "'"


def sql_values(rows, chunk=300):
    for start in range(0, len(rows), chunk):
        # rows 中每项已是完整 SQL 行值（如 "('a','b')"），不可再逐字符处理
        yield ',\n'.join(rows[start:start + chunk])


def sql_insert(table, columns, rows, chunk=300):
    if not rows:
        return ''
    lines = [f'INSERT INTO `{table}` (' + ','.join(f'`{col}`' for col in columns) + ') VALUES']
    parts = []
    for index, chunk_text in enumerate(sql_values(rows, chunk)):
        if index:
            parts.append(',\n' + chunk_text)
        else:
            parts.append(chunk_text)
    return lines[0] + '\n' + ''.join(parts) + ';\n'


def sql_temp_insert(table, columns, rows, chunk=300):
    return sql_insert(table, columns, rows, chunk)


def temp_drop(name):
    return f'DROP TEMPORARY TABLE IF EXISTS `{name}`;\n'


# ---------------------------------------------------------------------------
# 文档A解析
# ---------------------------------------------------------------------------
def parse_doc_a():
    doc = docx.Document(find_doc(333729))
    anomalies = []

    # 分类总览表
    cat_table = doc.tables[1]
    categories = []
    for row in cat_table.rows[1:]:
        cells = [clean(cell.text) for cell in row.cells]
        if len(cells) != 4:
            anomalies.append(f'分类表列数异常: {cells}')
            continue
        categories.append({
            'sortNo': int(cells[0]),
            'name': cells[1],
            'description': cells[2],
            'cropCount': int(cells[3]),
            'referenceVersion': REF_A,
            'status': 'active',
        })
    if len(categories) != 100:
        anomalies.append(f'分类数量 {len(categories)} != 100')
    if sum(c['cropCount'] for c in categories) != 1000:
        anomalies.append('分类作物数量合计 != 1000')

    # 作物明细表：表3..102 与分类顺序一一对应
    crops = []
    conditions = []
    methods = []
    crop_tables = list(range(3, 103))
    if len(categories) != len(crop_tables):
        raise RuntimeError('分类数与作物明细表数不一致')

    method_general_count = 0
    method_city_count = 0
    inequality_conditions = []
    for cat_index, table_index in enumerate(crop_tables):
        category = categories[cat_index]
        table = doc.tables[table_index]
        rows = table.rows[1:]
        if len(rows) != 10:
            anomalies.append(f'分类 {category["name"]} 作物数 {len(rows)} != 10')
        for row in rows:
            # 适种条件保留换行（单独从 row.cells[3].text 读取），其他列清理空白
            cells = [clean(cell.text) for cell in row.cells]
            name = cells[0]
            variety = cells[1] or None
            growth_cycle = int(cells[2])
            condition_text = row.cells[3].text
            requirements = cells[4] or None
            # 种植方式列含“通用/城市推荐”两部分，需保留换行后再解析
            method_text = row.cells[5].text.strip()
            yield_text = cells[6]

            # 预计亩产：均值（最低—最高）
            yield_match = re.match(r'^(\d+(?:\.\d+)?)\s*[（(]\s*(\d+(?:\.\d+)?)\s*[—–\-~～]\s*(\d+(?:\.\d+)?)\s*[）)]$', yield_text.replace(' ', ''))
            if not yield_match:
                anomalies.append(f'亩产格式无法解析: {name} {yield_text!r}')
                yield_mean = yield_min = yield_max = None
            else:
                yield_mean = round(float(yield_match.group(1)), 2)
                yield_min = round(float(yield_match.group(2)), 2)
                yield_max = round(float(yield_match.group(3)), 2)

            crops.append({
                'categoryName': category['name'],
                'name': name,
                'variety': variety,
                'growthCycleDays': growth_cycle,
                'yieldMean': yield_mean,
                'yieldMin': yield_min,
                'yieldMax': yield_max,
                'requirements': requirements,
                'status': 'active',
                'referenceVersion': REF_A,
            })

            # 12项条件
            lines = [line.strip() for line in condition_text.splitlines() if line.strip()]
            seen_keys = set()
            if len(lines) != 12:
                anomalies.append(f'{name} 条件行数 {len(lines)} != 12')
            for line in lines:
                match = re.match(r'^(.+?)[：:]\s*(.+)$', line)
                if not match:
                    anomalies.append(f'{name} 条件无法拆分: {line!r}')
                    continue
                key_label, raw = match.group(1).strip(), match.group(2).strip()
                key = None
                for condition_key, label, _unit, _numeric in CONDITION_DEFS:
                    if key_label == label:
                        key = condition_key
                        break
                if key is None:
                    anomalies.append(f'{name} 未知条件标签: {key_label!r}')
                    continue
                seen_keys.add(key)
                entry = {
                    'cropName': name,
                    'conditionKey': key,
                    'label': CONDITION_LABELS[key],
                    'rawValue': raw,
                    'minValue': None,
                    'maxValue': None,
                    'unit': None,
                    'sortOrder': CONDITION_ORDER[key],
                }
                if key in NUMERIC_CONDITIONS:
                    numeric = re.match(
                        r'^\s*(-?\d+(?:\.\d+)?)\s*(.*?)\s*(?:[～~〜—–]|(?<=\d)-(?=\d))\s*(-?\d+(?:\.\d+)?)\s*(.*?)\s*$',
                        raw,
                    )
                    if numeric:
                        entry['minValue'] = round(float(numeric.group(1)), 2)
                        entry['maxValue'] = round(float(numeric.group(3)), 2)
                        unit = clean(numeric.group(4) or numeric.group(2)) or None
                        if unit:
                            # 归一化常见单位
                            unit = unit.replace('°C', '℃').replace('摄氏度', '℃')
                        entry['unit'] = unit
                    else:
                        # 部分水生作物用不等式表达（如“溶解氧≥5 mg/L”“游离CO₂≤20 mg/L”），
                        # 数值型仍解析为单侧下限/上限，单位取原文，raw_value 完整保留。
                        lower = re.match(r'^.*?(?:≥|>=|＞|>)\s*(\d+(?:\.\d+)?)\s*([^\s].*?)?$', raw)
                        upper = re.match(r'^.*?(?:≤|<=|＜|<)\s*(\d+(?:\.\d+)?)\s*([^\s].*?)?$', raw)
                        if lower:
                            entry['minValue'] = round(float(lower.group(1)), 2)
                            entry['unit'] = clean(lower.group(2)) or None
                            inequality_conditions.append({
                                'cropName': name,
                                'conditionKey': key,
                                'rawValue': raw,
                                'parsed': {'minValue': entry['minValue'], 'maxValue': None, 'unit': entry['unit']},
                            })
                        elif upper:
                            entry['maxValue'] = round(float(upper.group(1)), 2)
                            entry['unit'] = clean(upper.group(2)) or None
                            inequality_conditions.append({
                                'cropName': name,
                                'conditionKey': key,
                                'rawValue': raw,
                                'parsed': {'minValue': None, 'maxValue': entry['maxValue'], 'unit': entry['unit']},
                            })
                        else:
                            anomalies.append(f'{name} {key} 数值无法解析: {raw!r}')
                conditions.append(entry)
            missing = [k for k, _l, _u, _n in CONDITION_DEFS if k not in seen_keys]
            if missing:
                anomalies.append(f'{name} 缺少条件: {missing}')

            # 种植方式：通用 + 城市推荐（不推荐不生成）
            general_match = re.search(r'通用：([^\n]+)', method_text)
            if not general_match:
                anomalies.append(f'{name} 缺少通用种植方式: {method_text!r}')
            else:
                general_sequence = 0
                for method_name in re.split(r'[、,，]', general_match.group(1)):
                    method_name = method_name.strip()
                    if not method_name:
                        continue
                    if method_name not in METHOD_CODE:
                        anomalies.append(f'{name} 未知通用方式: {method_name!r}')
                        continue
                    general_sequence += 1
                    methods.append({
                        'cropName': name,
                        'methodCode': METHOD_CODE[method_name],
                        'scope': 'general',
                        'cityName': None,
                        'rank': general_sequence,
                        'isRecommended': 1,
                    })
                    method_general_count += 1

            city_match = re.search(r'城市推荐：(.+)', method_text, re.S)
            if not city_match:
                anomalies.append(f'{name} 缺少城市推荐: {method_text!r}')
            else:
                seen_cities = set()
                for part in city_match.group(1).strip().split('；'):
                    part = part.strip()
                    if not part:
                        continue
                    bracket = re.match(r'^([^\[\]]+)\[([^\]]*)\]$', part)
                    if not bracket:
                        anomalies.append(f'{name} 城市推荐片段无法解析: {part!r}')
                        continue
                    method_name, city_text = bracket.group(1).strip(), bracket.group(2).strip()
                    city_names = [CITY_ALIAS.get(item.strip(), item.strip()) for item in re.split(r'[、,，]', city_text) if item.strip()]
                    if method_name.startswith('不推荐'):
                        for city in city_names:
                            if city not in CITY_ORDER:
                                anomalies.append(f'{name} 不推荐未知城市: {city!r}')
                        continue
                    if method_name not in METHOD_CODE:
                        anomalies.append(f'{name} 未知城市推荐方式: {method_name!r}')
                        continue
                    for city in city_names:
                        if city not in CITY_ORDER:
                            anomalies.append(f'{name} 推荐未知城市: {city!r}')
                            continue
                        if city in seen_cities:
                            anomalies.append(f'{name} 城市重复推荐: {city}')
                            continue
                        seen_cities.add(city)
                        methods.append({
                            'cropName': name,
                            'methodCode': METHOD_CODE[method_name],
                            'scope': 'city',
                            'cityName': city,
                            'rank': 1,
                            'isRecommended': 1,
                        })
                        method_city_count += 1

    # 气候（四季气候表 107..110，灾害概率表 111..114）
    climate_locations = []
    season_profiles = []
    hazard_profiles = []
    climate_table_names = [
        ('spring', 107, 111), ('summer', 108, 112),
        ('autumn', 109, 113), ('winter', 110, 114),
    ]
    city_source_names = {}
    for season, season_table_index, hazard_table_index in climate_table_names:
        season_rows = doc.tables[season_table_index].rows[1:]
        hazard_rows = doc.tables[hazard_table_index].rows[1:]
        if len(season_rows) != 29 or len(hazard_rows) != 29:
            anomalies.append(f'{season} 城市数异常: climate={len(season_rows)} hazard={len(hazard_rows)}')
        hazard_map = {}
        for row in hazard_rows:
            cells = [clean(cell.text) for cell in row.cells]
            original_name = cells[0]
            city = CITY_ALIAS.get(original_name, original_name)
            city_source_names[city] = original_name
            hazard_map[city] = cells
        for row in season_rows:
            cells = [clean(cell.text) for cell in row.cells]
            original_name = cells[0]
            city = CITY_ALIAS.get(original_name, original_name)
            city_source_names[city] = original_name
            if len(cells) != 8:
                anomalies.append(f'{season} {city} 气候列数异常: {len(cells)}')
                continue
            season_profiles.append({
                'cityName': city,
                'season': season,
                'avgTemperature': to_num(cells[1]),
                'precipitation': to_num(cells[2]),
                'avgWindSpeed': to_num(cells[3]),
                # 气候表为地面气压 hPa，设计单位 kPa，1 hPa = 0.1 kPa
                'pressureAvg': round(to_num(cells[4]) / 10.0, 2),
                'oxygenPct': to_num(cells[5]),
                'co2Ppm': to_num(cells[6]),
                'ph': to_num(cells[7]),
                'referenceVersion': REF_A,
            })
            hazard_cells = hazard_map.get(city)
            if hazard_cells is None:
                anomalies.append(f'{season} {city} 缺少灾害概率行')
                continue
            hazard_profiles.append({
                'cityName': city,
                'season': season,
                'typhoonPct': to_num(hazard_cells[1]),
                'droughtPct': to_num(hazard_cells[2]),
                'heavyRainPct': to_num(hazard_cells[3]),
                'heavySnowPct': to_num(hazard_cells[4]),
                'sandstormPct': to_num(hazard_cells[5]),
                'hazePct': to_num(hazard_cells[6]),
                'referenceVersion': REF_A,
            })

    for city in CITY_ORDER:
        original_name = city_source_names.get(city, city)
        description = '内置代表城市气候场景；文档A v1.4'
        if original_name != city:
            description += f'（气候表原名：{original_name}）'
        climate_locations.append({
            'name': city,
            'originalName': original_name,
            'ownerUserId': None,
            'isBuiltin': 1,
            'source': '文档A v1.4',
            'status': 'active',
            'description': description,
        })

    # 基本校验
    city_set = {row['cityName'] for row in season_profiles}
    if set(CITY_ORDER) != city_set:
        anomalies.append(f'气候城市与29城市不一致: missing={set(CITY_ORDER) - city_set} extra={city_set - set(CITY_ORDER)}')
    if len({c['name'] for c in crops}) != len(crops):
        anomalies.append('作物名称存在重复')
    if len({c['name'] for c in categories}) != len(categories):
        anomalies.append('分类名称存在重复')
    expected_condition_count = len(crops) * 12
    if len(conditions) != expected_condition_count:
        anomalies.append(f'条件总数 {len(conditions)} != {expected_condition_count}')
    # 每种条件应各出现1000次
    condition_counter = Counter(item['conditionKey'] for item in conditions)
    for key, _label, _unit, _numeric in CONDITION_DEFS:
        if condition_counter[key] != len(crops):
            anomalies.append(f'条件 {key} 数量 {condition_counter[key]} != {len(crops)}')

    return {
        'categories': categories,
        'crops': crops,
        'conditions': conditions,
        'methods': methods,
        'climate_locations': climate_locations,
        'season_profiles': season_profiles,
        'hazard_profiles': hazard_profiles,
        'anomalies': anomalies,
        'method_general_count': method_general_count,
        'method_city_count': method_city_count,
        'inequality_conditions': inequality_conditions,
    }


# ---------------------------------------------------------------------------
# 文档B解析
# ---------------------------------------------------------------------------
def parse_doc_b(crop_names):
    doc = docx.Document(find_doc(251018))
    table = doc.tables[0]
    anomalies = []
    templates = []
    operation_counter = Counter()
    if len(table.rows) != 1001:
        anomalies.append(f'文档B行数 {len(table.rows) - 1} != 1000')

    def parse_day(text):
        match = re.search(r'第\s*(\d+)\s*天', text)
        return int(match.group(1)) if match else None

    for row in table.rows[1:]:
        cells = [clean(cell.text) for cell in row.cells]
        if len(cells) != 8:
            anomalies.append(f'文档B列数异常: {cells[:3]}')
            continue
        seq_no, _category, name, cycle_text, sow_text, fert_text, irr_text, weed_text = cells
        if name not in crop_names:
            anomalies.append(f'文档B作物未在文档A中找到: {name}')
        try:
            int(cycle_text)
        except ValueError:
            anomalies.append(f'文档B生长周期非整数: {name} {cycle_text!r}')

        # 播种/定植
        day = parse_day(sow_text)
        if day is None:
            anomalies.append(f'文档B播种日序无法解析: {name} {sow_text!r}')
            day = 0
        content = re.sub(r'^第\s*\d+\s*天\s*', '', sow_text).strip()
        if content.startswith('（') and content.endswith('）'):
            content = content[1:-1].strip()
        templates.append({
            'cropName': name,
            'operationType': 'sowing',
            'dayOffset': day,
            'sequenceNo': 1,
            'content': content or sow_text,
            'material': None,
            'amountPerMu': None,
            'amountUnit': 'kg/亩',
            'referenceVersion': REF_B,
        })
        operation_counter['sowing'] += 1

        # 施肥
        sequence = 0
        for part in [item.strip() for item in fert_text.split('；') if item.strip()]:
            sequence += 1
            day = parse_day(part)
            material = None
            amount = None
            content = part
            if day is None:
                # “—（由培养料供肥，无需追肥）”等无作业说明
                day = 0
                content = part
                amount = 0.0
            else:
                rest = re.sub(r'^第\s*\d+\s*天\s*', '', part).strip()
                if '：' in rest:
                    label, detail = rest.split('：', 1)
                    content = label.strip()
                    material_parts = []
                    total = 0.0
                    parsed_all = True
                    for material_item in [item.strip() for item in detail.split('+') if item.strip()]:
                        match = re.match(r'^(.+?)\s+(\d+(?:\.\d+)?)\s*kg/亩$', material_item)
                        if not match:
                            parsed_all = False
                            break
                        material_parts.append(match.group(1).strip())
                        total += float(match.group(2))
                    if parsed_all and material_parts:
                        material = '+'.join(material_parts)
                        amount = round(total, 2)
                    else:
                        anomalies.append(f'文档B施肥物料/用量无法解析: {name} {part!r}')
                        content = rest
                else:
                    anomalies.append(f'文档B施肥格式无法解析: {name} {part!r}')
            templates.append({
                'cropName': name,
                'operationType': 'fertilizing',
                'dayOffset': day,
                'sequenceNo': sequence,
                'content': content,
                'material': material,
                'amountPerMu': amount,
                'amountUnit': 'kg/亩',
                'referenceVersion': REF_B,
            })
            operation_counter['fertilizing'] += 1

        # 灌溉
        sequence = 0
        for part in [item.strip() for item in irr_text.split('；') if item.strip()]:
            sequence += 1
            day = parse_day(part)
            amount = None
            content = '灌溉'
            material = '灌溉水'
            if day is None:
                anomalies.append(f'文档B灌溉日序无法解析: {name} {part!r}')
                day = 0
                content = part
                material = None
            else:
                match = re.match(r'^第\s*\d+\s*天\s+(\d+(?:\.\d+)?)\s*kg/亩$', part)
                if not match:
                    anomalies.append(f'文档B灌溉用量无法解析: {name} {part!r}')
                    amount = None
                else:
                    amount = round(float(match.group(1)), 2)
            templates.append({
                'cropName': name,
                'operationType': 'irrigation',
                'dayOffset': day,
                'sequenceNo': sequence,
                'content': content,
                'material': material,
                'amountPerMu': amount,
                'amountUnit': 'kg/亩',
                'referenceVersion': REF_B,
            })
            operation_counter['irrigation'] += 1

        # 除草
        sequence = 0
        for part in [item.strip() for item in weed_text.split('；') if item.strip()]:
            sequence += 1
            day = parse_day(part)
            content = part
            material = None
            amount = 0.0
            if day is not None:
                rest = re.sub(r'^第\s*\d+\s*天\s*', '', part).strip()
                match = re.match(r'^(.+?)[（(]\s*(\d+(?:\.\d+)?)\s*kg/亩\s*[）)]$', rest)
                if match:
                    content = match.group(1).strip()
                    amount = round(float(match.group(2)), 2)
                    material = '人工/机械除草'
                else:
                    anomalies.append(f'文档B除草格式无法解析: {name} {part!r}')
                    content = rest
            else:
                # “—（培养料环境，无需除草）”等无作业说明
                day = 0
                content = part
                material = None
                amount = 0.0
            templates.append({
                'cropName': name,
                'operationType': 'weeding',
                'dayOffset': day,
                'sequenceNo': sequence,
                'content': content,
                'material': material,
                'amountPerMu': amount,
                'amountUnit': 'kg/亩',
                'referenceVersion': REF_B,
            })
            operation_counter['weeding'] += 1

    # B 模板唯一键校验
    unique_keys = Counter((t['cropName'], t['operationType'], t['dayOffset'], t['sequenceNo']) for t in templates)
    duplicates = [key for key, count in unique_keys.items() if count > 1]
    if duplicates:
        anomalies.append(f'文档B模板自然键重复: {duplicates[:5]}')
    if len(templates) != 8039:
        anomalies.append(f'文档B模板总数 {len(templates)} != 8039')
    # 除草必须0 kg/亩，播种量必须为空，除草不得出现化学剂量
    if any(t['amountPerMu'] != 0 for t in templates if t['operationType'] == 'weeding'):
        anomalies.append('存在除草用量非0的模板')
    if any(t['amountPerMu'] is not None for t in templates if t['operationType'] == 'sowing'):
        anomalies.append('存在播种量非空的模板')
    if any((t['amountPerMu'] or 0) != 0 and t['operationType'] == 'fertilizing' and t['dayOffset'] == 0 and t['content'].startswith('—') for t in templates):
        anomalies.append('无作业说明的施肥模板用量异常')

    return {'templates': templates, 'anomalies': anomalies, 'operationCounter': dict(operation_counter)}


# ---------------------------------------------------------------------------
# RBAC 种子生成
# ---------------------------------------------------------------------------
def build_permission_rows():
    rows = []
    for code, name, route_path, icon, sort in USER_MENUS:
        rows.append({
            'code': code, 'name': name, 'type': 'menu', 'portal': 'user',
            'parent': None, 'routePath': route_path, 'component': None,
            'icon': icon, 'sort': sort,
            'description': f'用户端菜单权限：{name}',
        })
    for code, name, route_path, icon, sort in ADMIN_MENUS:
        rows.append({
            'code': code, 'name': name, 'type': 'menu', 'portal': 'admin',
            'parent': None, 'routePath': route_path, 'component': None,
            'icon': icon, 'sort': sort,
            'description': f'管理端菜单权限：{name}',
        })
    for index, (code, name, portal, parent, description) in enumerate(API_PERMISSIONS, start=1):
        rows.append({
            'code': code, 'name': name, 'type': 'api', 'portal': portal,
            'parent': parent, 'routePath': None, 'component': None,
            'icon': None, 'sort': 100 + index,
            'description': description,
        })
    # 唯一性校验
    codes = [row['code'] for row in rows]
    if len(codes) != len(set(codes)):
        raise RuntimeError('权限码重复')
    menu_codes = set(USER_ROLE_MENU_CODES)
    for row in rows:
        if row['type'] == 'menu' and not row['routePath']:
            raise RuntimeError(f'菜单缺少 route_path: {row["code"]}')
        if row['parent'] and row['parent'] not in codes:
            raise RuntimeError(f'父权限不存在: {row["parent"]}')
    for code in USER_ROLE_API_CODES + USER_ROLE_MENU_CODES:
        if code not in codes:
            raise RuntimeError(f'普通用户权限码不在权限清单: {code}')
    return rows


def build_rbac_sql(permission_rows):
    sql = []
    sql.append('-- =====================================================================')
    sql.append('-- 智慧农业信息管理平台 2.0 RBAC、内置用户与系统配置种子')
    sql.append('-- 生成脚本：database/seeds/build_seeds.py（可重复执行）')
    sql.append('-- 内置角色：admin（全部权限）、user（用户端菜单+普通用户API）')
    sql.append(f'-- 初始用户：admin / Admin@123456（must_change_password=1）；user1 / User@123456')
    sql.append('-- =====================================================================')
    sql.append('')
    sql.append('SET NAMES utf8mb4;')
    sql.append("SET time_zone = '+08:00';")
    sql.append('USE `smart_agriculture_v2`;')
    sql.append('')
    sql.append('START TRANSACTION;')
    sql.append('')

    # 角色
    sql.append('-- 1. 内置角色')
    sql.append(temp_drop('_seed_roles'))
    sql.append("CREATE TEMPORARY TABLE `_seed_roles` ("
               "`name` VARCHAR(50), `code` VARCHAR(50), `description` VARCHAR(255), "
               "`status` VARCHAR(10), `is_system` TINYINT) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    role_rows = [
        "('系统管理员','admin','内置系统管理员角色，拥有全部菜单、按钮和接口权限及全平台数据范围；不可删除、停用或减少权限','active',1)",
        "('普通用户','user','内置普通用户角色，拥有用户端菜单与本人数据范围内的业务接口权限；不含管理端、审批、配置与用户角色管理权限','active',1)",
    ]
    sql.append(sql_insert('_seed_roles', ['name', 'code', 'description', 'status', 'is_system'], role_rows))
    sql.append("UPDATE `roles` r JOIN `_seed_roles` s ON s.`code` = r.`code` "
               "SET r.`name` = s.`name`, r.`description` = s.`description`, r.`status` = s.`status`, "
               "r.`is_system` = s.`is_system`, r.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `roles` (`name`,`code`,`description`,`status`,`is_system`,`created_at`,`updated_at`) "
               "SELECT s.`name`,s.`code`,s.`description`,s.`status`,s.`is_system`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_roles` s LEFT JOIN `roles` r ON r.`code` = s.`code` WHERE r.`id` IS NULL;")
    sql.append(temp_drop('_seed_roles'))
    sql.append('')

    # 用户
    sql.append('-- 2. 内置用户（bcrypt cost=10；种子执行会重置为初始密码与强制改密标记）')
    sql.append(temp_drop('_seed_users'))
    sql.append("CREATE TEMPORARY TABLE `_seed_users` ("
               "`username` VARCHAR(50), `password_hash` VARCHAR(255), `real_name` VARCHAR(50), "
               "`status` VARCHAR(10), `must_change_password` TINYINT) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    user_rows = [
        f"('admin',{sql_literal(ADMIN_PASSWORD_HASH)},'系统管理员','active',1)",
        f"('user1',{sql_literal(USER1_PASSWORD_HASH)},'示范用户','active',0)",
    ]
    sql.append(sql_insert('_seed_users', ['username', 'password_hash', 'real_name', 'status', 'must_change_password'], user_rows))
    sql.append("UPDATE `users` u JOIN `_seed_users` s ON s.`username` = u.`username` "
               "SET u.`password_hash` = s.`password_hash`, u.`real_name` = s.`real_name`, "
               "u.`status` = s.`status`, u.`must_change_password` = s.`must_change_password`, "
               "u.`token_version` = 0, u.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `users` (`username`,`password_hash`,`real_name`,`status`,`must_change_password`,`token_version`,`created_at`,`updated_at`) "
               "SELECT s.`username`,s.`password_hash`,s.`real_name`,s.`status`,s.`must_change_password`,0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_users` s LEFT JOIN `users` u ON u.`username` = s.`username` WHERE u.`id` IS NULL;")
    sql.append(temp_drop('_seed_users'))
    sql.append('')

    # 权限
    sql.append(f'-- 3. 权限树（菜单 {len(USER_MENUS) + len(ADMIN_MENUS)} 项 + API {len(API_PERMISSIONS)} 项 = {len(permission_rows)} 项）')
    sql.append(temp_drop('_seed_permissions'))
    sql.append("CREATE TEMPORARY TABLE `_seed_permissions` ("
               "`name` VARCHAR(100), `code` VARCHAR(100), `type` VARCHAR(10), `portal` VARCHAR(10), "
               "`parent_code` VARCHAR(100), `route_path` VARCHAR(200), `component` VARCHAR(200), "
               "`icon` VARCHAR(50), `sort` INT UNSIGNED, `description` VARCHAR(255)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    perm_rows = []
    for row in permission_rows:
        perm_rows.append('(' + ','.join([
            sql_literal(row['name']), sql_literal(row['code']), sql_literal(row['type']),
            sql_literal(row['portal']), sql_literal(row['parent']), sql_literal(row['routePath']),
            sql_literal(row['component']), sql_literal(row['icon']), sql_literal(row['sort']),
            sql_literal(row['description']),
        ]) + ')')
    sql.append(sql_insert('_seed_permissions',
                          ['name', 'code', 'type', 'portal', 'parent_code', 'route_path',
                           'component', 'icon', 'sort', 'description'], perm_rows))
    sql.append("UPDATE `permissions` p JOIN `_seed_permissions` s ON s.`code` = p.`code` "
               "SET p.`name` = s.`name`, p.`type` = s.`type`, p.`portal` = s.`portal`, "
               "p.`route_path` = s.`route_path`, p.`component` = s.`component`, p.`icon` = s.`icon`, "
               "p.`sort` = s.`sort`, p.`description` = s.`description`, p.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `permissions` (`parent_id`,`name`,`code`,`type`,`portal`,`route_path`,`component`,`icon`,`sort`,`description`,`created_at`,`updated_at`) "
               "SELECT NULL,s.`name`,s.`code`,s.`type`,s.`portal`,s.`route_path`,s.`component`,s.`icon`,s.`sort`,s.`description`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_permissions` s LEFT JOIN `permissions` p ON p.`code` = s.`code` WHERE p.`id` IS NULL;")
    sql.append("UPDATE `permissions` p JOIN `_seed_permissions` s ON s.`code` = p.`code` "
               "LEFT JOIN `permissions` parent ON parent.`code` = s.`parent_code` "
               "SET p.`parent_id` = parent.`id`;")
    sql.append(temp_drop('_seed_permissions'))
    sql.append('')

    # 用户-角色
    sql.append('-- 4. 用户-角色关联（admin→admin，user1→user）')
    sql.append("INSERT IGNORE INTO `user_roles` (`user_id`,`role_id`,`created_at`) "
               "SELECT u.`id`, r.`id`, CURRENT_TIMESTAMP FROM `users` u JOIN `roles` r ON r.`code` = 'admin' WHERE u.`username` = 'admin';")
    sql.append("INSERT IGNORE INTO `user_roles` (`user_id`,`role_id`,`created_at`) "
               "SELECT u.`id`, r.`id`, CURRENT_TIMESTAMP FROM `users` u JOIN `roles` r ON r.`code` = 'user' WHERE u.`username` = 'user1';")
    sql.append('')

    # 角色-权限
    sql.append('-- 5. 角色-权限关联（内置角色重灌为固定集合；自定义角色不受影响）')
    sql.append("DELETE rp FROM `role_permissions` rp JOIN `roles` r ON r.`id` = rp.`role_id` WHERE r.`code` IN ('admin','user');")
    sql.append("INSERT INTO `role_permissions` (`role_id`,`permission_id`,`created_at`) "
               "SELECT r.`id`, p.`id`, CURRENT_TIMESTAMP FROM `roles` r CROSS JOIN `permissions` p WHERE r.`code` = 'admin';")
    user_codes = USER_ROLE_MENU_CODES + USER_ROLE_API_CODES
    code_list = ','.join(sql_literal(code) for code in user_codes)
    sql.append("INSERT INTO `role_permissions` (`role_id`,`permission_id`,`created_at`) "
               "SELECT r.`id`, p.`id`, CURRENT_TIMESTAMP FROM `roles` r JOIN `permissions` p "
               f"WHERE r.`code` = 'user' AND p.`code` IN ({code_list});")
    sql.append('')

    # 系统配置
    sql.append('-- 6. 系统配置（2.0 键；不再保留 v1 采样周期/模拟开关）')
    sql.append("DELETE FROM `system_configs` WHERE `config_key` IN ('simulation_enabled','sampling_interval_seconds');")
    sql.append(temp_drop('_seed_system_configs'))
    sql.append("CREATE TEMPORARY TABLE `_seed_system_configs` ("
               "`config_key` VARCHAR(100), `config_value` VARCHAR(1000), `description` VARCHAR(255)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    config_rows = [
        '(' + ','.join(sql_literal(v) for v in item) + ')' for item in SYSTEM_CONFIGS
    ]
    sql.append(sql_insert('_seed_system_configs', ['config_key', 'config_value', 'description'], config_rows))
    sql.append("UPDATE `system_configs` c JOIN `_seed_system_configs` s ON s.`config_key` = c.`config_key` "
               "SET c.`config_value` = s.`config_value`, c.`description` = s.`description`, "
               "c.`updated_by` = (SELECT `id` FROM `users` WHERE `username` = 'admin'), c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `system_configs` (`config_key`,`config_value`,`description`,`updated_by`,`created_at`,`updated_at`) "
               "SELECT s.`config_key`,s.`config_value`,s.`description`,(SELECT `id` FROM `users` WHERE `username` = 'admin'),CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_system_configs` s LEFT JOIN `system_configs` c ON c.`config_key` = s.`config_key` WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_system_configs'))
    sql.append('')
    sql.append('COMMIT;')
    sql.append('')
    return '\n'.join(sql)


# ---------------------------------------------------------------------------
# 参考数据种子生成
# ---------------------------------------------------------------------------
def build_reference_sql(data, templates):
    sql = []
    sql.append('-- =====================================================================')
    sql.append('-- 智慧农业信息管理平台 2.0 参考数据种子（文档A v1.4 / 文档B v1.0）')
    sql.append('-- 生成脚本：database/seeds/build_seeds.py（可重复执行）')
    sql.append('-- A：100分类、1000作物、12000适种条件、通用+城市推荐方式、29城市四季气候/灾害')
    sql.append('-- B：1000作物四类农事模板（8039条，播种量空缺、除草0 kg/亩）')
    sql.append('-- 说明：自然键 upsert 保留已有主键；种植方式推荐无下游外键，采用清空重灌。')
    sql.append('-- =====================================================================')
    sql.append('')
    sql.append('SET NAMES utf8mb4;')
    sql.append("SET time_zone = '+08:00';")
    sql.append('USE `smart_agriculture_v2`;')
    sql.append('')
    sql.append('START TRANSACTION;')
    sql.append('')

    # 1 分类
    sql.append('-- 1. 作物分类（自然键 name）')
    sql.append(temp_drop('_seed_crop_categories'))
    sql.append("CREATE TEMPORARY TABLE `_seed_crop_categories` ("
               "`name` VARCHAR(50), `description` VARCHAR(255), `sort_no` INT UNSIGNED, "
               "`status` VARCHAR(10), `reference_version` VARCHAR(20)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['categories']:
        rows.append('(' + ','.join([
            sql_literal(item['name']), sql_literal(item['description']), sql_literal(item['sortNo']),
            sql_literal(item['status']), sql_literal(item['referenceVersion']),
        ]) + ')')
    sql.append(sql_insert('_seed_crop_categories', ['name', 'description', 'sort_no', 'status', 'reference_version'], rows))
    sql.append("UPDATE `crop_categories` c JOIN `_seed_crop_categories` s ON s.`name` = c.`name` "
               "SET c.`description` = s.`description`, c.`sort_no` = s.`sort_no`, c.`status` = s.`status`, "
               "c.`reference_version` = s.`reference_version`, c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `crop_categories` (`name`,`description`,`sort_no`,`status`,`reference_version`,`created_at`,`updated_at`) "
               "SELECT s.`name`,s.`description`,s.`sort_no`,s.`status`,s.`reference_version`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_crop_categories` s LEFT JOIN `crop_categories` c ON c.`name` = s.`name` WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_crop_categories'))
    sql.append('')

    # 2 气候场景
    sql.append('-- 2. 内置气候场景（自然键 name + is_builtin=1）')
    sql.append(temp_drop('_seed_climate_locations'))
    sql.append("CREATE TEMPORARY TABLE `_seed_climate_locations` ("
               "`name` VARCHAR(100), `source` VARCHAR(50), `status` VARCHAR(10), `description` VARCHAR(255)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['climate_locations']:
        rows.append('(' + ','.join([
            sql_literal(item['name']), sql_literal(item['source']), sql_literal(item['status']),
            sql_literal(item['description']),
        ]) + ')')
    sql.append(sql_insert('_seed_climate_locations', ['name', 'source', 'status', 'description'], rows))
    sql.append("UPDATE `climate_locations` c JOIN `_seed_climate_locations` s ON s.`name` = c.`name` AND c.`is_builtin` = 1 "
               "SET c.`owner_user_id` = NULL, c.`source` = s.`source`, c.`status` = s.`status`, "
               "c.`description` = s.`description`, c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `climate_locations` (`name`,`owner_user_id`,`is_builtin`,`source`,`status`,`description`,`created_at`,`updated_at`) "
               "SELECT s.`name`,NULL,1,s.`source`,s.`status`,s.`description`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_climate_locations` s LEFT JOIN `climate_locations` c ON c.`name` = s.`name` AND c.`is_builtin` = 1 "
               "WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_climate_locations'))
    sql.append('')

    # 3 作物
    sql.append('-- 3. 作物档案（自然键 name；分类按 name 关联）')
    sql.append(temp_drop('_seed_crops'))
    sql.append("CREATE TEMPORARY TABLE `_seed_crops` ("
               "`category_name` VARCHAR(50), `name` VARCHAR(100), `variety` VARCHAR(100), "
               "`growth_cycle_days` INT UNSIGNED, `yield_mean` DECIMAL(12,2), `yield_min` DECIMAL(12,2), "
               "`yield_max` DECIMAL(12,2), `requirements` TEXT, `status` VARCHAR(10), `reference_version` VARCHAR(20)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['crops']:
        rows.append('(' + ','.join([
            sql_literal(item['categoryName']), sql_literal(item['name']), sql_literal(item['variety']),
            sql_literal(item['growthCycleDays']), sql_literal(item['yieldMean']),
            sql_literal(item['yieldMin']), sql_literal(item['yieldMax']),
            sql_literal(item['requirements']), sql_literal(item['status']),
            sql_literal(item['referenceVersion']),
        ]) + ')')
    sql.append(sql_insert('_seed_crops',
                          ['category_name', 'name', 'variety', 'growth_cycle_days', 'yield_mean',
                           'yield_min', 'yield_max', 'requirements', 'status', 'reference_version'], rows))
    sql.append("UPDATE `crops` c JOIN `_seed_crops` s ON s.`name` = c.`name` "
               "JOIN `crop_categories` cc ON cc.`name` = s.`category_name` "
               "SET c.`category_id` = cc.`id`, c.`variety` = s.`variety`, "
               "c.`growth_cycle_days` = s.`growth_cycle_days`, c.`yield_mean` = s.`yield_mean`, "
               "c.`yield_min` = s.`yield_min`, c.`yield_max` = s.`yield_max`, "
               "c.`requirements` = s.`requirements`, c.`status` = s.`status`, "
               "c.`reference_version` = s.`reference_version`, c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `crops` (`category_id`,`name`,`variety`,`growth_cycle_days`,`yield_mean`,`yield_min`,`yield_max`,`requirements`,`status`,`reference_version`,`created_at`,`updated_at`) "
               "SELECT cc.`id`,s.`name`,s.`variety`,s.`growth_cycle_days`,s.`yield_mean`,s.`yield_min`,s.`yield_max`,s.`requirements`,s.`status`,s.`reference_version`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_crops` s JOIN `crop_categories` cc ON cc.`name` = s.`category_name` "
               "LEFT JOIN `crops` c ON c.`name` = s.`name` WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_crops'))
    sql.append('')

    # 4 四季气候
    sql.append('-- 4. 四季气候（自然键 climate_location_id + season）')
    sql.append(temp_drop('_seed_climate_seasons'))
    sql.append("CREATE TEMPORARY TABLE `_seed_climate_seasons` ("
               "`city_name` VARCHAR(100), `season` VARCHAR(10), `avg_temperature` DECIMAL(6,2), "
               "`precipitation` DECIMAL(10,2), `avg_wind_speed` DECIMAL(6,2), `pressure_avg` DECIMAL(6,2), "
               "`oxygen_pct` DECIMAL(5,2), `co2_ppm` DECIMAL(8,2), `ph` DECIMAL(4,2), `reference_version` VARCHAR(20)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['season_profiles']:
        rows.append('(' + ','.join([
            sql_literal(item['cityName']), sql_literal(item['season']),
            sql_literal(item['avgTemperature']), sql_literal(item['precipitation']),
            sql_literal(item['avgWindSpeed']), sql_literal(item['pressureAvg']),
            sql_literal(item['oxygenPct']), sql_literal(item['co2Ppm']),
            sql_literal(item['ph']), sql_literal(item['referenceVersion']),
        ]) + ')')
    sql.append(sql_insert('_seed_climate_seasons',
                          ['city_name', 'season', 'avg_temperature', 'precipitation', 'avg_wind_speed',
                           'pressure_avg', 'oxygen_pct', 'co2_ppm', 'ph', 'reference_version'], rows))
    sql.append("UPDATE `climate_season_profiles` c "
               "JOIN `climate_locations` cl ON cl.`id` = c.`climate_location_id` AND cl.`is_builtin` = 1 "
               "JOIN `_seed_climate_seasons` s ON s.`city_name` = cl.`name` AND s.`season` = c.`season` "
               "SET c.`avg_temperature` = s.`avg_temperature`, c.`precipitation` = s.`precipitation`, "
               "c.`avg_wind_speed` = s.`avg_wind_speed`, c.`pressure_avg` = s.`pressure_avg`, "
               "c.`oxygen_pct` = s.`oxygen_pct`, c.`co2_ppm` = s.`co2_ppm`, c.`ph` = s.`ph`, "
               "c.`reference_version` = s.`reference_version`, c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `climate_season_profiles` (`climate_location_id`,`season`,`avg_temperature`,`precipitation`,`avg_wind_speed`,`pressure_avg`,`oxygen_pct`,`co2_ppm`,`ph`,`reference_version`,`created_at`,`updated_at`) "
               "SELECT cl.`id`,s.`season`,s.`avg_temperature`,s.`precipitation`,s.`avg_wind_speed`,s.`pressure_avg`,s.`oxygen_pct`,s.`co2_ppm`,s.`ph`,s.`reference_version`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_climate_seasons` s JOIN `climate_locations` cl ON cl.`name` = s.`city_name` AND cl.`is_builtin` = 1 "
               "LEFT JOIN `climate_season_profiles` c ON c.`climate_location_id` = cl.`id` AND c.`season` = s.`season` "
               "WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_climate_seasons'))
    sql.append('')

    # 5 灾害概率
    sql.append('-- 5. 六类灾害季节概率（自然键 climate_location_id + season）')
    sql.append(temp_drop('_seed_climate_hazards'))
    sql.append("CREATE TEMPORARY TABLE `_seed_climate_hazards` ("
               "`city_name` VARCHAR(100), `season` VARCHAR(10), `typhoon_pct` DECIMAL(5,2), "
               "`drought_pct` DECIMAL(5,2), `heavy_rain_pct` DECIMAL(5,2), `heavy_snow_pct` DECIMAL(5,2), "
               "`sandstorm_pct` DECIMAL(5,2), `haze_pct` DECIMAL(5,2), `reference_version` VARCHAR(20)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['hazard_profiles']:
        rows.append('(' + ','.join([
            sql_literal(item['cityName']), sql_literal(item['season']),
            sql_literal(item['typhoonPct']), sql_literal(item['droughtPct']),
            sql_literal(item['heavyRainPct']), sql_literal(item['heavySnowPct']),
            sql_literal(item['sandstormPct']), sql_literal(item['hazePct']),
            sql_literal(item['referenceVersion']),
        ]) + ')')
    sql.append(sql_insert('_seed_climate_hazards',
                          ['city_name', 'season', 'typhoon_pct', 'drought_pct', 'heavy_rain_pct',
                           'heavy_snow_pct', 'sandstorm_pct', 'haze_pct', 'reference_version'], rows))
    sql.append("UPDATE `climate_hazard_profiles` c "
               "JOIN `climate_locations` cl ON cl.`id` = c.`climate_location_id` AND cl.`is_builtin` = 1 "
               "JOIN `_seed_climate_hazards` s ON s.`city_name` = cl.`name` AND s.`season` = c.`season` "
               "SET c.`typhoon_pct` = s.`typhoon_pct`, c.`drought_pct` = s.`drought_pct`, "
               "c.`heavy_rain_pct` = s.`heavy_rain_pct`, c.`heavy_snow_pct` = s.`heavy_snow_pct`, "
               "c.`sandstorm_pct` = s.`sandstorm_pct`, c.`haze_pct` = s.`haze_pct`, "
               "c.`reference_version` = s.`reference_version`, c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `climate_hazard_profiles` (`climate_location_id`,`season`,`typhoon_pct`,`drought_pct`,`heavy_rain_pct`,`heavy_snow_pct`,`sandstorm_pct`,`haze_pct`,`reference_version`,`created_at`,`updated_at`) "
               "SELECT cl.`id`,s.`season`,s.`typhoon_pct`,s.`drought_pct`,s.`heavy_rain_pct`,s.`heavy_snow_pct`,s.`sandstorm_pct`,s.`haze_pct`,s.`reference_version`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_climate_hazards` s JOIN `climate_locations` cl ON cl.`name` = s.`city_name` AND cl.`is_builtin` = 1 "
               "LEFT JOIN `climate_hazard_profiles` c ON c.`climate_location_id` = cl.`id` AND c.`season` = s.`season` "
               "WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_climate_hazards'))
    sql.append('')

    # 6 适种条件
    sql.append('-- 6. 适种条件（自然键 crop_id + condition_key；数值型存 min/max/unit 与 raw_value，文字型存 raw_value）')
    sql.append(temp_drop('_seed_crop_conditions'))
    sql.append("CREATE TEMPORARY TABLE `_seed_crop_conditions` ("
               "`crop_name` VARCHAR(100), `condition_key` VARCHAR(30), `label` VARCHAR(30), "
               "`raw_value` VARCHAR(255), `min_value` DECIMAL(12,2), `max_value` DECIMAL(12,2), "
               "`unit` VARCHAR(20), `sort_order` TINYINT UNSIGNED) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['conditions']:
        rows.append('(' + ','.join([
            sql_literal(item['cropName']), sql_literal(item['conditionKey']),
            sql_literal(item['label']), sql_literal(item['rawValue']),
            sql_literal(item['minValue']), sql_literal(item['maxValue']),
            sql_literal(item['unit']), sql_literal(item['sortOrder']),
        ]) + ')')
    sql.append(sql_insert('_seed_crop_conditions',
                          ['crop_name', 'condition_key', 'label', 'raw_value', 'min_value',
                           'max_value', 'unit', 'sort_order'], rows))
    sql.append("UPDATE `crop_conditions` c "
               "JOIN `crops` cr ON cr.`id` = c.`crop_id` "
               "JOIN `_seed_crop_conditions` s ON s.`crop_name` = cr.`name` AND s.`condition_key` = c.`condition_key` "
               "SET c.`label` = s.`label`, c.`raw_value` = s.`raw_value`, c.`min_value` = s.`min_value`, "
               "c.`max_value` = s.`max_value`, c.`unit` = s.`unit`, c.`sort_order` = s.`sort_order`, "
               "c.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `crop_conditions` (`crop_id`,`condition_key`,`label`,`raw_value`,`min_value`,`max_value`,`unit`,`sort_order`,`created_at`,`updated_at`) "
               "SELECT cr.`id`,s.`condition_key`,s.`label`,s.`raw_value`,s.`min_value`,s.`max_value`,s.`unit`,s.`sort_order`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_crop_conditions` s JOIN `crops` cr ON cr.`name` = s.`crop_name` "
               "LEFT JOIN `crop_conditions` c ON c.`crop_id` = cr.`id` AND c.`condition_key` = s.`condition_key` "
               "WHERE c.`id` IS NULL;")
    sql.append(temp_drop('_seed_crop_conditions'))
    sql.append('')

    # 7 种植方式
    sql.append('-- 7. 种植方式推荐（只保存实际推荐关系；自然键在 seed 中清空重灌）')
    sql.append(temp_drop('_seed_crop_planting_methods'))
    sql.append("CREATE TEMPORARY TABLE `_seed_crop_planting_methods` ("
               "`crop_name` VARCHAR(100), `method_code` VARCHAR(30), `scope` VARCHAR(10), "
               "`city_name` VARCHAR(100), `rank_no` SMALLINT UNSIGNED, `is_recommended` TINYINT) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in data['methods']:
        rows.append('(' + ','.join([
            sql_literal(item['cropName']), sql_literal(item['methodCode']),
            sql_literal(item['scope']), sql_literal(item['cityName']),
            sql_literal(item['rank']), sql_literal(item['isRecommended']),
        ]) + ')')
    sql.append(sql_insert('_seed_crop_planting_methods',
                          ['crop_name', 'method_code', 'scope', 'city_name', 'rank_no', 'is_recommended'], rows))
    # 种植方式无下游外键，清空重灌保证通用/城市推荐集合完全一致
    sql.append("DELETE FROM `crop_planting_methods`;")
    sql.append("INSERT INTO `crop_planting_methods` (`crop_id`,`method_code`,`scope`,`climate_location_id`,`rank`,`is_recommended`,`created_at`) "
               "SELECT cr.`id`,s.`method_code`,'general',NULL,s.`rank_no`,s.`is_recommended`,CURRENT_TIMESTAMP "
               "FROM `_seed_crop_planting_methods` s JOIN `crops` cr ON cr.`name` = s.`crop_name` "
               "WHERE s.`scope` = 'general';")
    sql.append("INSERT INTO `crop_planting_methods` (`crop_id`,`method_code`,`scope`,`climate_location_id`,`rank`,`is_recommended`,`created_at`) "
               "SELECT cr.`id`,s.`method_code`,'city',cl.`id`,s.`rank_no`,s.`is_recommended`,CURRENT_TIMESTAMP "
               "FROM `_seed_crop_planting_methods` s JOIN `crops` cr ON cr.`name` = s.`crop_name` "
               "JOIN `climate_locations` cl ON cl.`name` = s.`city_name` AND cl.`is_builtin` = 1 "
               "WHERE s.`scope` = 'city';")
    sql.append(temp_drop('_seed_crop_planting_methods'))
    sql.append('')

    # 8 农事模板
    sql.append('-- 8. 农事模板（自然键 crop_id + operation_type + day_offset + sequence_no）')
    sql.append(temp_drop('_seed_crop_templates'))
    sql.append("CREATE TEMPORARY TABLE `_seed_crop_templates` ("
               "`crop_name` VARCHAR(100), `operation_type` VARCHAR(20), `day_offset` INT UNSIGNED, "
               "`sequence_no` SMALLINT UNSIGNED, `content` VARCHAR(500), `material` VARCHAR(100), "
               "`amount_per_mu` DECIMAL(12,2), `amount_unit` VARCHAR(20), `reference_version` VARCHAR(20)) "
               "DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;")
    rows = []
    for item in templates:
        rows.append('(' + ','.join([
            sql_literal(item['cropName']), sql_literal(item['operationType']),
            sql_literal(item['dayOffset']), sql_literal(item['sequenceNo']),
            sql_literal(item['content']), sql_literal(item['material']),
            sql_literal(item['amountPerMu']), sql_literal(item['amountUnit']),
            sql_literal(item['referenceVersion']),
        ]) + ')')
    sql.append(sql_insert('_seed_crop_templates',
                          ['crop_name', 'operation_type', 'day_offset', 'sequence_no', 'content',
                           'material', 'amount_per_mu', 'amount_unit', 'reference_version'], rows))
    sql.append("UPDATE `crop_operation_templates` t "
               "JOIN `crops` cr ON cr.`id` = t.`crop_id` "
               "JOIN `_seed_crop_templates` s ON s.`crop_name` = cr.`name` AND s.`operation_type` = t.`operation_type` "
               "AND s.`day_offset` = t.`day_offset` AND s.`sequence_no` = t.`sequence_no` "
               "SET t.`content` = s.`content`, t.`material` = s.`material`, t.`amount_per_mu` = s.`amount_per_mu`, "
               "t.`amount_unit` = s.`amount_unit`, t.`reference_version` = s.`reference_version`, "
               "t.`updated_at` = CURRENT_TIMESTAMP;")
    sql.append("INSERT INTO `crop_operation_templates` (`crop_id`,`operation_type`,`day_offset`,`sequence_no`,`content`,`material`,`amount_per_mu`,`amount_unit`,`reference_version`,`created_at`,`updated_at`) "
               "SELECT cr.`id`,s.`operation_type`,s.`day_offset`,s.`sequence_no`,s.`content`,s.`material`,s.`amount_per_mu`,s.`amount_unit`,s.`reference_version`,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP "
               "FROM `_seed_crop_templates` s JOIN `crops` cr ON cr.`name` = s.`crop_name` "
               "LEFT JOIN `crop_operation_templates` t ON t.`crop_id` = cr.`id` AND t.`operation_type` = s.`operation_type` "
               "AND t.`day_offset` = s.`day_offset` AND t.`sequence_no` = s.`sequence_no` "
               "WHERE t.`id` IS NULL;")
    sql.append(temp_drop('_seed_crop_templates'))
    sql.append('')
    sql.append('COMMIT;')
    sql.append('')
    return '\n'.join(sql)


# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------
def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except Exception:
        pass
    data_a = parse_doc_a()
    crop_names = {item['name'] for item in data_a['crops']}
    data_b = parse_doc_b(crop_names)
    permission_rows = build_permission_rows()
    anomalies = data_a['anomalies'] + data_b['anomalies']

    # 中间 JSON（审计）
    def dump(name, payload):
        with open(os.path.join(HERE, name), 'w', encoding='utf-8') as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)

    dump('crop_categories.json', data_a['categories'])
    dump('crops.json', data_a['crops'])
    dump('crop_conditions.json', data_a['conditions'])
    dump('crop_planting_methods.json', data_a['methods'])
    dump('crop_operation_templates.json', data_b['templates'])
    dump('climate_locations.json', data_a['climate_locations'])
    dump('climate_season_profiles.json', data_a['season_profiles'])
    dump('climate_hazard_profiles.json', data_a['hazard_profiles'])
    dump('permissions.json', permission_rows)

    rbac_sql = build_rbac_sql(permission_rows)
    reference_sql = build_reference_sql(data_a, data_b['templates'])
    with open(os.path.join(HERE, 'seed_rbac.sql'), 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(rbac_sql)
    with open(os.path.join(HERE, 'seed_reference.sql'), 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(reference_sql)
    # 同时提供 database 根目录下的等效种子脚本，便于直接执行
    with open(os.path.join(DBDIR, 'seed_rbac.sql'), 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(rbac_sql)
    with open(os.path.join(DBDIR, 'seed_reference.sql'), 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(reference_sql)

    schema_path = os.path.join(DBDIR, 'schema_v2.sql')
    with open(schema_path, 'r', encoding='utf-8') as handle:
        schema_sql = handle.read()
    main_header = '\n'.join([
        '-- =====================================================================',
        '-- 智慧农业信息管理平台 2.0 数据库一键初始化脚本（结构 + RBAC/配置 + A/B/气候种子）',
        '-- 目标库：smart_agriculture_v2（不删除、不修改旧库 smart_agriculture）',
        '-- 生成时间：' + datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        '-- 组成：database/schema_v2.sql + database/seeds/seed_rbac.sql + database/seeds/seed_reference.sql',
        '-- 执行：mysql -uroot -p --default-character-set=utf8mb4 < database/smart_agriculture_v2.sql',
        '-- 可重复执行：CREATE TABLE IF NOT EXISTS + 自然键 upsert + 推荐关系清空重灌。',
        '-- =====================================================================',
        '',
    ])
    main_sql = main_header + schema_sql.rstrip() + '\n\n' + rbac_sql.rstrip() + '\n\n' + reference_sql.rstrip() + '\n'
    with open(os.path.join(DBDIR, 'smart_agriculture_v2.sql'), 'w', encoding='utf-8', newline='\n') as handle:
        handle.write(main_sql)

    # 校验摘要
    permission_counter = Counter(row['type'] for row in permission_rows)
    validation = {
        'generatedAt': datetime.now().isoformat(timespec='seconds'),
        'referenceVersions': {'A': REF_A, 'B': REF_B},
        'sources': {
            'docA': os.path.basename(find_doc(333729)),
            'docB': os.path.basename(find_doc(251018)),
        },
        'counts': {
            'crop_categories': len(data_a['categories']),
            'crops': len(data_a['crops']),
            'crop_conditions': len(data_a['conditions']),
            'crop_planting_methods_total': len(data_a['methods']),
            'crop_planting_methods_general': data_a['method_general_count'],
            'crop_planting_methods_city': data_a['method_city_count'],
            'crop_operation_templates': len(data_b['templates']),
            'crop_operation_templates_by_type': data_b['operationCounter'],
            'climate_locations_builtin': len(data_a['climate_locations']),
            'climate_season_profiles': len(data_a['season_profiles']),
            'climate_hazard_profiles': len(data_a['hazard_profiles']),
            'permissions_total': len(permission_rows),
            'permissions_by_type': dict(permission_counter),
            'permissions_user_menus': len(USER_MENUS),
            'permissions_admin_menus': len(ADMIN_MENUS),
            'permissions_api': len(API_PERMISSIONS),
            'role_user_permissions': len(USER_ROLE_MENU_CODES) + len(USER_ROLE_API_CODES),
            'system_configs': len(SYSTEM_CONFIGS),
        },
        'expected': {
            'crop_categories': 100,
            'crops': 1000,
            'crop_conditions': 12000,
            'climate_locations_builtin': 29,
            'climate_season_profiles': 116,
            'climate_hazard_profiles': 116,
            'crop_operation_templates': 8039,
        },
        'notes': [
            '气候表城市“东莞市”“景洪（西双版纳）”按设计29城市名称规范为“东莞”“景洪”。',
            '气候表地面气压单位为hPa，按设计单位kPa除以10入库。',
            '种植方式推荐实际为27042条（通用1910+城市25132），设计4.8估算“约4.1万条”以实际解析为准；不推荐城市不生成记录。',
            '种植方式城市推荐每个城市仅一个主推荐方式，rank=1；通用方式按文档顺序rank递增。',
            '农事模板按B表分号条目逐条解析：播种1000、施肥2938、灌溉2153、除草1948，合计8039；含“商品有机肥 500 kg/亩 + 复合肥 20 kg/亩”的多物料施肥条目合并为一行，material 以“+”连接物料、amount_per_mu 为各物料用量之和（520 kg/亩），逐物料明细未单独入库，文档B原文与中间JSON crop_operation_templates.json 可供核对。',
            'B表“—（由培养料供肥，无需追肥）”等44条无施肥作业说明保留为day_offset=0、amount_per_mu=0的模板；除草amount=0、material=人工/机械除草；播种量全部为空。',
            '参考数据种子对种植方式推荐使用清空重灌；其他引用表使用自然键UPDATE+INSERT幂等写入。',
            '文档A中36种水生作物的氧气/二氧化碳条件为不等式表达（如“溶解氧≥5 mg/L”“游离CO₂≤20 mg/L”），已解析为单侧下限/上限并保留mg/L单位与raw_value；其余数值条件均为区间。',
        ],
        'numericInequalityConditions': {
            'count': len(data_a['inequality_conditions']),
            'byKey': dict(Counter(item['conditionKey'] for item in data_a['inequality_conditions'])),
            'samples': data_a['inequality_conditions'][:4],
        },
        'anomalies': anomalies,
    }
    dump('seed_validation.json', validation)

    print(json.dumps(validation['counts'], ensure_ascii=False, indent=2))
    print('ANOMALIES:', len(anomalies))
    for item in anomalies[:30]:
        print(' -', item)
    print('SQL:', os.path.join(DBDIR, 'smart_agriculture_v2.sql'))
    return 0 if not anomalies else 2


if __name__ == '__main__':
    sys.exit(main())

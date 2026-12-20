const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const PROJECT_ROOT = path.resolve(__dirname, '..', '..')
const LOG_ROOT = path.join(PROJECT_ROOT, '访问日志')
const LOG_FILE_NAME = '访问日志.txt'
const AGGREGATE_LOG_PATH = path.join(__dirname, '..', 'logs', 'access.log')
const ACCESS_LOG_ENABLED = process.env.NODE_ENV !== 'test'
const SERVER_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'

const SENSITIVE_KEY_PATTERN = /(password|passwd|pwd|token|secret|authorization|cookie)/i
const RESOURCE_LABELS = {}

fs.mkdirSync(LOG_ROOT, { recursive: true })
fs.mkdirSync(path.dirname(AGGREGATE_LOG_PATH), { recursive: true })

function sanitize(value, maxLength = 200) {
  const text = String(value === undefined || value === null ? '' : value)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}

function normalizeIp(value) {
  let ip = String(value || '').trim()
  if (!ip) return ''
  if (ip.toLowerCase().startsWith('::ffff:')) ip = ip.slice(7)
  if (ip.includes('%')) ip = ip.split('%')[0]
  return ip.toLowerCase()
}

function buildLocalAddresses() {
  const addresses = new Set(['127.0.0.1', '::1'])
  const interfaces = os.networkInterfaces()
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (entry && entry.address) addresses.add(normalizeIp(entry.address))
    }
  }
  return addresses
}

let localAddresses = buildLocalAddresses()
let localAddressesBuiltAt = Date.now()

function isLocalAddress(ip) {
  if (Date.now() - localAddressesBuiltAt > 60000) {
    localAddresses = buildLocalAddresses()
    localAddressesBuiltAt = Date.now()
  }
  const normalized = normalizeIp(ip)
  return normalized === '::1' || /^127\./.test(normalized) || localAddresses.has(normalized)
}

function getClientIp(req) {
  return normalizeIp(req.ip || req.socket?.remoteAddress || '') || 'unknown'
}

function isValidTimeZone(value) {
  if (!value || typeof value !== 'string' || value.length > 80) return false
  if (!/^[A-Za-z0-9_+\-/]+$/.test(value)) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date())
    return true
  } catch (_error) {
    return false
  }
}

function getClientTimeZone(req) {
  const header = req.get('x-client-timezone')
  return isValidTimeZone(header) ? header.trim() : SERVER_TIME_ZONE
}

function getDateTimeParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  return Object.fromEntries(parts.map((part) => [part.type, part.value]))
}

function formatDateTime(date, timeZone) {
  try {
    const parts = getDateTimeParts(date, timeZone)
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
  } catch (_error) {
    return date.toISOString()
  }
}

function formatUtcOffset(date, timeZone) {
  for (const style of ['longOffset', 'shortOffset']) {
    try {
      const value = new Intl.DateTimeFormat('en-US', {
        timeZone,
        timeZoneName: style,
      })
        .formatToParts(date)
        .find((part) => part.type === 'timeZoneName')?.value
      if (!value) continue
      if (value === 'GMT' || value === 'UTC') return 'UTC+00:00'
      return value.replace(/^(GMT|UTC)/, 'UTC')
    } catch (_error) {
      // Try the shorter offset style below.
    }
  }
  return ''
}

function describeDevice(req) {
  const userAgent = sanitize(req.get('user-agent') || '')
  if (!userAgent) return '未知设备'
  if (/curl|PostmanRuntime|insomnia|node-fetch|undici|python-requests|HeadlessChrome/i.test(userAgent)) {
    return '接口工具'
  }
  if (/iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(userAgent)) return '平板'
  if (/Mobile|Android|iPhone|iPod|Windows Phone|HarmonyOS/i.test(userAgent)) return '手机'
  return '电脑'
}

function getOperator(req) {
  const username = req.user?.user?.username
  return username ? sanitize(username, 60) : ''
}

function summarizePayload(req) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return ''
  const body = req.body
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ''
  const entries = []
  for (const [key, value] of Object.entries(body)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue
    let text
    if (value === null || value === undefined) {
      text = 'null'
    } else if (Array.isArray(value)) {
      text = `[${value.length}项]`
    } else if (typeof value === 'object') {
      text = '[对象]'
    } else {
      text = sanitize(value, 80)
    }
    entries.push(`${key}=${text}`)
    if (entries.length >= 8) {
      entries.push('…')
      break
    }
  }
  return entries.join(', ')
}

function withId(label, id, idName = 'ID') {
  return `${label}（${idName}=${id}）`
}

const ACTION_RULES = []

function addRule(method, pattern, action) {
  ACTION_RULES.push({ method: method.toUpperCase(), pattern, action })
}

function addCrud(resource, label, idName, options = {}) {
  RESOURCE_LABELS[resource] = label
  addRule('GET', new RegExp(`^/${resource}$`), options.list || `查看${label}列表`)
  if (options.create !== null) {
    addRule('POST', new RegExp(`^/${resource}$`), options.create || `新增${label}`)
  }
  if (options.detail !== false) {
    addRule('GET', new RegExp(`^/${resource}/(\\d+)$`), (_req, match) =>
      withId(`查看${label}详情`, match[1], idName),
    )
  }
  if (options.update !== null) {
    addRule('PUT', new RegExp(`^/${resource}/(\\d+)$`), (_req, match) =>
      withId(options.update || `编辑${label}`, match[1], idName),
    )
  }
  if (options.remove !== null) {
    addRule('DELETE', new RegExp(`^/${resource}/(\\d+)$`), (_req, match) =>
      withId(options.remove || `删除${label}`, match[1], idName),
    )
  }
}

addRule('GET', /^\/health$/, '健康检查')
addRule('POST', /^\/auth\/register$/, '注册账号')
addRule('POST', /^\/auth\/login$/, '登录系统')
addRule('GET', /^\/auth\/me$/, '获取当前登录信息')
addRule('POST', /^\/auth\/logout$/, '退出登录')
addRule('GET', /^\/system\/public-config$/, '读取平台公开配置')

addRule('PUT', /^\/users\/me$/, '修改个人资料')
addRule('PUT', /^\/users\/me\/password$/, '修改登录密码')
addRule('GET', /^\/users\/options$/, '读取用户选项')
addCrud('users', '用户', '用户ID', {
  create: '新增用户',
  update: '编辑用户',
  remove: '删除用户',
})
addRule('PUT', /^\/users\/(\d+)\/roles$/, (_req, match) =>
  withId('分配用户角色', match[1], '用户ID'),
)
addRule('PATCH', /^\/users\/(\d+)\/status$/, (_req, match) =>
  withId('修改用户状态', match[1], '用户ID'),
)
addRule('POST', /^\/users\/(\d+)\/reset-password$/, (_req, match) =>
  withId('重置用户密码', match[1], '用户ID'),
)

addCrud('roles', '角色', '角色ID', {
  create: '新增角色',
  update: '编辑角色',
  remove: '删除角色',
})
addRule('GET', /^\/roles\/(\d+)\/permissions$/, (_req, match) =>
  withId('查看角色权限', match[1], '角色ID'),
)
addRule('PUT', /^\/roles\/(\d+)\/permissions$/, (_req, match) =>
  withId('配置角色权限', match[1], '角色ID'),
)
addRule('GET', /^\/permissions\/tree$/, '查看权限树')

addCrud('crop-categories', '作物分类', '分类ID', {
  create: '新增作物分类',
  update: '编辑作物分类',
  remove: '删除作物分类',
})
addCrud('crops', '作物', '作物ID', {
  create: '新增作物',
  update: '编辑作物',
  remove: '删除作物',
})
addRule('GET', /^\/crops\/(\d+)\/operation-templates$/, (_req, match) =>
  withId('查看作物农事模板', match[1], '作物ID'),
)
addRule('PUT', /^\/crops\/(\d+)\/conditions$/, (_req, match) =>
  withId('更新作物适种条件', match[1], '作物ID'),
)
addRule('DELETE', /^\/crops\/(\d+)\/conditions$/, (_req, match) =>
  withId('删除作物适种条件', match[1], '作物ID'),
)

addCrud('climate-locations', '气候场景', '场景ID', {
  create: '新增气候场景',
  update: '编辑气候场景',
  remove: '删除气候场景',
})
addRule('PATCH', /^\/climate-locations\/(\d+)\/status$/, (_req, match) =>
  withId('更新气候场景状态', match[1], '场景ID'),
)

addCrud('farms', '农场', '农场ID', {
  list: '查看农场列表',
  create: '创建农场申请',
  update: '修改农场',
  remove: null,
})
addRule('POST', /^\/farms\/(\d+)\/simulation-runs$/, (_req, match) =>
  withId('启动模拟运行', match[1], '农场ID'),
)
addRule('POST', /^\/farms\/(\d+)\/submit$/, (_req, match) =>
  withId('提交农场申请', match[1], '农场ID'),
)
addRule('GET', /^\/farms\/(\d+)\/available-area$/, (_req, match) =>
  withId('查询农场可用面积', match[1], '农场ID'),
)
addRule('POST', /^\/farms\/(\d+)\/regions$/, (_req, match) =>
  withId('新增农场区域', match[1], '农场ID'),
)
addRule('PATCH', /^\/farms\/(\d+)\/status$/, (_req, match) =>
  withId('修改农场状态', match[1], '农场ID'),
)

addCrud('farm-regions', '区域', '区域ID', {
  list: '查看区域列表',
  create: null,
  update: '编辑区域',
  remove: '删除区域',
})

addCrud('farm-config-versions', '配置版本', '版本ID', {
  list: '查看配置版本列表',
  create: '创建配置版本',
  update: null,
  remove: null,
})
addRule('PUT', /^\/farm-config-versions\/(\d+)\/metrics$/, (_req, match) =>
  withId('保存区域阈值指标', match[1], '版本ID'),
)
addRule('POST', /^\/farm-config-versions\/(\d+)\/metrics\/reset$/, (_req, match) =>
  withId('重置区域阈值指标', match[1], '版本ID'),
)
addRule('POST', /^\/farm-config-versions\/(\d+)\/detectors$/, (_req, match) =>
  withId('新增侦测器', match[1], '版本ID'),
)
addRule('PUT', /^\/farm-config-versions\/(\d+)\/detectors$/, (_req, match) =>
  withId('批量编辑侦测器', match[1], '版本ID'),
)
addRule('PUT', /^\/farm-config-versions\/(\d+)\/detectors\/(\d+)$/, (_req, match) =>
  `编辑侦测器（版本ID=${match[1]}，侦测器ID=${match[2]}）`,
)
addRule('DELETE', /^\/farm-config-versions\/(\d+)\/detectors$/, (_req, match) =>
  withId('批量删除侦测器', match[1], '版本ID'),
)
addRule('DELETE', /^\/farm-config-versions\/(\d+)\/detectors\/(\d+)$/, (_req, match) =>
  `删除侦测器（版本ID=${match[1]}，侦测器ID=${match[2]}）`,
)
addRule('POST', /^\/farm-config-versions\/(\d+)\/submit$/, (_req, match) =>
  withId('提交配置版本', match[1], '版本ID'),
)

addCrud('approvals', '审批', '审批ID', {
  list: '查看审批列表',
  create: null,
  update: null,
  remove: null,
})
addRule('POST', /^\/approvals\/(\d+)\/review$/, (_req, match) =>
  withId('审批申请', match[1], '审批ID'),
)

addCrud('planting-batches', '种植批次', '批次ID', {
  create: '新增种植批次',
  update: '编辑种植批次',
  remove: '删除种植批次',
})
addRule('GET', /^\/planting-batches\/(\d+)\/trace$/, (_req, match) =>
  withId('查看批次追溯', match[1], '批次ID'),
)
addRule('POST', /^\/planting-batches\/(\d+)\/plan-records$/, (_req, match) =>
  withId('生成计划农事', match[1], '批次ID'),
)

addCrud('farming-records', '农事记录', '农事记录ID', {
  create: '新增农事记录',
  update: '编辑农事记录',
  remove: '删除农事记录',
})
addRule('GET', /^\/farming-records\/template-suggestions$/, '获取农事模板建议')

addCrud('harvest-records', '采收记录', '采收记录ID', {
  create: '新增采收记录',
  update: '编辑采收记录',
  remove: '删除采收记录',
})

addCrud('simulation-runs', '模拟运行', '运行ID', {
  list: '查看模拟运行列表',
  create: null,
  update: null,
  remove: null,
})
addRule('POST', /^\/simulation-runs\/(\d+)\/advance$/, (_req, match) =>
  withId('推进模拟运行', match[1], '运行ID'),
)
addRule('PATCH', /^\/simulation-runs\/(\d+)\/mode$/, (_req, match) =>
  withId('切换模拟运行模式', match[1], '运行ID'),
)
addRule('POST', /^\/simulation-runs\/(\d+)\/finish$/, (_req, match) =>
  withId('结束模拟运行', match[1], '运行ID'),
)
addRule('POST', /^\/simulation-runs\/(\d+)\/replay$/, (_req, match) =>
  withId('复算模拟运行', match[1], '运行ID'),
)

addCrud('simulation-reports', '模拟报告', '报告ID', {
  list: '查看模拟报告列表',
  create: null,
  update: '编辑模拟报告',
  remove: '销毁模拟报告',
})
addRule('GET', /^\/simulation-reports\/unsubmitted$/, '查看待提交模拟报告')
addRule('POST', /^\/simulation-reports\/(\d+)\/submit$/, (_req, match) =>
  withId('提交模拟报告', match[1], '报告ID'),
)
addRule('POST', /^\/simulation-reports\/(\d+)\/review$/, (_req, match) =>
  withId('审核模拟报告', match[1], '报告ID'),
)
addRule('POST', /^\/simulation-reports\/(\d+)\/remind$/, (_req, match) =>
  withId('催办报告审核', match[1], '报告ID'),
)

addCrud('warnings', '预警', '预警ID', {
  list: '查看预警列表',
  create: null,
  update: null,
  remove: null,
})
addRule('POST', /^\/warnings\/(\d+)\/handle$/, (_req, match) =>
  withId('处理预警', match[1], '预警ID'),
)
addRule('POST', /^\/warnings\/(\d+)\/remind$/, (_req, match) =>
  withId('催办预警', match[1], '预警ID'),
)

addCrud('environment-observations', '环境观测', '观测ID', {
  list: '查看环境观测列表',
  create: null,
  update: null,
  remove: null,
})
addRule('GET', /^\/environment-observations\/latest$/, '查看最新环境观测')
addRule('GET', /^\/environment-observations\/trend$/, '查看环境观测趋势')

addRule('GET', /^\/statistics\/overview$/, '查看统计概览')
addRule('GET', /^\/statistics\/trend$/, '查看统计趋势')
addRule('GET', /^\/statistics\/breakdown$/, '查看统计分布')
addRule('GET', /^\/dashboard\/user-overview$/, '查看用户端首页')
addRule('GET', /^\/dashboard\/admin-overview$/, '查看管理端首页')

addCrud('notifications', '通知', '通知ID', {
  list: '查看通知列表',
  create: null,
  update: null,
  remove: null,
  detail: false,
})
addRule('GET', /^\/notifications\/unread-count$/, '查询未读通知数量')
addRule('POST', /^\/notifications\/read-all$/, '将全部通知标记为已读')
addRule('PATCH', /^\/notifications\/(\d+)\/read$/, (_req, match) =>
  withId('标记通知已读', match[1], '通知ID'),
)

addRule('GET', /^\/system-configs$/, '查看系统配置')
addRule('PUT', /^\/system-configs$/, '修改系统配置')
addRule('GET', /^\/operation-logs$/, '查看操作日志列表')

function describeGenericAction(method, pathName) {
  const segments = pathName.split('/').filter(Boolean)
  const resourceKey = segments[0] || ''
  const label = RESOURCE_LABELS[resourceKey] || resourceKey || '接口'
  const numericId = segments.find((segment) => /^\d+$/.test(segment))
  const suffix = numericId ? `（ID=${numericId}）` : ''
  if (method === 'GET') return `查看${label}${suffix || '相关信息'}`
  if (method === 'POST') return `调用${label}接口${suffix}`
  if (method === 'PUT' || method === 'PATCH') return `修改${label}${suffix}`
  if (method === 'DELETE') return `删除${label}${suffix}`
  return `访问${label}接口${suffix}`
}

function describeAction(req) {
  const method = req.method.toUpperCase()
  const rawPath = String(req.originalUrl || req.url || '/').split('?')[0]
  const pathName = rawPath.replace(/^\/api(?=\/|$)/, '').replace(/\/+$/, '') || '/'
  for (const rule of ACTION_RULES) {
    if (rule.method !== method) continue
    const match = rule.pattern.exec(pathName)
    if (!match) continue
    return typeof rule.action === 'function' ? rule.action(req, match) : rule.action
  }
  return describeGenericAction(method, pathName)
}

function writeAccessLog(ip, line) {
  if (!ACCESS_LOG_ENABLED) return
  const text = `${line}\n`
  try {
    fs.appendFileSync(AGGREGATE_LOG_PATH, text, { encoding: 'utf8' })
  } catch (error) {
    console.error('写入汇总访问日志失败：', error.message)
  }
  try {
    const local = isLocalAddress(ip)
    const folderName = local
      ? '本机'
      : (normalizeIp(ip) || '未知IP')
          .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
          .replace(/[. ]+$/, '')
          .slice(0, 80) || '未知IP'
    const directory = path.join(LOG_ROOT, folderName)
    fs.mkdirSync(directory, { recursive: true })
    fs.appendFileSync(path.join(directory, LOG_FILE_NAME), text, { encoding: 'utf8' })
  } catch (error) {
    console.error('写入分 IP 访问日志失败：', error.message)
  }
}

function buildLogLine(req, res, requestTime, durationMs) {
  const ip = getClientIp(req)
  const timeZone = getClientTimeZone(req)
  const offset = formatUtcOffset(requestTime, timeZone)
  const fields = [
    `IP=${ip}`,
    `时区=${timeZone}${offset ? ` (${offset})` : ''}`,
    `时间=${formatDateTime(requestTime, timeZone)}`,
    `接口=${req.method.toUpperCase()} ${sanitize(req.originalUrl || req.url || '/', 500)}`,
    `行为=${describeAction(req)}`,
    `设备=${describeDevice(req)}`,
    `范围=${isLocalAddress(ip) ? '本机' : '非本机'}`,
  ]
  const operator = getOperator(req)
  if (operator) fields.push(`操作人=${operator}`)
  const params = summarizePayload(req)
  if (params) fields.push(`参数=${params}`)
  fields.push(`状态=${res.statusCode}`)
  fields.push(`耗时=${durationMs.toFixed(1)}ms`)
  return fields.join(' | ')
}

function middleware(req, res, next) {
  const requestTime = new Date()
  const startedAt = process.hrtime.bigint()
  res.on('finish', () => {
    try {
      if (req.method === 'OPTIONS') return
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6
      const line = buildLogLine(req, res, requestTime, durationMs)
      writeAccessLog(getClientIp(req), line)
    } catch (error) {
      console.error('生成接口访问日志失败：', error.message)
    }
  })
  next()
}

module.exports = {
  middleware,
  LOG_ROOT,
  LOG_FILE_NAME,
  AGGREGATE_LOG_PATH,
}

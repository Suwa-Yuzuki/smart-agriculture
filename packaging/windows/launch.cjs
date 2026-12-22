'use strict'
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const http = require('node:http')
const crypto = require('node:crypto')
const { spawn, execFile } = require('node:child_process')
const { setTimeout: delay } = require('node:timers/promises')
const { once } = require('node:events')
const mysql = require('mysql2/promise')
const express = require('express')
const home = path.join(process.env.LOCALAPPDATA, 'SmartAgriculture', 'v2')
const base = path.resolve(__dirname, '../runtime/mysql')
const web = path.resolve(__dirname, '../web')
const host = '127.0.0.1'
const schema = 'smart_agriculture_v2'
const state = path.join(home, 'settings.json')
const data = path.join(home, 'data')
const ready = path.join(home, 'initialized')
const exe = path.join(base, 'bin/mysqld.exe')
const secret = () => crypto.randomBytes(32).toString('hex')
const lockName = '\\\\.\\pipe\\smart-agri-' + crypto.createHash('sha256').update(home).digest('hex').slice(0,24)
let db, admin, server, lock, url, stopping = false, connected = false
const save = (file, obj) => {
  fs.writeFileSync(file + '.tmp', JSON.stringify(obj), { mode: 0o600 })
  fs.renameSync(file + '.tmp', file)
}
function browser(address) {
  if (process.env.AGRI_NO_BROWSER === '1') return
  if (/^http:\/\/127\.0\.0\.1:\d+\/login$/.test(address)) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler',address], { windowsHide:true },
      err => { if (err) console.log('请手动打开', address) })
  }
}
async function singleInstance() {
  lock = net.createServer(c => c.end(url || 'starting'))
  lock.listen(lockName)
  try { await once(lock, 'listening'); return true } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e
    const client = net.connect(lockName)
    client.setTimeout(2000, () => client.destroy())
    client.on('error', () => {})
    client.on('data', chunk => {
      console.log('程序已在运行或启动中。')
      browser(chunk.toString())
    })
    return false
  }
}
async function port() {
  const listener = net.createServer().listen(0, host)
  await once(listener, 'listening')
  const number = listener.address().port
  await new Promise(resolve => listener.close(resolve))
  return number
}
function mysqlProcess(args) {
  const log = fs.openSync(path.join(home, 'mysql.log'), 'a')
  const child = spawn(exe, ['--no-defaults', '--console', '--no-monitor', '--basedir='+base,
    '--datadir='+data, '--skip-log-bin','--mysqlx=OFF','--bind-address='+host,
    '--secure-file-priv=NULL','--innodb-buffer-pool-size=64M', ...args],
    {cwd:home, windowsHide:true, stdio:['ignore', log, log]})
  fs.closeSync(log)
  return child
}
function exited(code) {
  return new Error('MySQL 启动失败 (' + code + ')。请查看 ' + path.join(home, 'mysql.log') +
    '，若缺少 VC++ x64 运行库，请按 README.txt 安装。')
}
async function connect(cfg, number) {
  const conn = await mysql.createConnection({host,port:number, user:'root',password:cfg.root,
    serverPublicKey:fs.readFileSync(path.join(data,'public_key.pem')),
    connectTimeout:1300,multipleStatements:true,charset:'utf8mb4'})
  // On Windows @@datadir can be reported in the system code page. Compare IDs instead.
  const [rows] = await conn.query('SELECT @@server_uuid AS uuid')
  const expected = fs.readFileSync(path.join(data,'auto.cnf'),'utf8').match(/^server-uuid=(.+)$/m)?.[1]
  if (!expected || rows[0].uuid !== expected) {
    await conn.end()
    throw new Error('数据库目录不匹配，已取消操作。')
  }
  return conn
}
async function startDatabase(cfg) {
  if (!fs.existsSync(data)) {
    if (fs.existsSync(ready)) throw new Error('找不到原数据库，请检查数据目录。')
    console.log('正在首次创建数据库，请勿关闭窗口…')
    const init = mysqlProcess(['--initialize-insecure'])
    const [code] = await once(init,'exit')
    if (code !== 0) throw exited(code)
  }
  // A prior console may have closed without giving the child time to exit.
  if (cfg.port && fs.existsSync(path.join(home,'mysql.pid'))) {
    try { admin = await connect(cfg,cfg.port) } catch { /* stale pid */ }
  }
  const boot = path.join(home,'bootstrap.sql')
  if (!admin) {
    cfg.port = await port()
    save(state,cfg)
    const options = ['--port='+cfg.port,'--pid-file='+path.join(home,'mysql.pid')]
    if (!fs.existsSync(ready)) {
      // MySQL processes this before accepting clients. No passwords on command lines.
      fs.writeFileSync(boot,"ALTER USER 'root'@'localhost' IDENTIFIED BY '"+cfg.root+"';\n",{mode:0o600})
      options.push('--init-file='+boot)
    }
    db = mysqlProcess(options)
    await once(db,'spawn')
    for (let i=0;i<180;i++) {
      if (db.exitCode !== null) throw exited(db.exitCode)
      try { admin = await connect(cfg,cfg.port); break } catch (err) {
        if (!['ECONNREFUSED','ECONNRESET','ETIMEDOUT','PROTOCOL_CONNECTION_LOST'].includes(err.code)) throw err
      }
      await delay(350)
    }
    if (!admin) throw new Error('数据库启动超时。')
  }
  admin.on('error', () => { if (!stopping) void stop(1) })
  await admin.query('SET SESSION wait_timeout=31536000')
  if (fs.existsSync(boot)) fs.unlinkSync(boot)
  if (!fs.existsSync(ready)) {
    console.log('正在导入作物、气候和权限资料…')
    await admin.query(fs.readFileSync(path.join(__dirname,'init.sql'),'utf8'))
    const [[check]] = await admin.query('SELECT COUNT(*) AS n FROM crops')
    if (check.n !== 1000) throw new Error('基础数据校验失败')
    await admin.query("CREATE USER IF NOT EXISTS 'agri'@'localhost' IDENTIFIED BY ?",[cfg.app])
    await admin.query("GRANT SELECT, INSERT, UPDATE, DELETE ON `smart\\_agriculture\\_v2`.* TO 'agri'@'localhost'")
    save(ready,{schema})
  }
}
async function stop(code=0) {
  if (stopping) return
  stopping=true
  console.log('正在停止服务…')
  const watchdog = setTimeout(()=>process.exit(1),30000)
  if (server?.listening) server.close()
  if (connected) {
    require('./services/simulationRunService').stopSimulationWorker()
    await require('./sockets').closeSocket().catch(()=>{})
    await require('./config/database').close().catch(()=>{})
  }
  if (admin) {
    await admin.query('SHUTDOWN').catch(()=>{})
    await admin.end().catch(()=>{})
  } else if (db?.exitCode === null) db.kill()
  if (db?.exitCode === null) await once(db,'exit').catch(()=>{})
  if (lock?.listening) lock.close()
  clearTimeout(watchdog)
  process.exit(code)
}
async function main() {
  if (!await singleInstance()) return
  console.log('\n  智慧农业信息管理平台  |  本机便携版\n')
  fs.mkdirSync(home,{recursive:true})
  if (!fs.existsSync(state)) {
    if (fs.existsSync(data)) throw new Error('请恢复原数据目录内的 settings.json。')
    save(state,{root:secret(),app:secret(),jwt:secret()})
  }
  const cfg = JSON.parse(fs.readFileSync(state,'utf8'))
  if (![cfg.root,cfg.app,cfg.jwt].every(v=>/^[a-f0-9]{64}$/.test(v))) throw new Error('配置文件无效')
  await startDatabase(cfg)
  const app = express()
  server=http.createServer(app)
  server.listen(0,host)
  await once(server,'listening')
  const origin='http://'+host+':'+server.address().port
  Object.assign(process.env,{DB_HOST:host,DB_PORT:String(cfg.port),DB_NAME:schema,DB_USER:'agri',
    DB_PASSWORD:cfg.app, JWT_SECRET:cfg.jwt, CORS_ORIGIN:origin, NODE_ENV:'production',
    DB_SERVER_PUBLIC_KEY:fs.readFileSync(path.join(data,'public_key.pem'),'utf8')})
  app.disable('x-powered-by')
  app.use((req,res,next) => {
    if (req.hostname !== host || (req.headers.origin && req.headers.origin !== origin)) return res.sendStatus(403)
    next()
  })
  app.use(express.static(web))
  app.get(/^(?!\/api(?:\/|$)|\/socket\.io(?:\/|$)).*/,(_,res)=>res.sendFile(path.join(web,'index.html')))
  app.use(require('./app'))
  await require('./config/database').authenticate()
  connected=true
  require('./sockets').initSocket(server)
  url=origin+'/login'
  console.log('\n用户端  '+url+'\n管理端  '+origin+'/admin/login\n数据目录  '+home)
  console.log('初始账号见 README.txt。按回车键停止服务并退出。\n')
  browser(url)
  process.stdin.resume()
  process.stdin.on('data',chunk=>{if(chunk.toString().includes('\n')) void stop()})
}
for (const sig of ['SIGINT','SIGTERM','SIGHUP']) process.on(sig,()=>void stop())
main().catch(err=>{console.error(err.code || '',err.message); void stop(1)})

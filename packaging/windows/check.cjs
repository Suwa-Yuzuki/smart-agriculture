// Run on an extracted copy. Test data is kept under a fresh temporary profile.
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const root = path.resolve(process.argv[2])
const LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'Agri 演示-'))
const env = {...process.env, LOCALAPPDATA, AGRI_NO_BROWSER: '1'}
const settings = path.join(LOCALAPPDATA, 'SmartAgriculture/v2/settings.json')
async function run(restart) {
  const child = spawn('cmd.exe', ['/d','/c','Start.bat'],{cwd:root, env, windowsHide:true})
  const finished = once(child,'exit')
  let output = ''
  child.stderr.pipe(process.stderr)
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', text => { output+=text })
  try {
    for (let i=0; i<1200 && !output.includes('/login') && child.exitCode === null; i++) {
      if (output.includes('失败') || output.includes('error') || output.includes('正在停止')) break
      await new Promise(resolve => setTimeout(resolve,100))
    }
    const origin = output.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    if (!origin) throw new Error(output)
    assert.equal(output.includes('正在导入'), !restart)
    const get = async (route,opts) => {
      const r = await fetch(origin+route,opts)
      assert.equal(r.status,200,route+' '+r.status)
      return r
    }
    assert.match(await (await get('/admin/login')).text(),/\/assets\//)
    assert.equal((await (await get('/api/health')).json()).data.database,'connected')
    await get('/socket.io/?EIO=4&transport=polling')
    for (const [username,password,portal] of [['user1','User@123456','user'],['admin','Admin@123456','admin']]) {
      const {data} = await (await get('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},
        body:JSON.stringify({username,password,portal})})).json()
      if (portal==='admin') assert(data.user.mustChangePassword)
      else {
        const response = await get('/api/crops?pageSize=1',{headers:{Authorization:'Bearer '+data.token}})
        assert.equal((await response.json()).data.total,1000)
      }
    }
    const cfg = JSON.parse(fs.readFileSync(settings))
    const mysql = require(path.join(root,'backend/node_modules/mysql2/promise'))
    const conn = await mysql.createConnection({host:'127.0.0.1',port:cfg.port,user:'agri',password:cfg.app,
      database:'smart_agriculture_v2',serverPublicKey:fs.readFileSync(path.join(path.dirname(settings),'data/public_key.pem'))})
    try {
      if (!restart) await conn.query("UPDATE users SET real_name='持久化验证' WHERE username='user1'")
      const [[row]] = await conn.query("SELECT real_name FROM users WHERE username='user1'")
      assert.equal(row.real_name,'持久化验证')
    } finally { await conn.end() }
    console.log(restart ? 'Restart OK' : 'First run OK', origin, cfg.port)
  } finally {
    child.stdin.on('error',()=>{})
    child.stdin.end('\r\n')
    const [code] = await finished
    if (code) console.log(output.slice(-600))
    assert.equal(code,0)
  }
}
run(false).then(()=>run(true)).catch(err=>{ console.error(err);process.exitCode=1 })

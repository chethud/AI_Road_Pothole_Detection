import next from 'next'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {createServer,request} from 'node:http'
import {createServer as reservePort} from 'node:net'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const dev=process.argv.includes('--dev')
const demo=process.argv.includes('--demo')||process.env.DEMO_MODE==='true'||(dev&&process.env.DEMO_MODE!=='false')
const host=process.env.BIND_HOST||(demo?'127.0.0.1':'0.0.0.0')
const port=Number(process.env.PORT||3000)
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT must be between 1 and 65535.')
if(demo&&!['localhost','127.0.0.1','::1'].includes(host))throw new Error('Bind Demo Mode to a local loopback address.')
const venv=resolve(root,process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python')
const python=process.env.PYTHON_BIN||(existsSync(venv)?venv:process.platform==='win32'?'python':'python3')
const app=next({dev,dir:root,webpack:true,hostname:host,port})
await app.prepare()

const reservation=reservePort()
await new Promise((done,reject)=>reservation.once('error',reject).listen(0,'127.0.0.1',done))
const internalPort=reservation.address().port
await new Promise((done,reject)=>reservation.close(error=>error?reject(error):done()))
const env={...process.env,PORT:String(internalPort),HOST:'127.0.0.1',
  DEMO_MODE:String(demo),APP_ENV:demo||dev?'development':'production',
  YOLO_CONFIG_DIR:process.env.YOLO_CONFIG_DIR||resolve(root,'backend/outputs/ultralytics')}
const worker=spawn(python,[resolve(root,'backend/app.py')],{cwd:root,env,stdio:'inherit',windowsHide:true})
let workerError
worker.once('error',error=>{workerError=error})
let server
let stopping=false
function stop(code=0){
  if(stopping)return
  stopping=true
  server?.close()
  if(worker.exitCode===null) worker.kill()
  app.close().catch(()=>{}).finally(()=>process.exit(code))
}
worker.once('exit',code=>{
  if(!stopping&&server){console.error('The Python inference service stopped.');stop(code||1)}
})
process.on('SIGINT',()=>stop())
process.on('SIGTERM',()=>stop())
let ready=false
for(let attempt=0;attempt<60;attempt++){
  if(workerError||worker.exitCode!==null)break
  try{
    const response=await fetch('http://127.0.0.1:'+internalPort+'/api/health',{signal:AbortSignal.timeout(1200)})
    if(response.ok&&(await response.json()).data.backend==='online'){ready=true;break}
  }catch{}
  await new Promise(done=>setTimeout(done,500))
}
if(!ready){
  console.error(workerError?.message||'The Python service did not start. Check configuration and install backend/requirements.txt.')
  stop(1)
}else{
  const handle=app.getRequestHandler()
  server=createServer((req,res)=>{
    if(!req.url?.startsWith('/api/')){handle(req,res);return}
    const headers={...req.headers,host:'127.0.0.1:'+internalPort}
    const upstream=request({hostname:'127.0.0.1',port:internalPort,path:req.url,method:req.method,headers,timeout:180000},incoming=>{
      res.writeHead(incoming.statusCode||502,incoming.headers)
      incoming.pipe(res)
      res.once('close',()=>{if(!res.writableFinished)incoming.destroy()})
    })
    upstream.on('timeout',()=>upstream.destroy(new Error('API timeout')))
    upstream.on('error',()=>{
      if(res.headersSent){res.destroy();return}
      res.writeHead(502,{'Content-Type':'application/json'})
      res.end(JSON.stringify({success:false,message:'The inference service is temporarily unavailable.',error_code:'UPSTREAM_UNAVAILABLE'}))
    })
    req.once('aborted',()=>upstream.destroy())
    req.pipe(upstream)
  })
  server.on('error',error=>{console.error(error.message);stop(1)})
  server.listen(port,host,()=>console.log('PotholeWatch available at http://'+(host==='::1'?'[::1]':host)+':'+port))
}

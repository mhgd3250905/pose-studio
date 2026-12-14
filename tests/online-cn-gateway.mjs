// Isolated Caddy and a real verified CN package. Never read the host's gateway config.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID, X509Certificate } from 'node:crypto';
import { chromium } from 'playwright';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { controller } from '../deploy/studio/release.mjs';

const {STUDIO_CADDY:caddy,STUDIO_OPENSSL:openssl,STUDIO_RELEASE:id}=process.env;
assert.ok(caddy && openssl && id,'Set STUDIO_CADDY, STUDIO_OPENSSL and STUDIO_RELEASE');
const ctl=controller('cn');
const {regions:{cn}}=await ctl.load('regions',id);
const {studioServer}=await ctl.load('server',id);
const {hostGuard}=await ctl.load('traffic',id);
const root=mkdtempSync(join(tmpdir(),'studio-cn-test-'));
const env={...process.env,HOME:root,USERPROFILE:root,APPDATA:root,LOCALAPPDATA:root,
  XDG_DATA_HOME:root,XDG_CONFIG_HOME:root,XDG_CACHE_HOME:root};
const opts={cwd:root,env,windowsHide:true};
const neighbor='neighbor.test';
let app,proxy,port,ca,exited;
let logs='';

async function browserCheck(owner) {
  const key=new X509Certificate(ca).publicKey.export({type:'spki',format:'der'});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:[
    '--host-resolver-rules=MAP '+cn.host+' 127.0.0.1:'+port+', MAP * ~NOTFOUND','--no-proxy-server',
    '--disable-background-networking','--ignore-certificate-errors-spki-list='+createHash('sha256').update(key).digest('base64'),
    '--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  try {
    const p=await browser.newPage({viewport:{width:360,height:780}});
    p.setDefaultTimeout(12000);
    const errors=[],requests=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if (r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname);});
    p.on('request',r=>requests.push(new URL(r.url()).pathname));
    const origin='https://'+cn.host;
    await p.goto(origin+'/?lang=zh#gallery');
    const form=p.locator('#content form');
    await form.waitFor();
    assert.match(await form.innerText(),/登录/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await p.locator('#language').click();
    await form.getByText('Sign in',{exact:true}).waitFor();
    assert.doesNotMatch(await p.locator('body').innerText(),/invite|sign up|recover/i);
    assert.equal(requests.includes('/api/gallery'),false);
    await form.locator('[name=email]').fill(owner.email);
    await form.locator('[name=password]').fill(owner.password);
    await form.locator('button').click();
    await p.locator('#tools a[href="/edit/"]').waitFor();
    await p.locator('#manage').click();
    await p.locator('#tools button').first().waitFor();
    assert.equal(await p.locator('#tools button').count(),1);
    assert.doesNotMatch(await p.locator('#content').innerText(),/invite code/i);
    await p.setViewportSize({width:1366,height:800});
    await p.goto(origin+'/edit/',{waitUntil:'commit'});
    await p.locator('#cloudSave:enabled').waitFor({timeout:120000});
    await p.goto(origin+'/#studio');
    await p.locator('#account button.quiet').click();
    await form.waitFor();
    assert.equal(requests.includes('/api/gallery'),false);
    assert.deepEqual(errors,[]);
    console.log('CN bilingual owner sign-in, administration, packaged editor and sign-out passed');
  } finally { await browser.close(); }
}

function send(path,status,{host=cn.host,sni=host,headers={},data}={}) {
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',servername:sni,port,ca,agent:false,path,
      method:data?'POST':'GET',headers:{host,...(data?{'content-type':'application/json',
        origin:'https://'+cn.host}:{}),...headers}},res=>{
      const parts=[];
      res.on('data',b=>parts.push(b)).on('error',reject).on('end',()=>{
        try {
          assert.equal(res.statusCode,status,path+' HTTP '+res.statusCode);
          resolve({body:Buffer.concat(parts),headers:res.headers});
        } catch(e) { reject(e); }
      });
    });
    req.on('error',reject).setTimeout(7000,()=>req.destroy(Error('Local gateway timeout')));
    req.end(data?JSON.stringify(data):undefined);
  });
}

try {
  const sample={boot:'test',index:1,tx:0};
  const guard=hostGuard({region:'cn',baseline:{region:'cn',device:'eth0',...sample,usedBytes:0,
    measuredAt:Date.now(),resetAt:Date.now()+3600000},read:()=>sample});
  app=studioServer({region:'cn',filename:':memory:',httpsProxy:true,guard});
  let active=0,peak=0;
  app.server.on('connection',socket=>{
    peak=Math.max(peak,++active);
    socket.once('close',()=>{active--;});
  });
  await app.listen();
  const credentials={email:'owner@example.test',password:randomUUID()};
  await app.auth.seedAdmin(credentials.email,credentials.password);
  const socket=createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-keyout','test.key',
    '-out','test.crt','-days','1','-subj','/CN=studio.test','-addext',
    'subjectAltName=DNS:'+cn.host+',DNS:'+neighbor],{...opts,stdio:'pipe'});
  ca=readFileSync(join(root,'test.crt'));
  const draft=await ctl.plan(id);
  assert.ok(draft.includes('https://'+cn.host+':18971') && draft.includes('127.0.0.1:'+cn.port));
  const config=`{
    admin off
    persist_config off
    auto_https off
    skip_install_trust
    servers {
        protocols h1 h2
    }
}
https://${neighbor}:${port} {
    bind 127.0.0.1
    tls test.crt test.key
    respond "neighbor"
}
`+draft.replace(':18971',':'+port).replace(':'+cn.port,':'+app.server.address().port);
  writeFileSync(join(root,'Caddyfile'),config,{flag:'wx'});
  const args=['--config','Caddyfile','--adapter','caddyfile'];
  execFileSync(caddy,['validate',...args],{...opts,stdio:'pipe',timeout:12000});
  proxy=spawn(caddy,['run',...args],{...opts,stdio:['ignore','ignore','pipe']});
  proxy.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-1200);});
  exited=once(proxy,'exit');
  const neighborCheck=async()=>assert.equal((await send('/',200,{host:neighbor})).body.toString(),'neighbor');
  for(let n=0;;n++) {
    try { await neighborCheck(); break; }
    catch(e) {
      if (proxy.exitCode!==null) throw Error(logs);
      if (e.code!=='ECONNREFUSED' || n>=50) throw e;
      await delay(100);
    }
  }
  await send('/',421,{sni:neighbor});
  await send('/',421,{headers:{host:cn.host+':8443'}});
  await send('/edit/',401);
  await send('/api/login',403,{data:credentials,headers:{origin:'https://'+neighbor}});
  const login=await send('/api/login',200,{data:credentials,headers:{'x-forwarded-proto':'http'}});
  const raw=login.headers['set-cookie'][0];
  assert.ok(raw.startsWith('__Host-studio_cn=') && raw.includes('Secure') && raw.includes('HttpOnly'));
  const headers={cookie:raw.split(';')[0],'x-studio-user':JSON.parse(login.body).user.id};
  const data={id:null,baseVersion:0,name:'国内临时测试',payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
    cover:null,preview:{fps:30,frames:[Array(63).fill(0)]}};
  const {id:key}=JSON.parse((await send('/api/projects',200,{headers,data})).body);
  assert.deepEqual(JSON.parse((await send('/api/projects/'+key,200,{headers})).body).payload,data.payload);
  const asset='/edit/body-transfer.js';
  const first=await send(asset,200,{headers:{...headers,'accept-encoding':'br'}});
  assert.equal(first.headers['content-encoding'],'br');
  const tag={'if-none-match':first.headers.etag,'accept-encoding':'br'};
  await send(asset,304,{headers:{...headers,...tag}});
  await send(asset,401,{headers:tag});
  // A module burst used to exceed the application connection cap and produce 502s.
  await Promise.all([neighborCheck(),...Array.from({length:40},()=>send(asset,200,{headers}))]);
  assert.ok(peak<=16,'upstream connection limit exceeded');
  await browserCheck(credentials);
  console.log('Peak backend connections during module burst:',peak,
    'Node test process peak RSS (MiB):',Math.ceil(process.resourceUsage().maxRSS/1024));
  sample.tx=160e9;
  await send('/api/me',503,{headers});
  await neighborCheck();
  await new Promise(resolve=>app.server.close(resolve));
  await send('/api/me',502);
  await neighborCheck();
  console.log('CN Caddy TLS, isolation, login, save, revalidation, traffic cutoff and backend shutdown passed');
} finally {
  if (proxy?.pid && proxy.exitCode===null) { proxy.kill(); await exited; }
  if (app?.server.listening) await new Promise(resolve=>app.server.close(resolve));
  rmSync(root,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}

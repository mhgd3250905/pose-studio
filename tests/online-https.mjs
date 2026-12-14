// Exercise a real release behind a private Nginx instance. No system certificate,
// hosts-file edit, production database or external browser profile is used.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { X509Certificate, randomUUID, createHash } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { controller } from '../deploy/studio/release.mjs';
import { checkId, digest, manifest, verifyRelease } from '../deploy/studio/verify.mjs';
import { previewRoute } from '../deploy/studio/routes.mjs';

const {STUDIO_NGINX:nginx,STUDIO_OPENSSL:openssl,STUDIO_RELEASE:id}=process.env;
assert.ok(nginx && openssl && id,'Set STUDIO_NGINX, STUDIO_OPENSSL and STUDIO_RELEASE');
checkId(id);
const source=fileURLToPath(new URL('../out/studio-releases/'+id,import.meta.url));
const {files}=verifyRelease(source,id);
const root=mkdtempSync(join(tmpdir(),'pose-https-test-'));
const opts={cwd:root,windowsHide:true,stdio:'pipe',timeout:12000};
const args=['-p',root.replaceAll('\\','/')+'/', '-c','nginx.conf'];
const sites={}, controllers={}, apps=new Map();
let proxy,browser,ca;
const owner={email:'owner@example.test',password:randomUUID()};

async function port() {
  const s=createServer();
  s.listen(0,'127.0.0.1');
  await once(s,'listening');
  const n=s.address().port;
  await new Promise(resolve=>s.close(resolve));
  return n;
}
async function start(region) {
  const ctl=controllers[region];
  const [{studioServer},{hostGuard}]=await Promise.all([ctl.load('server'),ctl.load('traffic')]);
  const filename=join(root,'studio-data',region,region+'.sqlite');
  assert.throws(()=>studioServer({region,filename,httpsProxy:true}),/基线/);
  const sample={boot:'mock',index:2,tx:0};
  const guard=hostGuard({region,baseline:{region,device:'eth0',...sample,usedBytes:0,
    measuredAt:Date.now(),resetAt:Date.now()+3600000},read:()=>sample});
  const app=studioServer({region,filename,guard,httpsProxy:true});
  const url=await app.listen(sites[region].port);
  apps.set(region,app);
  sites[region].port=app.server.address().port;
  // Reuse the same listening port after a rollback, never a prior TCP connection.
  const status=await new Promise((resolve,reject)=>{
    get(url+'/api/me',{agent:false,headers:{host:sites[region].host}},res=>{
      res.resume();
      res.on('end',()=>resolve(res.statusCode)).on('error',reject);
    }).on('error',reject);
  });
  assert.equal(status,403);
  return app;
}
async function stop(region) {
  const app=apps.get(region);
  if (!app) return;
  await new Promise(resolve=>app.server.close(resolve));
  apps.delete(region);
}
function hit(site,path,status,{headers={},data,servername=site.host}={}) {
  return new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:site.listen,servername,ca,agent:false,path,
      method:data?'POST':'GET',headers:{host:site.host,...(data?{'content-type':'application/json',
      origin:'https://'+site.host}:{}),...headers}},res=>{
      const parts=[];
      res.on('data',b=>parts.push(b)).on('error',reject).on('end',()=>{
        try {
          assert.equal(res.statusCode,status,path+' status '+res.statusCode);
          const body=Buffer.concat(parts);
          resolve({headers:res.headers,body,json:()=>JSON.parse(body)});
        } catch(e) { reject(e); }
      });
    });
    req.on('error',reject).setTimeout(10000,()=>req.destroy(Error('TLS timeout')));
    req.end(data?JSON.stringify(data):undefined);
  });
}

// A second candidate is identical except for a visible marker in the portal.
function makeVersions() {
  const builds=join(root,'studio-releases');
  mkdirSync(builds);
  cpSync(source,join(builds,id),{recursive:true});
  const stage=join(builds,'fixture');
  cpSync(source,stage,{recursive:true});
  const entry=files.find(row=>row.path==='online/public/index.html');
  const html=join(stage,entry.path);
  appendFileSync(html,'\n<!-- release-fixture -->');
  const body=readFileSync(html);
  Object.assign(entry,{size:body.length,sha256:digest(body)});
  const bytes=manifest(files),other=digest(bytes);
  writeFileSync(join(stage,'manifest.json'),bytes);
  renameSync(stage,join(builds,other));
  return other;
}
async function launchProxy() {
  for (const name of ['certs','logs','temp']) mkdirSync(join(root,name));
  const names=[sites.cn.host,sites.global.host,'neighbor.test'];
  execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-keyout','test.key',
    '-out','test.crt','-days','1','-subj','/CN=studio.test','-addext',
    'subjectAltName='+names.map(x=>'DNS:'+x).join(',')],opts);
  ca=readFileSync(join(root,'test.crt'));
  let config='worker_processes 1; pid logs/nginx.pid; error_log logs/error.log; events { worker_connections 256; }\n'+
    'http { access_log off; server { listen 127.0.0.1:'+sites.cn.listen+' ssl default_server; '+
    'server_name neighbor.test; ssl_certificate test.crt; ssl_certificate_key test.key; return 200 "neighbor"; }\n';
  for (const site of Object.values(sites)) {
    for (const ext of ['crt','key']) cpSync(join(root,'test.'+ext),join(root,'certs',site.host+'.'+ext));
    config+=previewRoute(site,site.listen);
  }
  writeFileSync(join(root,'nginx.conf'),config+'}\n');
  execFileSync(nginx,[...args,'-t'],opts);
  proxy=spawn(nginx,[...args,'-g','daemon off;'],{cwd:root,windowsHide:true,stdio:'ignore'});
  await once(proxy,'spawn');
  for (let n=0;n<60;n++) {
    try { await hit(sites.cn,'/api/me',200); return; }
    catch(e) { if (e.code!=='ECONNREFUSED' || proxy.exitCode!==null) throw e; }
    await delay(100);
  }
  throw Error('Test ingress did not start');
}
async function browserCheck() {
  const spki=new X509Certificate(ca).publicKey.export({type:'spki',format:'der'});
  const rules=Object.values(sites).map(s=>'MAP '+s.host+' 127.0.0.1:'+s.listen);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:[
    '--host-resolver-rules='+[...rules,'MAP * ~NOTFOUND'].join(', '),'--no-proxy-server',
    '--disable-background-networking','--ignore-certificate-errors-spki-list='+createHash('sha256').update(spki).digest('base64'),
    '--use-gl=angle','--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader']});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if (r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname);});
  const origin='https://'+sites.global.host;
  await page.goto(origin+'/?lang=en');
  assert.equal(await page.evaluate(async data=>(await fetch('/api/login',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).status,owner),200);
  const cookies=await page.context().cookies();
  assert.ok(cookies.some(c=>c.name==='__Host-studio_global' && c.secure && c.httpOnly && c.sameSite==='Strict'));
  assert.ok(cookies.some(c=>c.name==='__Host-studio_lang' && c.secure && c.value==='en'));
  await page.goto(origin+'/edit/',{waitUntil:'commit'});
  try {
    await page.locator('#cloudSave:enabled').waitFor({timeout:90000});
    assert.equal(await page.locator('html').getAttribute('lang'),'en');
    await page.locator('#language').click({timeout:6000});
    await page.waitForFunction(()=>document.documentElement.lang==='zh-CN');
  } finally { assert.deepEqual(errors,[]); }
  await page.goto('https://'+sites.cn.host+'/');
  assert.equal(await page.evaluate(async()=>!!(await (await fetch('/api/me')).json()).user),false);
  await browser.close(); browser=null;
}

try {
  const other=makeVersions();
  for (const region of ['cn','global']) {
    const ctl=controllers[region]=controller(region,root);
    assert.equal(ctl.show().current,'off');
    assert.match(await ctl.plan(id),region==='cn'?/bind 127\.0\.0\.1/:/listen 127\.0\.0\.1:/);
    const {regions}=await ctl.load('regions',id);
    sites[region]={...regions[region],port:0,listen:await port()};
    ctl.select('off',id);
    assert.throws(()=>ctl.select('off',other),/changed/);
    mkdirSync(join(root,'studio-data',region),{recursive:true});
    const app=await start(region);
    await app.auth.seedAdmin(owner.email,owner.password);
  }
  const {cn,global}=sites;
  await launchProxy();
  const neighbor=async()=>assert.equal((await hit({...cn,host:'neighbor.test'},'/',200)).body.toString(),'neighbor');
  await neighbor();
  await hit(cn,'/',421,{servername:'neighbor.test'});
  await hit(global,'/',421,{headers:{host:cn.host}});
  const sessions={};
  for (const [region,site] of Object.entries(sites)) {
    await hit(site,'/api/login',403,{data:owner,headers:{origin:'https://'+(region==='cn'?global:cn).host}});
    const response=await hit(site,'/api/login',200,{data:owner,headers:{'x-forwarded-proto':'http'}});
    const raw=response.headers['set-cookie'][0];
    assert.ok(raw.startsWith('__Host-studio_'+region+'=') && raw.includes('; Secure') &&
      raw.includes('HttpOnly') && raw.includes('SameSite=Strict') && !raw.includes('Domain='));
    const headers=sessions[region]={cookie:raw.split(';')[0],'x-studio-user':response.json().user.id};
    const asset='/edit/body-transfer.js';
    const first=await hit(site,asset,200,{headers:{...headers,'accept-encoding':'br'}});
    assert.equal(first.headers['content-encoding'],'br');
    assert.match(first.headers['cache-control'],/private.*must-revalidate/);
    const tag={'if-none-match':first.headers.etag,'accept-encoding':'br'};
    await hit(site,asset,304,{headers:{...headers,...tag}});
    await hit(site,asset,401,{headers:tag});
    await hit(site,'/edit/anim/flare-arm8legs-v3r3.json',404,{headers});
  }
  assert.ok(!(await hit(global,'/api/me',200,{headers:sessions.cn})).json().user);
  console.log('HTTPS, regional origins, protected cookies, Brotli, private 304 and guest rejection passed');
  await browserCheck();
  console.log('Chrome loaded packaged 3D editor and switched languages over local TLS');

  const ctl=controllers.cn,headers=sessions.cn;
  await stop('cn');
  await neighbor();
  await assert.rejects(ctl.serve(),/基线/);
  ctl.select(id,other);
  await start('cn');
  assert.match((await hit(cn,'/',200)).body.toString(),/release-fixture/);
  const data={id:null,baseVersion:0,name:'静态作品',payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
    cover:null,preview:{fps:30,frames:[Array(63).fill(0)]}};
  const saved=(await hit(cn,'/api/projects',200,{headers,data})).json();
  await hit(global,'/api/projects/'+saved.id,404,{headers:sessions.global});
  await stop('cn');
  assert.equal(ctl.select(other).current,id);
  await start('cn');
  assert.doesNotMatch((await hit(cn,'/',200)).body.toString(),/release-fixture/);
  assert.deepEqual((await hit(cn,'/api/projects/'+saved.id,200,{headers})).json().payload,data.payload);
  const loggedOut=await hit(cn,'/api/logout',204,{headers,data:{}});
  assert.ok(loggedOut.headers['set-cookie'][0].includes('Max-Age=0'));
  await hit(cn,'/api/projects/'+saved.id,401,{headers});
  await stop('cn');
  appendFileSync(join(root,'studio-releases',other,'online/server.mjs'),'// unexpected');
  assert.throws(()=>ctl.select(id),/mismatch/);
  assert.equal(ctl.show().current,id);
  await neighbor();
  assert.equal((await hit(global,'/api/me',200,{headers:sessions.global})).json().region,'global');
  console.log('Missing baseline, same-schema rollback with retained project, damaged candidate and neighbor isolation passed');
} finally {
  await browser?.close();
  try {
    if (proxy?.pid && proxy.exitCode===null) {
      const exit=once(proxy,'exit',{signal:AbortSignal.timeout(10000)});
      execFileSync(nginx,[...args,'-s','quit'],opts);
      await exit;
    }
  } finally {
    for (const region of apps.keys()) await stop(region);
    rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}

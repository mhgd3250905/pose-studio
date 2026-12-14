import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkCnLimits, requireCnIsolation } from '../online/isolation.mjs';
import { studioServer } from '../online/server.mjs';
import { regions } from '../online/regions.mjs';
import { downloadQueue, hostGuard } from '../online/traffic.mjs';

test('CN service refuses missing, unlimited or excessive kernel settings',()=>{
  const service=readFileSync(new URL('../deploy/studio/pose-studio-cn.service',import.meta.url),'utf8');
  for (const line of ['User=pose-studio-cn','CPUQuota=50%','MemoryHigh=384M','MemoryMax=512M',
    'MemorySwapMax=0','TasksMax=48','ProtectSystem=strict','NoNewPrivileges=yes','Restart=no',
    'ReadWritePaths=/opt/pose-studio/out/studio-data/cn','SocketBindAllow=ipv4:tcp:8971'])
    assert.ok(service.split(/\r?\n/).includes(line),line);
  const files={status:'Uid: 201 201 201 201\nCapEff: 0000000000000000\nNoNewPrivs: 1\n',
    cgroup:'0::/system.slice/pose-studio-cn.service\n','cpu.max':'50000 100000','memory.high':'402653184',
    'memory.max':'536870912','memory.swap.max':'0','pids.max':'48'};
  const check=extra=>checkCnLimits(path=>({...files,...extra})[path.split('/').at(-1)]);
  check({});
  for (const key of Object.keys(files)) assert.throws(()=>check({[key]:'max'}));
  for (const [key,value] of Object.entries({'cpu.max':'50001 100000','memory.high':'402653185',
    'memory.max':'536870913','memory.swap.max':'1','pids.max':'49',cgroup:'0::/system.slice/other.service',
    status:files.status.replaceAll('201','0')})) assert.throws(()=>check({[key]:value}));
  if (process.platform!=='linux') assert.throws(requireCnIsolation,/拒绝启动/);
});

test('a running queue stops mid-download and releases the entire buffer',async()=>{
  let cutoff=false;
  const queue=downloadQueue('cn',()=>{if (cutoff) throw Error('limit');});
  const res=new EventEmitter();
  let bytes=0;
  res.write=b=>{bytes+=b.length;cutoff=true;};
  res.end=()=>assert.fail('download continued after cutoff');
  res.destroy=()=>res.emit('close');
  queue.send(res,Buffer.alloc(1024**2));
  await once(res,'close',{signal:AbortSignal.timeout(4000)});
  assert.ok(bytes>0 && bytes<1024**2);
  queue.check(16*1024**2);
});

test('CN pilot blocks guests and old creator sessions and preserves writes and usage across restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'pose-owner-'));
  const filename=join(dir,'cn.sqlite');
  const sample={boot:'mock',index:1,tx:0};
  const region='cn',host=regions.cn.host;
  const guard=hostGuard({region,baseline:{region,...sample,device:'eth0',usedBytes:0,
    measuredAt:Date.now(),resetAt:Date.now()+3600000},read:()=>sample});
  let app,origin;
  async function close() {
    if (app?.server.listening) await new Promise(resolve=>app.server.close(resolve));
  }
  t.after(async()=>{await close();rmSync(dir,{recursive:true,force:true});});
  async function start(totalBytes) {
    await close();
    app=studioServer({region,filename,guard,httpsProxy:true,totalBytes});
    origin=await app.listen();
    assert.equal(app.server.maxConnections,24);
  }
  function hit(path,expected,session,data) {
    return new Promise((resolve,reject)=>{
      const headers={host,'x-forwarded-proto':'https','x-studio-language':'en'};
      if (session) Object.assign(headers,{cookie:'__Host-studio_cn='+session.token,'x-studio-user':session.user.id});
      if (data) Object.assign(headers,{origin:'https://'+host,'content-type':'application/json'});
      const req=request(origin+path,{agent:false,headers,method:data?'POST':'GET'},res=>{
        const parts=[];
        res.on('data',b=>parts.push(b)).on('error',reject).on('end',()=>{
          try {
            assert.equal(res.statusCode,expected,path);
            if (expected>=400) assert.ok(!res.headers['set-cookie']);
            const bytes=Buffer.concat(parts);
            resolve(bytes.length ? JSON.parse(bytes) : null);
          } catch(e){reject(e);}
        });
      });
      req.on('error',reject);
      req.end(data?JSON.stringify(data):undefined);
    });
  }
  await start();
  const owner={email:'owner@example.test',password:randomUUID()};
  const person={email:'creator@example.test',password:randomUUID()};
  await app.auth.seedAdmin(owner.email,owner.password);
  const admin=await app.auth.login(owner);
  const oldSession=await app.auth.register({...person,code:app.auth.invite(admin.user,1).code});
  const unused=app.auth.invite(admin.user,1);
  await start();
  assert.ok(app.auth.session(oldSession.token),'old credential must still be valid for this test');
  assert.deepEqual(await hit('/api/me',200,oldSession),{region,user:null,ownerOnly:true});
  await hit('/api/login',401,null,person);
  const rejected=await hit('/api/register',403,null,{...person,code:unused.code});
  assert.match(rejected.error,/site owner/);
  for (const route of ['invites','invites/revoke','recover','access']) await hit('/api/'+route,403,admin,{});
  const {usage}=await hit('/api/admin',200,admin);
  assert.deepEqual([usage.totalBytes,usage.publicBytes,usage.entryBytes],[128,16,2].map(n=>n*1024**2));
  const draft={id:null,name:'CN',baseVersion:0,payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
    cover:'data:image/jpeg;base64,/9j/AA==',preview:{fps:30,frames:[Array(63).fill(0)]}};
  const saved=await hit('/api/projects',200,admin,draft);
  const project='/api/projects/'+saved.id;
  const work=await hit(project+'/publish',200,admin,{version:1});
  const path='/api/works/'+work.id;
  await hit(path,200,admin);
  for (const session of [null,oldSession]) {
    for (const route of ['/api/gallery?ownerOnly=false',path,'/watch/'+work.id,'/edit/','/edit/app.js','/api/projects',project])
      await hit(route,401,session);
    await hit('/api/projects',401,session,draft);
  }
  const before=(await hit('/api/admin',200,admin)).usage;
  await start(before.public+before.private);
  await hit('/api/projects',503,admin,{...draft,id:saved.id,baseVersion:1,name:'over budget'});
  await hit('/api/logout',204,admin,{});
  await start();
  await hit(project,401,admin);
  const fresh=await app.auth.login(owner);
  const kept=await hit(project,200,fresh);
  assert.equal(kept.version,1);
  assert.deepEqual(kept.payload,draft.payload);
  assert.ok((await hit('/api/admin',200,fresh)).usage.private>before.private);
});

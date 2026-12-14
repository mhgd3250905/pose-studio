import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { studioServer } from '../online/server.mjs';
import { hostGuard, capture, downloadQueue } from '../online/traffic.mjs';
import { EventEmitter } from 'node:events';

const start=Date.parse('2026-12-31T23:59:00Z'), day=86400000;
const blocked={status:503};

for (const [region,rate] of [['cn',125000],['global',500000]]) {
  test(region+' concurrent downloads share one rate, release aborted buffers and respect backpressure',async()=>{
    const q=downloadQueue(region);
    const full=new EventEmitter();
    full.writableNeedDrain=true;
    q.send(full,Buffer.alloc(16*1024**2));
    assert.throws(()=>q.check(1),{status:429});
    full.emit('close');
    const size=rate/5;
    const startTime=performance.now();
    function download(marker) {
      const done=Promise.withResolvers(),out=[],res=new EventEmitter();
      const data=Buffer.alloc(size,marker);
      q.check(size);
      res.write=chunk=>out.push(chunk);
      res.end=chunk=>done.resolve(Buffer.concat([...out,chunk]));
      q.send(res,data);
      return done.promise.then(received=>assert.deepEqual(received,data));
    }
    const slow=new EventEmitter();
    slow.writableNeedDrain=true;
    q.send(slow,Buffer.alloc(100));
    try {
      await Promise.all([download(1),download(2)]);
      assert.ok(performance.now()-startTime>=370,'aggregate download exceeded shared cap');
    } finally { slow.emit('close'); }
    q.check(16*1024**2);
  });
}
function meter(region='cn',usedBytes=0) {
  const stats={boot:'mock',index:2,tx:1234};
  const baseline={region,device:'eth0',...stats,usedBytes,measuredAt:start,resetAt:start+3*day};
  const machine={time:start,stats,baseline};
  machine.open=(options={})=>hostGuard({region,baseline,now:()=>machine.time,
    read:device=>device==='eth0'?stats:null,...options});
  return machine;
}

for (const [region,cutoff] of [['cn',160e9],['global',409.6e9]]) {
  test(region+' stops at 80% including the prospective response and other services',()=>{
    const m=meter(region,cutoff-100);
    const guard=m.open();
    m.time+=120000; // The UTC month boundary does not renew the provider allowance.
    guard.check(99);
    guard.check(99);
    assert.throws(()=>guard.check(100),blocked);
    guard.spend(25);
    assert.throws(()=>guard.check(75),blocked);
    m.stats.tx+=100;
    assert.throws(()=>guard.check(0),blocked);
    assert.throws(()=>m.open().check(0),blocked); // Studio process restarted.
  });
}

test('capture validates device, explicit reset timezone and upward rounded GB',()=>{
  const m=meter();
  const reset=new Date(m.baseline.resetAt).toISOString();
  const sample=(device='eth0',gb='12',at=reset)=>capture('cn',device,gb,at,()=>m.stats,()=>m.time);
  assert.deepEqual(sample(),{...m.baseline,usedBytes:12e9});
  for (const device of ['lo','../eth0','']) assert.throws(()=>sample(device));
  for (const gb of ['12.2','-1','160','']) assert.throws(()=>sample('eth0',gb));
  assert.throws(()=>sample('eth0','12',reset.slice(0,-1)));
  assert.throws(()=>studioServer({region:'global',filename:':memory:',guard:m.open()}));
});

test('invalid or missing provider baseline cannot enable traffic',()=>{
  const m=meter();
  for (const patch of [{region:'global'},{usedBytes:-1},{tx:NaN},{measuredAt:start+1},{resetAt:null}]) {
    assert.throws(()=>m.open({baseline:{...m.baseline,...patch}}).check(1));
  }
  assert.throws(()=>m.open({baseline:null}).check(1));
});

test('reject stale data, provider reset, reboot, device replacement and counter rollback',()=>{
  for (const patch of [{boot:'new'},{index:3},{tx:1233},{tx:NaN}]) {
    const m=meter(), guard=m.open();
    guard.check(1);
    Object.assign(m.stats,patch);
    assert.throws(()=>guard.check(1),blocked);
  }
  const m=meter();
  for (const read of [()=>null,()=>{throw Error('offline');}]) {
    assert.throws(()=>m.open({read}).check(1),blocked);
  }
  for (const resetAt of [start+600000,start+3*day]) {
    const clock=meter();
    clock.baseline.resetAt=resetAt;
    const guard=clock.open();
    guard.check(1);
    clock.time=Math.min(resetAt,start+day+1);
    assert.throws(()=>guard.check(1),blocked);
  }
});

test('host cutoff protects pending login, prevents writes and permits logout',async t=>{
  const m=meter();
  let active=m.open(),spent=0;
  const guard={check:n=>active.check(n),spend:n=>{active.spend(n); spent+=n;}};
  const {auth,server,listen}=studioServer({region:'cn',filename:':memory:',guard});
  const origin=await listen();
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const owner={email:'owner@example.test',password:randomUUID()};
  await auth.seedAdmin(owner.email,owner.password);
  const headers={origin,'content-type':'application/json'};
  async function request(path,status,data) {
    const before=spent;
    const res=await fetch(origin+path,{method:data?'POST':'GET',headers,body:JSON.stringify(data)});
    assert.equal(res.status,status,path);
    if (status===204) return;
    const body=await res.json();
    if (status===200) assert.equal(spent-before,Number(res.headers.get('content-length')));
    if (path==='/api/login' && status===200) {
      headers.cookie=res.headers.get('set-cookie').split(';')[0];
      headers['x-studio-user']=body.user.id;
    }
    return body;
  }
  const login=auth.login;
  const entered=Promise.withResolvers(),resume=Promise.withResolvers();
  auth.login=async data=>{
    entered.resolve();
    await resume.promise;
    const session=await login(data);
    m.stats.tx+=160e9; // Another service exhausts the allowance after admission.
    return session;
  };
  const admitted=request('/api/login',200,owner);
  await entered.promise;
  try { await request('/api/login',429,owner); }
  finally { resume.resolve(); }
  await admitted;
  auth.login=login;
  await request('/api/me',503);
  const english=await fetch(origin+'/api/me',{headers:{'x-studio-language':'en'}});
  assert.equal(english.status,503);
  assert.match((await english.json()).error,/limit server traffic/);
  function renew(remaining) {
    m.time=m.baseline.resetAt;
    Object.assign(m.baseline,{tx:m.stats.tx,measuredAt:m.time,resetAt:m.time+30*day,usedBytes:160e9-remaining});
    active=m.open();
  }
  renew(900);
  await request('/portal.js',503);
  const draft={id:null,baseVersion:0,name:'起势',payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
    cover:null,preview:{fps:30,frames:[Array(63).fill(0)]}};
  await request('/api/projects',503,draft);
  assert.deepEqual((await request('/api/projects',200)).projects,[]);
  m.stats.tx+=900;
  await request('/api/gallery',503);
  await request('/api/logout',204,{});
  renew(160e9);
  await request('/api/projects',401);
  delete headers.cookie;
  delete headers['x-studio-user'];
  await request('/api/login',200,owner);
  assert.equal((await request('/api/projects',200,draft)).version,1);
});

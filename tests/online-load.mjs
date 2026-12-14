import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';
import { hostGuard } from '../online/traffic.mjs';

const region=process.argv[2] || 'cn';
const measuredAt=Date.now(),stats={boot:'mock',index:2,tx:0};
const guard=process.argv[2] ? hostGuard({region,read:()=>stats,
  baseline:{region,...stats,device:'eth0',usedBytes:0,measuredAt,resetAt:measuredAt+3600000}}) : undefined;
const studio=studioServer({region,filename:':memory:',guard});
const base=await studio.listen();
const requests=[],writes=[],errors=[];
let b,p,bytes=0,programBytes=0,clothingBytes=0;
// Count compressed response bodies at the server. Chrome also reports the
// original encoded size for revalidated assets, which overstates repeat loads.
studio.server.on('request',(req,res)=>res.once('finish',()=>{
  if (res.statusCode!==200) return;
  const length=Number(res.getHeader('content-length'));
  bytes+=length;
  const path=req.url.split('?')[0];
  if (/\.(js|css)$/.test(path)) programBytes+=length;
  if (/\/wardrobe\/next3\/.*\.bin$/.test(path)) clothingBytes+=length;
}));
const model=id=>'/edit/hair/'+id+'.glb';
const pick=id=>p.click('[data-kind=hair][data-id='+id+']');
const hair=()=>p.evaluate(()=>window.__poseStudio.agent.inspect().look.hair);
async function visible(style) {
  const styles=await p.evaluate(()=>{
    const seen=new Set();
    window.__poseStudio.bones.head.traverseVisible(o=>{
      if (o.isMesh && o.userData.hairStyle) seen.add(o.userData.hairStyle);
    });
    return [...seen];
  });
  assert.deepEqual(styles,[style]);
}
async function settled(style) {
  await p.evaluate(()=>window.__poseStudio.PS.whenLookReady());
  assert.equal((await hair()).style,style);
  await visible(style);
}
async function load(url,style) {
  const start=bytes,mark=requests.length;
  await p.goto(url,{timeout:90000});
  await p.locator('#cloudSave:enabled').waitFor({timeout:90000});
  await p.waitForLoadState('networkidle');
  await settled(style);
  assert.deepEqual(requests.slice(mark),[model(style)]);
  return bytes-start;
}
try {
  const email='load@example.test',password=randomUUID();
  await studio.auth.seedAdmin(email,password);
  b=await browser();
  p=await b.newPage({viewport:{width:1366,height:830},locale:'zh-CN'});
  p.setDefaultTimeout(20000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
    const {pathname,origin,protocol}=new URL(r.url());
    if (/^https?:$/.test(protocol) && origin!==base) errors.push('Unexpected origin '+origin);
    if (/hair.*\.glb$/.test(pathname)) requests.push(pathname);
    if (pathname==='/api/projects' && r.method()==='POST') writes.push(r.postDataJSON().payload.look.hair);
  });
  const login=await p.request.post(base+'/api/login',{headers:{Origin:base},data:{email,password}});
  assert.equal(login.status(),200);
  if (guard) await p.addInitScript(()=>{
    const readings=window.meterReadings=[];
    const observer=new MutationObserver(()=>{
      const boot=document.getElementById('studioBoot');
      if (!boot) return;
      const text=boot.querySelector('#bootPercent')?.textContent;
      const n=Number.parseInt(text,10);
      if (Number.isFinite(n) && readings.at(-1)!==n) readings.push(n);
    });
    observer.observe(document,{subtree:true,childList:true});
  });
  const startTime=performance.now();
  const cold=await load(base+'/edit/','spiky');
  const coldSeconds=(performance.now()-startTime)/1000;
  if (guard) {
    const readings=await p.evaluate(()=>window.meterReadings);
    assert.ok(readings.length>5 && readings[0]<50 && readings.at(-1)>85);
    assert.ok(readings.every((n,i)=>n<100 && (!i || n>readings[i-1])));
    console.log('Live model progress',readings.length,'updates',readings[0],readings.at(-1));
  }
  const revisit=await load(base+'/edit/','spiky');
  console.log('Editor response body bytes',{baseline:4_377_772,cold,revisit,programBytes,clothingBytes,region,guarded:!!guard,coldSeconds});
  assert.ok(cold>0 && cold<4_150_000);
  assert.ok(clothingBytes>0 && clothingBytes<560_000);
  assert.ok(programBytes>0 && programBytes<730_000);
  assert.ok(revisit>0 && revisit<50_000);
  assert.deepEqual(writes,[]);
  if (guard) {
    assert.ok(coldSeconds>=cold/(region==='cn'?125000:500000));
    assert.deepEqual(errors,[]);
    console.log('Guarded shared download cap passed');
  } else await verifyHairChanges();
} finally {
  await b?.close();
  studio.server.close();
}

async function verifyHairChanges() {
  await p.click('[data-part=hair]');
  await pick('buzz');
  await settled('buzz');
  await p.click('[data-kind=color][data-id=brown]');
  await settled('buzz');
  assert.equal((await hair()).color,'brown');
  assert.deepEqual(requests,[model('spiky'),model('spiky'),model('buzz')]);

  // Routing disables Chromium's HTTP cache, so only introduce it after measuring.
  const slow=base+model('mid');
  const gate=Promise.withResolvers();
  await p.route(slow,async route=>{await gate.promise; await route.continue();},{times:1});
  await p.click('[data-shelf=hair] summary');
  const pending=p.waitForRequest(slow);
  await pick('mid');
  const old=await pending;
  try {
    await pick('afro');
    await settled('afro');
  } finally {
    gate.resolve();
  }
  const response=await old.response();
  assert.equal(response?.status(),200);
  // Wait for the late model to be parsed, not just transferred.
  const deadline=Date.now()+15000;
  while (!await p.evaluate(()=>window.__poseStudio.bones.head.getObjectByProperty('name','hair-afro')
    ?.children.some(mesh=>mesh.userData.hairStyle==='mid'))) {
    assert.ok(Date.now()<deadline,'Late mid hair was never parsed');
    await p.waitForTimeout(80);
  }
  await visible('afro');
  await p.fill('#cloudName','发型重开');
  await p.click('#cloudSave');
  await p.locator('#cloudStatus').filter({hasText:'已云保存 v'}).waitFor();
  await settled('afro');
  const saved=await hair();
  assert.equal(saved.color,'brown');
  assert.deepEqual(writes.at(-1),saved);
  assert.ok(new URL(p.url()).searchParams.has('project'));
  await load(p.url(),'afro');
  assert.deepEqual(await hair(),saved);

  const count=writes.length;
  await p.click('[data-part=hair]');
  await p.click('[data-shelf=hair] summary');
  const failed=base+model('wolf');
  await p.route(failed,route=>route.abort(),{times:1});
  await pick('wolf');
  await p.click('#cloudSave');
  await p.locator('#cloudStatus').filter({hasText:'发型资源未完整载入'}).waitFor();
  assert.equal(writes.length,count);
  await visible('afro');
  await pick('wolf');
  await settled('wolf');
  assert.deepEqual(requests.slice(-2),[model('wolf'),model('wolf')]);
  assert.ok(!requests.some(path=>path.endsWith('/hair-v5.glb')));
  assert.deepEqual(errors,[]);
  console.log('Online editor hair load, recolor, race, reopen and recovery passed');
}

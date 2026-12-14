import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { browser } from './harness.mjs';
import { studioServer } from '../online/server.mjs';
import { decodeFrame } from '../site/view-codec.js';

const dir='tests/out/online';
mkdirSync(dir,{recursive:true});
const studio=studioServer({region:'cn',filename:':memory:'});
const base=await studio.listen();
const email='owner@example.test',password=randomUUID();
await studio.auth.seedAdmin(email,password);
const b=await browser(), errors=[];
async function enter(path) {
  const p=await b.newPage({viewport:{width:1140,height:740}});
  p.on('pageerror',e=>errors.push(e.message.slice(0,180)));
  p.on('console',m=>{if(m.text().startsWith('Solved ')) console.log(m.text().slice(0,90));});
  const login=await p.request.post(base+'/api/login',{headers:{Origin:base},data:{email,password}});
  const {user}=await login.json();
  const start=Date.now();
  await p.goto(base+path);
  await p.locator('#cloudSave:enabled').or(p.locator('#cloudStatus').filter({hasText:'未能打开'})).waitFor({timeout:180000});
  const status=await p.locator('#cloudStatus').textContent();
  if (status.includes('未能打开')) throw Error(status);
  console.log('Editor ready ms',Date.now()-start,status);
  return {p,user};
}
function compare(a,b) {
  assert.equal(b.fps,a.fps);
  assert.equal(b.frames.length,a.frames.length);
  let positionMm=0, angleDeg=0, fingerDeg=0, camera=0, changed=0;
  a.frames.forEach((row,i)=>{
    const other=b.frames[i], x=decodeFrame(row),y=decodeFrame(other);
    if (row.some((n,j)=>n!==other[j])) changed++;
    positionMm=Math.max(positionMm,Math.hypot(...x.p.map((v,j)=>v-y.p[j]))*1000);
    for(const id in x.q) {
      const u=x.q[id],v=y.q[id];
      const dot=u.reduce((s,n,j)=>s+n*v[j],0)/Math.hypot(...u)/Math.hypot(...v);
      angleDeg=Math.max(angleDeg,Math.acos(Math.min(1,Math.abs(dot)))*360/Math.PI);
    }
    assert.deepEqual(y.face,x.face);
    assert.deepEqual(y.hands,x.hands);
    assert.equal(y.scapula03,x.scapula03);
    for(let j=92;j<136;j++) fingerDeg=Math.max(fingerDeg,Math.abs(row[j]-other[j])/1000);
    for(let j=139;j<147;j++) camera=Math.max(camera,Math.abs(row[j]-other[j]));
  });
  console.log('Restored playback errors',{positionMm,angleDeg,fingerDeg,camera,changed});
  assert.ok(positionMm<=1 && angleDeg<=.1 && fingerDeg<=.01 && camera<=1);
}
async function check(name,seq) {
  const dynamic=!seq;
  const {p,user}=await enter(dynamic?'/edit/?anim=flare-arm8legs':'/edit/');
  const start=Date.now();
  const meta=await p.evaluate(async seq=>{
    const s=window.__poseStudio;
    if (seq) {
      let next=100;
      s.PS.on('sequenceProgress',(i,n)=>{if(i>=next){ console.log('Solved '+i+' / '+n);next+=100; }});
      const {totalFrames,fps}=await s.agent.loadSequence(seq);
      return {totalFrames,fps};
    }
    const pos=s.anim.frames[72].p.slice();
    pos[1]+=.04;
    s.setKeys({72:{p:pos,q:{},scapula03:.3}});
    s.goFrame(72,{silent:true});
    return {totalFrames:s.anim.frames.length,fps:s.anim.fps};
  },seq);
  console.log(name,meta,'load ms',Date.now()-start);
  const saving=Date.now();
  await p.locator('#cloudName').fill(name);
  const saved=p.waitForResponse(r=>r.url()===base+'/api/projects' && r.request().method()==='POST',{timeout:90000});
  await p.locator('#cloudSave').click();
  const res=await saved;
  const receipt=await res.json();
  if (!res.ok()) throw Error(receipt.error);
  const {id,version}=receipt;
  const headers={Origin:base,'X-Studio-User':user.id};
  const path='/api/projects/'+id;
  const publish=await p.request.post(base+path+'/publish',{headers,data:{version}});
  assert.ok(publish.ok());
  const work=(await publish.json()).id;
  const result=await p.request.get(base+'/api/works/'+work);
  const {preview}=await result.json();
  const list=await (await p.request.get(base+'/api/projects')).json();
  console.log('Save & publish ms',Date.now()-saving,'request',res.request().postDataBuffer().length,
    'account bytes',list.bytes,'watch data bytes',result.headers()['content-length']);
  assert.equal(preview.frames.length,meta.totalFrames);
  assert.equal(preview.fps,meta.fps);
  if (seq?.cameras) {
    assert.equal(preview.frames.length,seq.cameras.length);
    let max=0;
    for (const [i,c] of seq.cameras.entries()) {
      const actual=preview.frames[i].slice(-8,-1);
      const expected=[...c.p,...c.t,c.f];
      max=Math.max(max,...expected.map((x,j)=>Math.abs(x-actual[j]/10000)));
    }
    console.log('Source camera max error',max);
    assert.ok(max<=.00011);
  }
  assert.equal((await fetch(base+'/watch/'+work)).status,404);
  await p.close();
  const {p:other}=await enter('/edit/?project='+id);
  const reopened=await other.evaluate(async()=>{
    const {playbackSnapshot}=await import('/edit/online-preview.js');
    return playbackSnapshot();
  });
  compare(preview,reopened);
  if(dynamic) {
    assert.equal(await other.evaluate(()=>window.__poseStudio.PS.base),'flare-arm8legs');
    assert.deepEqual(await other.evaluate(()=>Object.keys(window.__poseStudio.keys)),['72']);
    assert.equal(await other.evaluate(()=>window.__poseStudio.frame),72);
  }
  const watchStart=Date.now();
  await other.goto(base+'/watch/'+work);
  await other.locator('#play').waitFor({timeout:90000});
  const seek=other.locator('#seek');
  assert.equal(Number(await seek.getAttribute('max')),meta.totalFrames-1);
  console.log(name,'watch ready ms',Date.now()-watchStart);
  for(const j of [0,Math.floor(meta.totalFrames/2),meta.totalFrames-1]) {
    await seek.evaluate((e,j)=>{ e.value=j; e.dispatchEvent(new Event('input')); },j);
    assert.equal(await other.locator('#counter').textContent(),(j+1)+' / '+meta.totalFrames);
    if(j===Math.floor(meta.totalFrames/2)) await other.screenshot({path:dir+'/'+name+'.png'});
  }
  await other.close();
}
try {
  const path='out/cypher/Breaking-BC-One.json';
  if (!process.argv.includes('--native-only')) {
    if (existsSync(path)) {
      const seq=JSON.parse(readFileSync(path));
      if (process.argv.includes('--smoke')) {
        seq.keyframes=seq.keyframes.slice(0,18);
        seq.cameras=seq.cameras.slice(0,18);
      }
      await check('breaking',seq);
    }
    else console.log('Skipped optional local Breaking sequence (file absent)');
  }
  if (!process.argv.includes('--breaking-only')) await check('flare',null);
  assert.deepEqual(errors,[]);
} finally {
  await b.close();
  studio.server.close();
}

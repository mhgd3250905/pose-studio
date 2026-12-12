// node tests/next03-neck.mjs [report.json]
// Compare the same Next 03 mesh with only the posterior neck solver switched.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';

async function scan({corrected,clips}) {
  const s=window.__poseStudio,T=s.mob.THREE,{read,measure,pts,faces}=window.hipScan;
  if(!!s.tissue.report.nape!==corrected)throw Error('Unexpected neck solver');
  const rad=Math.PI/180;
  function set(head=[0],neck=[0]) {
    const rot=([x,y=0,z=0])=>new T.Quaternion().setFromEuler(new T.Euler(x*rad,y*rad,z*rad));
    const q={head:rot(head).toArray(),neck:rot(neck).toArray()};
    s.PS.importObj({v:1,q,p:[0,0,0]},false);
    read();
    for(const id of ['head','neck'])if(s.bones[id].quaternion.angleTo(new T.Quaternion().fromArray(q[id]))>1e-6)
      throw Error('Changed joint '+id);
  }
  set();
  const snapshot=()=>pts.map(p=>p.clone());
  const drift=ref=>pts.reduce((d,p,i)=>Math.max(d,p.distanceTo(ref[i])),0);
  const neutral=snapshot(),head=new Set(),body=new Map(),cuts=[];
  const key=p=>p.toArray().map(x=>Math.round(x*1000)).join(',');
  // Track the same material points through each pose. Cutting at world X=0
  // after turning the head would measure an unrelated part of the neck.
  for(const {part,a,b,c} of faces) {
    if(part===1)for(const p of [a,b,c])if(p.y>1464&&p.y<1473)body.set(key(p),p);
    if(part!==0)continue;
    head.add(a).add(b).add(c);
    for(const [u,v] of [[a,b],[b,c],[c,a]]) {
      if(u.x>=0||v.x<0)continue;
      const t=-u.x/(v.x-u.x),p=u.clone().lerp(v,t);
      if(p.z<0&&p.y>1468&&p.y<1565)cuts.push({u,v,t,p});
    }
  }
  const seam=[...head].filter(p=>body.has(key(p))).map(p=>[p,body.get(key(p))]);
  const face=[...head].filter(p=>p.y>1495&&p.z>55);
  const line=cuts.sort((a,b)=>a.p.y-b.p.y).filter((c,i,a)=>!i||c.p.distanceTo(a[i-1].p)>.12);
  if(seam.length!==108||face.length<4000||line.length<10)throw Error('Unexpected Next 03 neck topology');
  function corner() {
    const p=line.map(({u,v,t})=>u.clone().lerp(v,t));
    let turnDeg=0,bindYmm=0;
    for(let i=1;i<p.length-1;i++){
      const a=p[i].clone().sub(p[i-1]),b=p[i+1].clone().sub(p[i]);
      const angle=a.angleTo(b)/rad;
      if(angle>turnDeg){turnDeg=angle;bindYmm=line[i].p.y;}
    }
    return {turnDeg,bindYmm};
  }
  // Exact fingerprints avoid transferring the full mesh across Playwright.
  async function digest(points) {
    const data=new Float64Array(3*points.length);
    points.forEach((p,i)=>p.toArray(data,i*3));
    const hash=await crypto.subtle.digest('SHA-256',data);
    return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  }
  const rows={};
  for(const [name,h,n,unchanged] of [
    ['neutral',[0],[0],true],['down',[35],[0],true],['yaw',[0,45],[0],true],
    ['up31',[-31]],['up39',[-39]],['up60',[-60]],
    ['neck40',[0],[-40]],['neck65',[0],[-65]],['yawUp',[-60,65]],
    ['turn',[-38,34]],['tilt',[-39,0,20]],['both',[-35],[-25]],['extreme',[-60],[-35]]
  ]) {
    set(h,n);
    const {pairs,groups}=measure();
    const seamMm=Math.max(...seam.map(([a,b])=>a.distanceTo(b)));
    rows[name]={...corner(),pairs,groups,seamMm,face:await digest(face)};
    if(unchanged)rows[name].skin=await digest(pts);
  }
  const breaking={};
  for(const [id,clip] of Object.entries(clips)) {
    const {full,angleErrorDeg}=window.scanFrame(clip);
    breaking[id]={pairs:full.pairs,angleErrorDeg};
  }
  set([-39,12],[-15]);
  const active=snapshot();
  set([0,30]);
  set([-39,12],[-15]);
  const replayMm=drift(active);
  s.tissue.setEnabled(false);read();
  s.tissue.setEnabled(true);read();
  const toggleMm=drift(active);
  set();
  return {rows,breaking,seamVertices:seam.length,faceVertices:face.length,replayMm,toggleMm,resetMm:drift(neutral)};
}

const clips={};
for(const id of ['handstand','onehand','sanjiaocheng','airchair-a','airchair-b','stand']) {
  clips[id]=JSON.parse(readFileSync('site/anim/bboy-'+id+'-v3r3.json','utf8')).frames[0];
}
const server=await serve('site',0),errors=[],result={};
let b;
try{
  b=await browser();
  for(const mode of ['before','after']){
    const page=await b.newPage({viewport:{width:700,height:600}});
    page.on('pageerror',e=>errors.push(e.message));
    const query='?body=next3&clean=1&inspect=1&anim=base-tpose&ssol=0'+(mode==='before'?'&neckSolver=original':'');
    await page.goto('http://127.0.0.1:'+server.address().port+'/'+query);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(install,{...skinTarget('next3'),probe:true});
    result[mode]=await page.evaluate(scan,{corrected:mode==='after',clips});
    await page.close();
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
  assert.deepEqual(errors,[]);
  const {before,after}=result;
  for(const [name,row] of Object.entries(after.rows)){
    const old=before.rows[name];
    assert.equal(row.face,old.face,name+' moved facial vertices');
    assert.ok(row.seamMm<.001,name+' collar gap '+row.seamMm+' mm');
    if(old.skin)assert.equal(row.skin,old.skin,name+' changed the skin');
    // The legacy chin can touch the chest in flexion. Check against the
    // same posture, and require zero crossings on all extension samples.
    assert.ok(row.pairs<=(old.skin?old.pairs:0),name+' intersections '+JSON.stringify(row.groups));
    if(name.startsWith('up')){
      console.log(name,'maximum midline turn (degrees)',old.turnDeg.toFixed(2),'->',row.turnDeg.toFixed(2));
      assert.ok(row.turnDeg<old.turnDeg*.75,name+' insufficient reduction of the neck crease');
    }
  }
  for(const [id,row] of Object.entries(after.breaking)) {
    assert.ok(row.pairs<=before.breaking[id].pairs,id+' added crossings');
    assert.ok(row.angleErrorDeg<.0001,id+' changed skeleton');
  }
  for(const k of ['resetMm','replayMm','toggleMm'])assert.ok(after[k]<.001,k+' '+after[k]);
  console.log(Object.keys(after.rows).length,'poses,',Object.keys(clips).length,'B-boy clips,',after.seamVertices,'collar vertices, replay and reset OK');
}finally{
  await b?.close();
  server.close();
}

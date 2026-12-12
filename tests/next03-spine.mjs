// node tests/next03-spine.mjs [report.json]
// Exercise actual Studio skin in millimetres. Compare the very same GLB,
// joints and earlier hip solver with only the spinal correction switched.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';
import {makeTable} from '../site/rom.js';

function scan({guard,corrected}){
  const s=window.__poseStudio,T=s.mob.THREE,{read,measure,pts,faces}=window.hipScan;
  if(!!s.tissue.report.pelvicBend!==corrected)throw Error('Unexpected spine solver');
  const rad=Math.PI/180,identity=pts.map(p=>p.clone());
  const rot=(x,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x*rad,y*rad,z*rad,'XYZ'));
  const edges=faces.filter(f=>f.part===1 && f.center.y>780 && f.center.y<1430 && Math.abs(f.center.x)<145)
    .flatMap(({a,b,c})=>[[a,b],[b,c],[c,a]]).map(([a,b])=>[a,b,a.distanceTo(b)]);
  const rows={};
  function set(q,p=[0,0,0]){
    s.PS.importObj({v:1,q:Object.fromEntries(Object.entries(q).map(([k,r])=>[k,r.toArray()])),p},false);
    read();
    for(const [k,r] of Object.entries(q))if(s.bones[k].quaternion.angleTo(r)>1e-6)throw Error('Moved '+k);
  }
  function sample(name,q,p){
    set(q,p);
    const {pairs,groups}=measure();
    const stretch=edges.map(([a,b,d])=>a.distanceTo(b)/d).sort((a,b)=>a-b);
    const at=t=>stretch[Math.floor(t*stretch.length)];
    rows[name]={pairs,groups,p01:at(.01),p99:at(.99),maxMm:s.tissue.report.pelvicBend?.maxMm||0};
  }
  const pivot=s.bones.spineLower.position.clone(),pelvis=rot(-46.5);
  sample('pelvis',{pelvis,spineLower:rot(46.5)},pivot.clone().sub(pivot.applyQuaternion(pelvis)).toArray());
  for(const id of ['spineLower','spineUpper','torso']){
    const {flex,ext,lat,rot:turn}=guard[id];
    for(const [key,r] of Object.entries({flex:rot(flex),back:rot(-ext),left:rot(0,0,-lat),
      right:rot(0,0,lat),turn:rot(0,turn),reverse:rot(0,-turn)})) sample(id+'-'+key,{[id]:r});
  }
  sample('side',{spineLower:rot(0,0,19),spineUpper:rot(0,0,14),torso:rot(0,0,9)});
  sample('leg',{rightThigh:rot(-90)});
  for(const angle of [10,20,25,30,35,40,45,50]){
    sample('seated'+angle,{leftThigh:rot(-90),rightThigh:rot(-90),spineLower:rot(angle)});
  }
  for(const lift of [91,92,93,94,95,98,100,105,110,120]){
    sample('fold'+lift,{leftThigh:rot(-lift),rightThigh:rot(-lift),spineLower:rot(45)});
  }
  sample('threeLimits',{spineLower:rot(50),spineUpper:rot(35),torso:rot(32)});
  sample('combined',{spineLower:rot(24,8,-7),spineUpper:rot(17,10,-6),torso:rot(15,6,-4)});
  const torso=rot(32),neck=rot(40),head=rot(-10);
  set({torso});
  set({torso,neck,head});
  const snapshot=pts.map(p=>p.clone());
  const drift=ref=>pts.reduce((m,p,i)=>Math.max(m,p.distanceTo(ref[i])),0);
  set({torso,neck,head,leftHand:rot(6)});
  set({torso,neck,head});
  const replayMm=drift(snapshot);
  s.tissue.setEnabled(false);
  s.tissue.setEnabled(true);
  read();
  const toggleMm=drift(snapshot);
  set({});
  return {rows,replayMm,toggleMm,resetMm:drift(identity)};
}

const server=await serve('site',0),errors=[],result={};
let b;
try{
  b=await browser();
  for(const key of ['before','after']){
    const page=await b.newPage({viewport:{width:700,height:600}});
    page.on('pageerror',e=>errors.push(e.message));
    const corrected=key==='after';
    const query='?body=next3&inspect=1&clean=1&anim=base-tpose&ssol=0'+(corrected?'':'&pelvisSolver=original');
    await page.goto('http://127.0.0.1:'+server.address().port+'/'+query);
    await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
    await page.evaluate(install,{...skinTarget('next3'),probe:true});
    result[key]=await page.evaluate(scan,{guard:makeTable({prof:'guard',nextBody:'next3'}),corrected});
    await page.close();
  }
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n');
  const {before,after}=result;
  assert.deepEqual(errors,[]);
  assert.deepEqual(after.rows.leg,before.rows.leg);
  for(const [name,row] of Object.entries(after.rows)){
    assert.equal(row.pairs,0,name+' '+Object.keys(row.groups));
    if(name==='pelvis'||name.endsWith('-flex')){
      console.log(name,'p99 edge stretch',before.rows[name].p99.toFixed(3),'->',row.p99.toFixed(3));
      assert.ok(row.p99<before.rows[name].p99,name+' high stretch');
    }
  }
  for(const key of ['resetMm','toggleMm','replayMm'])assert.ok(after[key]<.001,key+' '+after[key]);
  console.log(Object.keys(after.rows).length,'poses, reset and replay OK');
}finally{
  await b?.close();
  server.close();
}

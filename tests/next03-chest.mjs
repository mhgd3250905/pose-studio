// node tests/next03-chest.mjs
// Exercise the chest gesture, including the IK arrow, on the rendered Next 03 skin.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';
import {pushUp} from './support-fixture.mjs';

function scan({poses,pushUp}) {
  const s=window.__poseStudio,m=s.mob,{pts,read,measure}=window.hipScan;
  const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const set=(q,p=[0,0,0])=>{s.PS.importObj({v:1,q,p},false);read();};
  const snapshot=()=>Object.fromEntries(m.JOINTS.map(({id})=>[id,m.wq(id)]));
  const error=(ref,ids=Object.keys(ref))=>Math.max(...ids.map(k=>m.wq(k).angleTo(ref[k])));
  const drag=(u,arrow=false)=>{
    m.chestBegin();
    if(arrow){
      const back=new m.THREE.Vector3(0,0,-1).applyQuaternion(m.wq('torso'));
      m.solveIK('torso',m.wp('torso').addScaledVector(back,.16*u));
    }else m.applyChestDelta(u);
    m.chestEnd();
    read();
  };
  const ring=sign=>pts.filter(p=>Math.abs(p.x)<14&&Math.abs(p.y-1210)<5&&p.z*sign>0);
  const ribs=[ring(-1),ring(1)];
  const sample=()=>ribs.map(row=>row.reduce((z,p)=>z+p.z,0)/row.length);
  const rest=sample(),sweep=[],free=[],support=[];
  // Sample the same vertices in mm, including short partial drags on
  // both sides of neutral. Surface motion must not reverse or jump.
  m.chestBegin();
  for(let i=-10;i<=10;i++){
    m.applyChestDelta(i/10);
    read();
    sweep.push(sample().map((v,k)=>v-rest[k]));
  }
  m.applyChestDelta(0);
  m.chestEnd();
  read();
  const zero=dist(sample(),rest);
  for(const prof of ['guard','normal']){
    s.rom.setTable({prof});
    for(const [id,q] of Object.entries(poses))for(const sign of [-1,1]){
      set(q);
      s.rom.set(true);
      const start=snapshot(),wrist=s.wp('leftHand'),foot=s.wp('leftFoot');
      const legs=Object.keys(start).filter(k=>/pelvis|Thigh|Shin|Foot|Toe/.test(k));
      drag(sign,true);
      const {pairs}=measure(),end=snapshot(),row={id,prof,sign,pairs,
        wrist:dist(wrist,s.wp('leftHand')),legs:error(start,legs),
        foot:dist(foot,s.wp('leftFoot')),arms:error(start,['leftUpperArm','rightUpperArm'])};
      drag(sign);
      row.repeat=error(end);
      drag(-sign);
      row.reverse=error(start);
      if(id==='T'){
        for(let i=0;i<4;i++)drag(sign*.25);
        row.steps=error(end);
        const pose=s.PS.parseCode(s.exportCode()).pose;
        set(pose.q,pose.p);
        drag(sign);
        row.reload=error(end);
      }
      free.push(row);
    }
  }
  s.rom.setTable({prof:'guard'});
  const pitch=deg=>new m.THREE.Quaternion().setFromAxisAngle(new m.THREE.Vector3(1,0,0),deg*Math.PI/180).toArray();
  set({spineUpper:pitch(-20),torso:pitch(30)});
  s.rom.set(true);
  drag(1);
  const limited=snapshot();
  drag(1);
  const creep=error(limited);
  // An explicit single pin overrides the automatic low-point guess.
  set(poses.A);
  s.pinSet('leftHand');
  s.beginEdit();
  const hand=s.pinPoint(),shin=s.bones.leftShin.quaternion.clone();
  drag(1);
  s.endEdit();
  const single={hand:dist(hand,s.pinPoint()),knee:shin.angleTo(s.bones.leftShin.quaternion)};
  s.pinSet('');
  for(const anchored of [false,true])for(const sign of [-1,1]){
    set(pushUp.q,pushUp.p);
    const ids=['leftHand','rightHand','leftToe','rightToe'];
    if(anchored){s.support.setEnabled(true);s.support.setSelected(ids);}
    const start=ids.map(id=>s.wp(id));
    s.beginEdit();
    drag(sign);
    s.endEdit();
    const drift=anchored?s.support.residuals().map(r=>r.metres):ids.map((id,i)=>dist(s.wp(id),start[i]));
    support.push({anchored,sign,drift,pairs:measure().pairs,angle:s.jointEuler('torso')[0]});
    s.support.setEnabled(false);
  }
  return {zero,sweep,free,support,creep,single};
}

const server=await serve('site',0),errors=[];
let b;
try{
  b=await browser();
  const page=await b.newPage({viewport:{width:800,height:700}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/?body=next3&inspect=1&clean=1&anim=base-tpose&ssol=0');
  await page.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:120000});
  await page.evaluate(install,{...skinTarget('next3'),probe:true});
  const pose=name=>JSON.parse(readFileSync('site/anim/'+name+'-v3r3.json','utf8')).frames[0].q;
  const poses={T:{},A:pose('base-apose'),stand:pose('bboy-stand')};
  const {zero,sweep,free,support,creep,single}=await page.evaluate(scan,{poses,pushUp});
  assert.deepEqual(errors,[]);
  assert.ok(creep<1e-5,'joint limit creep '+creep);
  assert.ok(single.hand<.002&&single.knee<1e-5,JSON.stringify(single));
  assert.ok(zero<.001,'zero drag should restore the original surface');
  for(const [i,[rear,front]] of sweep.entries()){
    assert.ok(Math.abs(rear-front)<2,'lost rib depth at '+i);
    if(i)for(const k of [0,1]){
      const step=sweep[i-1][k]-sweep[i][k];
      assert.ok(step>.3&&step<3,'rib motion at '+i+' step '+step);
    }
  }
  for(const row of free){
    const label=JSON.stringify(row);
    assert.equal(row.pairs,0,label);
    assert.ok(row.legs<1e-5&&row.foot<1e-6&&row.wrist<.06,label);
    assert.ok(row.repeat<1e-5&&row.reverse<1e-5,label);
    if(row.prof==='guard')assert.ok(row.arms<1e-5,label);
    if(row.id==='T')assert.ok(row.steps<1e-5&&row.reload<.001,label);
  }
  for(const row of support){
    assert.ok(row.drift.length===4&&Math.max(...row.drift)<.002,JSON.stringify(row));
    assert.ok(row.pairs===0&&row.angle*row.sign>3,JSON.stringify(row));
  }
  console.log('Chest sweep (mm)',sweep[0],sweep.at(-1),'free',free.length,
    'peak support error (mm)',1000*Math.max(...support.flatMap(row=>row.drift)));
}finally{await b?.close();server.close();}

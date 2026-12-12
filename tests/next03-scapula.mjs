// node tests/next03-scapula.mjs [steps per direction]
// Compare the skinned push-up, including implicit contacts and explicit pins.
import {browser,serve} from './harness.mjs';
import {install,skinTarget} from './next02-library.mjs';
import {pushUp} from './support-fixture.mjs';
import assert from 'node:assert/strict';
const server=await serve('site',0), errors=[];
const b=await browser();
try {
  const p=await b.newPage({viewport:{width:1366,height:768}});
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1:'+server.address().port+'/?body=next3&inspect=1&clean=1&anim=base-tpose&joint=leftScapula');
  await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:90000});
  await p.evaluate(install,{...skinTarget('next3'),probe:true});
  const result=await p.evaluate(scan,{pushUp,n:Number(process.argv[2])||4});
  for(const r of result){
    const label=r.explicit?'four pins':'automatic';
    assert.ok(r.sweep[0].dy < -30 && r.sweep.at(-1).dy > 40,label);
    for(const [i,v] of r.sweep.entries()){
      if(i) assert.ok(v.dy>r.sweep[i-1].dy,'Chest must rise continuously');
      if(r.explicit) assert.equal(v.contact.length,4);
      assert.ok(Math.max(v.drift,...v.contact)<.01,'Hand/toe drift in mm');
      assert.ok(v.elbow<.01,'Elbow rotation in degrees');
      assert.equal(v.pairs,0);
      assert.deepEqual(v.over,[]);
    }
    for(const key of ['back','repeat','restore']) assert.ok(r[key]<.03,label+' '+key);
    for(const key of ['replay','reset']) assert.ok(r[key]<.3,label+' '+key);
    assert.equal(r.scalar,1);
    for(const {combo,neutral} of r.mix){
      assert.ok(Math.max(combo.drift,neutral.drift,...combo.contact)<2);
      assert.deepEqual(combo.over,[]);
      assert.equal(combo.pairs,0);
    }
    console.log(label,r.sweep.length,'chest height change (mm)',r.sweep[0].dy,r.sweep.at(-1).dy,
      'peak drift (mm)',Math.max(...r.sweep.map(v=>v.drift)),'mixed',Math.max(...r.mix.map(row=>row.combo.drift)),
      'repeat',r.repeat,'PS1',r.replay);
  }
  // Verify the real editor events, undo and redo on a legacy pose.
  await p.evaluate(o=>{const s=window.__poseStudio;s.PS.importObj(o,false);s.select('leftScapula')},pushUp);
  const value=()=>p.evaluate(()=>window.__poseStudio.mob.scapulaValue());
  assert.equal(await value(),0);
  await p.locator('#scapulaUp').click();
  assert.equal(await value(),.15);
  await p.locator('#scapulaRange').press('Home');
  assert.equal(await value(),-1);
  await p.locator('#undo').click();
  assert.equal(await value(),.15);
  await p.locator('#redo').click();
  assert.equal(await value(),-1);
  await p.locator('#scapulaReset').click();
  assert.equal(await value(),0);
  // A zero key must also reset the baked joint transforms between two pushes.
  await p.goto('http://127.0.0.1:'+server.address().port+'/?body=next3&inspect=1&clean=1&anim=flare&joint=torso');
  await p.waitForFunction(()=>window.__poseStudio?.ready,null,{timeout:90000});
  const frames=await p.evaluate(()=>{
    const s=window.__poseStudio;
    document.querySelector('#kfAuto').checked=false;
    for(const i of [0,4,2]){
      s.useEdited(false);
      s.goFrame(i);
      if(i!==2) document.querySelector('#scapulaUp').click();
      document.querySelector('#kfSave').click();
    }
    s.useEdited(true);
    const values=[0,1,2,3,4].map(i=>{s.goFrame(i);return s.mob.scapulaValue()});
    const original=s.anim.frames[2].q.leftScapula || [0,0,0,1];
    const restored=s.edFrames[2].q.leftScapula;
    return {values,delta:Math.max(...original.map((v,i)=>Math.abs(v-restored[i])))};
  });
  assert.deepEqual(frames.values,[.15,.075,0,.075,.15]);
  assert.ok(frames.delta<.0002);
  assert.deepEqual(errors,[]);
} finally {
  await b.close();
  server.close();
}

function scan({pushUp,n}){
 const s=window.__poseStudio,m=s.mob,{read,measure}=window.hipScan;
 const pose=(o=pushUp)=>{s.PS.importObj(o,false);read()};
 const supports=()=>['leftHand','rightHand','leftToe','rightToe'].map(id=>m.wp(id));
 const snap=()=>Object.fromEntries(m.JOINTS.map(({id})=>[id,{q:s.bones[id].quaternion.clone(),p:m.wp(id)}]));
 const error=ref=>Math.max(...Object.entries(ref).map(([id,o])=>m.wp(id).distanceTo(o.p)*1000));
 const glide=x=>{m.beginEdit();m.scapulaBegin();m.applyScapula(x);m.scapulaEnd();m.endEdit();read()};
 const bend=x=>{m.beginEdit();m.chestBegin();m.applyChestDelta(x);m.chestEnd();m.endEdit();read()};
 const out=[];
 for(const explicit of [false,true]){
  pose();
  if(explicit)s.support.setEnabled(true);
  const ref=snap(),start=supports();
  const row=(value,collide=true)=>{
    const drift=Math.max(...supports().map((a,i)=>a.distanceTo(start[i])))*1000;
    const contact=s.support.residuals().map(v=>v.metres*1000);
    const elbow=Math.max(...['leftForearm','rightForearm'].map(id=>s.bones[id].quaternion.angleTo(ref[id].q)))*180/Math.PI;
    const {pairs}=collide?measure():{};
    return {value,dy:(m.wp('torso').y-ref.torso.p.y)*1000,drift,elbow,contact,pairs,over:s.rom.over().map(r=>r.id)};
  };
  const sweep=[];
  m.beginEdit();m.scapulaBegin();
  const N=explicit?n:2;
  for(let i=-N;i<=N;i++){m.applyScapula(i/N);read();sweep.push(row(i/N));}
  m.scapulaEnd();m.endEdit();
  const before=snap(),code=s.exportCode(),saved=s.getState();
  glide(0);
  const back=error(ref);
  for(const i of [-1,1,-.3,.4,-1,1,0])glide(i);
  const repeat=error(ref);
  s.setState(saved);read();
  const restore=error(before);
  s.importCode(code,false);read();
  const replay=error(before),scalar=m.scapulaValue();
  glide(0);
  const reset=error(ref);
  const mix=[];
  for(const u of [-1,1])for(const x of [-1,1])for(const order of [0,1]){
    pose();
    if(order){bend(x);glide(u)}else{glide(u);bend(x)}
    const combo=row([u,x,order]);glide(0);const neutral=row(0,false);
    mix.push({combo,neutral});
  }
  out.push({explicit,sweep,back,repeat,restore,replay,scalar,reset,mix});
  s.support.setEnabled(false);
 }
 return out;
}

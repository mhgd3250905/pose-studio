// node tests/hub-static-contact.mjs out/hub-cloud/full
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {browser,open,serve} from './harness.mjs';
import {verifyFile} from '../tools/hub-pilot/catalog.mjs';

const root=process.argv[2];
const {entries}=JSON.parse(fs.readFileSync(path.join(root,'catalog.json')));
const get=(id,fmt)=>JSON.parse(verifyFile(root,entries.find(a=>a.id===id).files[fmt]).bytes);
const {steps}=get('flare','reference');
assert.deepEqual(steps[0].pose,steps.at(-1).pose);
for(const side of ['left','right']) {
  const pts=steps.map(s=>s.pose.limbs[side]).filter(l=>l.handLocked).map(l=>l.wrist);
  assert.equal(pts.length,6);
  assert(pts.every(p=>Math.hypot(p[0]-pts[0][0],p[2]-pts[0][2])<1e-6));
}
const air=get('breaking-airflare','reference');
for(const first of [224,348,472]) {
  const lock=i=>air.frames[i].lock;
  assert.deepEqual(lock(first-1),[true,false]);
  for(let i=0;i<38;i++) assert.deepEqual(lock(first+i),[false,false]);
  assert.deepEqual(lock(first+38),[false,true]);
}
if(process.argv[3]) {
  for(const name of ['flare-front-r2','airflare-review-r3','2000s-review-r1']) {
    const dir=path.join(process.argv[3],'tools',name);
    const {motion}=JSON.parse(fs.readFileSync(path.join(dir,'saved-version.json')));
    for(const [file,digest] of Object.entries(motion)) {
      assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir,file))).digest('hex'),digest);
    }
  }
}
const push=get('h-kneeling-pushup','reference');
const src=push.sources.find(s=>s.path===push.roots[0]);
assert.equal(createHash('sha256').update(src.text).digest('hex'),src.sha256);
// Read just the JSON literal, never evaluate a fetched script.
const spec=JSON.parse(src.text.slice(src.text.indexOf('{'),src.text.lastIndexOf('}')+1));
assert.deepEqual(spec.qa.pins.map(p=>[p.c,p.when]),['handL','handR','footL','footR'].map(k=>[k,'always']));
assert.deepEqual(spec.qa.jointPins.map(p=>p.j),['leftKnee','rightKnee']);
const ids=['h-squat','h-db-hammer-curl'];
const seqs=ids.map(id=>get(id,'animate'));
for(const side of ['left','right']) {
  const handle=seqs[1].world.objects.find(o=>o.id===side+'-handle');
  assert.deepEqual(handle.size,[.032,.165,.032]);
  assert.equal(seqs[1].world.objects.find(o=>o.id===handle.parent).grip,side);
}
const chrome=path.join(process.env.ProgramFiles||'C:/Program Files','Google/Chrome/Application/chrome.exe');
if(!process.env.CHROMIUM_PATH&&fs.existsSync(chrome)) process.env.CHROMIUM_PATH=chrome;
const server=await serve('site',0);
let b;
try {
  b=await browser();
  const {p,errs}=await open(b,'http://127.0.0.1:'+server.address().port+'/?studio=next&body=next3&inspect=0&anim=bboy-stand&clean=1&mobile=0');
  const hair=await p.evaluate(async()=>{
    const result={};
    for(const style of ['spiky','buzz','none']) {
      const {analysis}=await window.__poseStudio.agent.applySpec({base:'bboy-sanjiaocheng',rom:{on:false},look:{hair:{style}}});
      result[style]={minYcm:analysis.minY_cm,contacts:analysis.contacts};
    }
    return result;
  });
  console.log(JSON.stringify({hair,source:src.path,pins:spec.qa.pins,jointPins:spec.qa.jointPins}));
  for(const [i,seq] of seqs.entries()) {
    const metrics=await p.evaluate(async seq=>{
      const s=window.__poseStudio;
      const {Vector3}=await import('/vendor/three.module.min.js');
      await s.agent.loadSequence(seq);
      const frames=Math.round(seq.duration*seq.fps),feet={},wrists={};
      let missingFoot=0,outside=0,romOver=0,gripMM=0,wrongHand=0,maxAbsGroundMM=0;
      for(let j=0;j<frames;j++) {
        s.agent.sampleTime(j/seq.fps);
        const d=s.agent.inspect();
        if(!['左脚','右脚'].every(x=>d.analysis.contacts.includes(x))) missingFoot++;
        if(!d.analysis.insideSupport) outside++;
        if(d.rom.overCount) romOver++;
        maxAbsGroundMM=Math.max(maxAbsGroundMM,Math.abs(d.analysis.minY_cm)*10);
        for(const side of ['left','right']) {
          for(const part of ['Foot','Toe']) {
            const id=side+part;
            const xyz=s.wp(id);
            const f=feet[id]??={start:xyz,maxMM:0,frame:0};
            const mm=1000*Math.hypot(xyz[0]-f.start[0],xyz[2]-f.start[2]);
            if(mm>f.maxMM) { f.maxMM=mm; f.frame=j; }
          }
          if(seq.world) {
            if(d.hands[side]!=='grip') wrongHand++;
            const handle=d.world.objects.find(o=>o.id===side+'-handle');
            const local=s.bones[side+'Hand'].worldToLocal(new Vector3(...handle.position));
            wrists[side]??=local.clone();
            gripMM=Math.max(gripMM,local.distanceTo(wrists[side])*1000);
          }
        }
      }
      return {frames,missingFoot,outside,romOver,maxAbsGroundMM,feet,...(seq.world?{wrists,gripMM,wrongHand}:{})};
    },seq);
    console.log(JSON.stringify({id:ids[i],...metrics}));
    assert.equal(metrics.frames,240);
    assert.equal(metrics.missingFoot,0);
    assert.equal(metrics.romOver,0);
    if(i===1) assert(metrics.gripMM<.001&&metrics.wrongHand===0);
  }
  assert.deepEqual(errs,[]);
} finally {
  await b?.close();
  server.close();
}

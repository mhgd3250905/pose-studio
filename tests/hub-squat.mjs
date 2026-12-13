// node tests/hub-squat.mjs [catalog directory] [corrected animate JSON]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {browser,open,serve} from './harness.mjs';
import {sourceSquat,correctSquat} from '../tools/hub-pilot/squat-correction.mjs';
const original=sourceSquat(process.argv[2]);
const file=process.argv[3]||'out/hub-cloud/corrected/h-squat.json';
const corrected=JSON.parse(fs.readFileSync(file));
assert.deepEqual(corrected,correctSquat(original));
assert.deepEqual(corrected.keyframes[0].pose,corrected.keyframes.at(-1).pose);
for (const key of original.keyframes) assert.ok(corrected.keyframes.some(k=>k.t===key.t&&k.label===key.label));
const chrome=path.join(process.env.ProgramFiles||'C:/Program Files','Google/Chrome/Application/chrome.exe');
if (!process.env.CHROMIUM_PATH&&fs.existsSync(chrome)) process.env.CHROMIUM_PATH=chrome;
const server=await serve('site',0);
let b;
try {
  b=await browser();
  const {p,errs}=await open(b,'http://127.0.0.1:'+server.address().port+'/?studio=next&body=next3&inspect=0&anim=bboy-stand&clean=1&mobile=0');
  const result=await p.evaluate(async ([original,corrected])=>{
    const s=window.__poseStudio;
    const previous=[];
    async function measure(seq,baseline) {
      await s.agent.loadSequence(seq);
      const frames=Math.round(seq.duration*seq.fps),feet={};
      let missingFoot=0,outside=0,romOver=0,maxAbsGroundMM=0,upperDeg=0,pelvisMM=0;
      for(let i=0;i<frames;i++){
        s.agent.sampleTime(i/seq.fps);
        const d=s.agent.inspect();
        if (!['左脚','右脚'].every(x=>d.analysis.contacts.includes(x))) missingFoot++;
        if (!d.analysis.insideSupport) outside++;
        if (d.rom.overCount) romOver++;
        maxAbsGroundMM=Math.max(maxAbsGroundMM,Math.abs(d.analysis.minY_cm)*10);
        for (const id of ['leftFoot','leftToe','rightFoot','rightToe']) {
          const xyz=s.wp(id);
          const f=feet[id]??={start:xyz,maxMM:0,frame:0};
          const mm=1000*Math.hypot(xyz[0]-f.start[0],xyz[2]-f.start[2]);
          if(mm>f.maxMM) { f.maxMM=mm; f.frame=i; }
        }
        const joints=['pelvis','neck','head','leftUpperArm','rightUpperArm','leftForearm','rightForearm'];
        const pose=joints.map(id=>s.bones[id].quaternion.clone()), center=s.bones.pelvis.position.clone();
        if (baseline) previous.push({pose,center});
        else {
          pelvisMM=Math.max(pelvisMM,previous[i].center.distanceTo(center)*1000);
          upperDeg=Math.max(upperDeg,...pose.map((q,j)=>q.angleTo(previous[i].pose[j])*180/Math.PI));
        }
      }
      return {frames,keys:seq.keyframes.length,feet,missingFoot,outside,romOver,maxAbsGroundMM,upperDeg,pelvisMM};
    }
    return {before:await measure(original,true),after:await measure(corrected,false)};
  },[original,corrected]);
  console.log(JSON.stringify(result));
  const {after}=result;
  assert.equal(after.frames,240);
  assert.equal(after.missingFoot,0);
  assert.equal(after.outside,0);
  assert.equal(after.romOver,0);
  assert.ok(after.maxAbsGroundMM<1);
  for (const f of Object.values(after.feet)) assert.ok(f.maxMM<3);
  assert.ok(after.upperDeg<.5);
  assert.ok(after.pelvisMM<5);
  assert.deepEqual(errs,[]);
} finally {
  await b?.close();
  server.close();
}

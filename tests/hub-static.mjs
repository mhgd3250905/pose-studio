// node tests/hub-static.mjs out/hub-cloud/full out/hub-cloud/static
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {studioSession} from '../tools/hub-pilot/static.mjs';
import {runHub} from '../tools/pose-hub.mjs';
import {verifyFile} from '../tools/hub-pilot/catalog.mjs';

const [full,extra]=process.argv.slice(2);
assert(full&&extra,'需要 full 和 static 两个目录');
const read=p=>JSON.parse(fs.readFileSync(p));
const catalog=read(path.join(full,'catalog.json'));
const entries=read(path.join(extra,'entries.json'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'static-pose-'));
const cli=studioSession();
const sha=b=>createHash('sha256').update(b).digest('hex');
const metrics=[];
const maxMM=(a,b)=>Math.max(...Object.entries(a.jointPositions).map(([id,p])=>
  Math.hypot(...p.map((v,i)=>v-b.jointPositions[id][i]))*1000));

try {
  process.env.POSE_HUB=tmp;
  fs.mkdirSync(path.join(tmp,'files'));
  assert.equal(entries.length,12);
  assert.equal(new Set([...catalog.entries,...entries].map(e=>e.id)).size,catalog.entries.length+12);
  for(const {version,...entry} of entries) {
    assert.equal(version,'v'+sha(JSON.stringify(entry)+'\n').slice(0,16));
    for(const f of Object.values(entry.files)) {
      const {bytes,name}=verifyFile(extra,f);
      fs.writeFileSync(path.join(tmp,'files',name),bytes);
    }
  }
  fs.writeFileSync(path.join(tmp,'catalog.json'),JSON.stringify({...catalog,entries:[...catalog.entries,...entries]}));
  assert.equal((await runHub(['search','Baby Freeze v7'])).items[0].id,'sanjiaocheng');
  assert.equal((await runHub(['search','Tripod'])).total,0);
  const parent=catalog.entries.find(e=>e.id==='flare');
  const {steps}=JSON.parse(verifyFile(full,parent.files.reference).bytes);
  const parts=entries.filter(a=>!a.files.apply);
  assert.equal(parts.length,8);
  assert.deepEqual(steps[0].pose,steps[8].pose);
  assert.equal(new Set(steps.map(s=>JSON.stringify(s.pose))).size,8);
  assert.equal((await runHub(['search','托马斯','--type','pose'])).total,8);
  for(const [i,a] of parts.entries()) {
    const {output}=await runHub(['pull',a.id+'@'+a.version,'--offline','--out',path.join(tmp,a.id+'.json')]);
    const ref=read(output);
    assert.deepEqual(ref.step,steps[i]);
    assert.equal(ref.source.parentVersion,parent.version);
    assert.equal(ref.source.parentSha256,parent.files.reference.sha256);
    assert.deepEqual(ref.step.supportHands,['left','right'].filter(k=>ref.step.pose.limbs[k].handLocked));
  }
  for(const a of entries.filter(e=>e.files.apply)) {
    const found=await runHub(['search',a.name,'--type','pose']);
    assert.equal(found.items[0].id,a.id);
    const {output}=await runHub(['pull',a.id+'@'+a.version,'--format','apply','--out',path.join(tmp,a.id+'.json')]);
    const spec=read(output),ref=JSON.parse(verifyFile(extra,a.files.reference).bytes);
    assert(!spec.look&&!spec.camera&&!spec.code);
    assert.equal(sha(fs.readFileSync(ref.source.studioPath)),ref.source.studioSha256);
    const original=cli('apply',{base:spec.base,rom:{on:false}});
    const loaded=cli('apply',spec);
    assert.equal(loaded.body,'next3');
    assert(!loaded.warnings,JSON.stringify(loaded.warnings));
    assert.deepEqual(loaded.fingers,ref.fingers);
    assert.deepEqual(loaded.analysis.contacts,ref.contacts);
    const before=cli('apply',{base:'bboy-stand',camera:{position:[3,2,4],target:[0,1,0],fov:42},look:{scene:'rooftop'}});
    const patched=cli('patch',spec);
    assert.deepEqual(patched.look,before.look);
    assert.deepEqual(patched.camera,before.camera);
    const filename=path.join(tmp,a.id+'-edited.json');
    const edited=cli('patch',{poseDelta:{neck:[0,3,0]}},'--spec-out',filename);
    assert(edited.moved.includes('neck'));
    const reopened=cli('apply',read(filename));
    assert.deepEqual(reopened.camera,edited.camera);
    assert.deepEqual(reopened.look,edited.look);
    assert.deepEqual(read(output),spec);
    const item={id:a.id,sourceMM:maxMM(original,loaded),patchMM:maxMM(original,patched),
      reopenMM:maxMM(edited,reopened),minYcm:loaded.analysis.minY_cm,inside:loaded.analysis.insideSupport,
      contacts:loaded.analysis.contacts,romOver:loaded.rom.overCount};
    assert(Math.max(item.sourceMM,item.patchMM,item.reopenMM)<3,JSON.stringify(item));
    metrics.push(item);
  }
  console.log(JSON.stringify({ok:true,metrics,uniqueSteps:parts.length}));
} finally {
  cli('stop');
  fs.rmSync(tmp,{recursive:true,force:true});
}

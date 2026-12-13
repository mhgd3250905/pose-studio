// node tests/hub-static-grounded.mjs out/hub-cloud/static out/hub-cloud/static-grounded
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {verifyFile} from '../tools/hub-pilot/catalog.mjs';
import {studioSession} from '../tools/hub-pilot/static.mjs';
import {runHub} from '../tools/pose-hub.mjs';
const [dir,out]=process.argv.slice(2);
const read=file=>JSON.parse(fs.readFileSync(file));
const [item]=read(path.join(out,'entries.json'));
const parent=read(path.join(dir,'entries.json')).find(e=>e.id===item.id);
assert.equal(item.source.parentVersion,parent.version);
assert.equal(item.source.parentSha256,parent.files.apply.sha256);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'static-grounded-'));
process.env.POSE_HUB=tmp;
const cli=studioSession();
try {
  fs.mkdirSync(path.join(tmp,'files'));
  for(const [folder,entry] of [[dir,parent],[out,item]]) {
    const {name,bytes}=verifyFile(folder,entry.files.apply);
    fs.writeFileSync(path.join(tmp,'files',name),bytes);
  }
  fs.writeFileSync(path.join(tmp,'catalog.json'),JSON.stringify({format:'pose-hub-studio@1',entries:[item,parent]}));
  const pull=async id=>read((await runHub(['pull',id,'--out',path.join(tmp,id+'.json')])).output);
  const old=await pull(item.id+'@'+parent.version);
  const spec=await pull(item.id);
  const before=cli('apply',old);
  const file=path.join(tmp,'reopened.json');
  const after=cli('apply',spec,'--spec-out',file);
  const reopened=cli('apply',read(file));
  const edited=cli('patch',{poseDelta:{leftFoot:[2,0,0]}},'--spec-out',file);
  const again=cli('apply',read(file));
  const maxMM=(a,b)=>Math.max(...Object.entries(a.jointPositions).map(([k,p])=>
    Math.hypot(...p.map((v,i)=>v-b.jointPositions[k][i]))*1000));
  const mm=Math.max(maxMM(after,reopened),maxMM(edited,again));
  assert(mm<3);
  assert(edited.moved.includes('leftFoot'));
  for(const d of [after,reopened,edited,again]) {
    assert(Math.abs(d.analysis.minY_cm)<.1&&d.analysis.insideSupport);
    for(const part of ['头','左手','右手']) assert(d.analysis.contacts.includes(part));
    for(const joint of ['leftHand','rightHand']) assert.deepEqual(d.jointPositions[joint],before.jointPositions[joint]);
  }
  console.log(JSON.stringify({before:before.analysis.minY_cm,after:after.analysis.minY_cm,contacts:after.analysis.contacts,
    reopenMM:mm,headShiftMM:maxMM(before,after),romOver:after.rom.overCount}));
} finally {
  cli('stop');
  fs.rmSync(tmp,{recursive:true,force:true});
}

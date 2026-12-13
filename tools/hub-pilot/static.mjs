// node tools/hub-pilot/static.mjs <full snapshot> <new output> <read-only Pose-Hub checkout>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Quaternion, Euler } from '../../site/vendor/three.module.min.js';

const root=fileURLToPath(new URL('../../',import.meta.url));
const revision='b4cfcef8f3a1e87ee46ba84567ae0810abb637a3';
const sha=b=>createHash('sha256').update(b).digest('hex');
const encode=obj=>JSON.stringify(obj)+'\n';
const read=file=>JSON.parse(fs.readFileSync(file));
const poses=[
  ['sanjiaocheng','sanjiaocheng','三角撑','Baby Freeze v7',['Baby Freeze','三角支撑','vid-d-baby-freeze-v7']],
  ['airchair-b','air-chair-b','Air Chair B 四字腿','Air Chair B',['四字腿','4 字腿']],
  ['handstand','handstand','双手倒立','Handstand',['双臂倒立']],
  ['onehand','one-handstand','单手倒立','One Arm Handstand',['单臂倒立','One Hand Handstand']]
];

export function studioSession() {
  const env={...process.env,POSE_CLI_SESSION:'hub-static-'+randomUUID()};
  const chrome=path.join(env.ProgramFiles||'C:/Program Files','Google/Chrome/Application/chrome.exe');
  if(!env.CHROMIUM_PATH&&fs.existsSync(chrome)) env.CHROMIUM_PATH=chrome;
  return (cmd,spec,...flags)=>JSON.parse(execFileSync(process.execPath,[
    path.join(root,'tools/pose-cli.mjs'),cmd,...(spec?['-']:[]),...flags
  ],{env,input:JSON.stringify(spec),encoding:'utf8',timeout:150000,windowsHide:true}));
}

export function buildStatic(full,out,hub) {
  const catalog=read(path.join(full,'catalog.json'));
  const parent=catalog.entries.find(a=>a.id==='flare');
  assert(parent?.version&&catalog.entries.some(a=>a.id==='air-chair-a'));
  const entries=[];
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-static-'));
  fs.mkdirSync(path.join(out,'files'),{recursive:true});
  function save(obj) {
    const bytes=Buffer.from(encode(obj)),sha256=sha(bytes);
    const name=path.join(out,'files',sha256+'.json');
    if(fs.existsSync(name)) assert.equal(sha(fs.readFileSync(name)),sha256);
    else fs.writeFileSync(name,bytes,{flag:'wx'});
    return {sha256,bytes:bytes.length,ext:'json'};
  }
  function register(item) {
    assert(![...catalog.entries,...entries].some(e=>e.id===item.id));
    const entry={aliases:[],collection:'poses',type:'pose',loop:false,...item,dependencies:[],
      visibility:'public',review:'checked',compatibility:item.files.apply?['studio-next03','reference-only@1']:['reference-only@1']};
    entry.version='v'+sha(encode(entry)).slice(0,16);
    entries.push(entry);
  }
  const cli=studioSession();
  try {
    for(const [key,id,name,en,aliases] of poses) {
      const base='bboy-'+key,src='site/anim/'+base+'-v3r3.json';
      const raw=fs.readFileSync(path.join(root,src)),a=JSON.parse(raw);
      assert(a.static&&a.frames.length===1&&a.id===base&&a.source.includes(revision.slice(0,8)));
      const original='drill-anim/specs/vid-d-'+base+'.js';
      const specBytes=execFileSync('git',['-C',hub,'show',revision+':'+original]);
      if(id==='sanjiaocheng') assert(specBytes.includes('vid-d-baby-freeze-v7.js'));
      const frame=a.frames[0],supportHands=['left','right'].filter((_,i)=>frame.lock[i]);
      const source={revision,path:original,sha256:sha(specBytes),studio:catalog.studio,studioPath:src,studioSha256:sha(raw),frame:0};
      const file=path.join(tmp,'spec.json');
      const before=cli('apply',{base,rom:{on:false}},'--spec-out',file);
      assert.equal(before.base,base);
      const {pelvisOffset,rom,scapula03}=read(file);
      const pose={};
      for(const [joint,q] of Object.entries(frame.q)) {
        const e=new Euler().setFromQuaternion(new Quaternion(...q).normalize(),'XYZ');
        pose[joint]=[e.x,e.y,e.z].map(v=>+(v*180/Math.PI).toFixed(6));
      }
      pose.leftToe=pose.rightToe=[0,0,0];
      const apply={base,pose,pelvisOffset,rom,scapula03,hands:before.hands};
      const ref={format:'pose-hub-static-reference@1',usage:'reference-only',id,source,conversion:a.source,
        frame,supportHands,contacts:before.analysis.contacts,fingers:before.fingers,rom};
      const support=[supportHands.length===2?'双手支撑':'单手支撑'];
      if(before.analysis.contacts.includes('头')) support.push('头部支撑');
      register({id,name,en,aliases,tags:['Breaking','定格',...support],support,source,
        ...(id==='air-chair-b'?{related:['air-chair-a']}:{}),files:{apply:save(apply),reference:save(ref)}});
    }
  } finally {
    cli('stop');
    fs.rmSync(tmp,{recursive:true,force:true});
  }
  const parentFile=parent.files.reference;
  const data=fs.readFileSync(path.join(full,'files',parentFile.sha256+'.json'));
  assert.equal(sha(data),parentFile.sha256);
  const {origin,steps,revision:label}=JSON.parse(data);
  assert.equal(steps.length,9);
  assert.deepEqual(steps[0].pose,steps[8].pose);
  assert.equal(new Set(steps.map(s=>JSON.stringify(s.pose))).size,8);
  for(const [index,step] of steps.slice(0,8).entries()) {
    const id=step.id;
    const support=[step.supportHands.length===2?'双手支撑':'单手支撑'];
    const source={...origin,revision:parent.source.revision,parentId:parent.id,parentVersion:parent.version,
      parentSha256:parentFile.sha256,step:index+1,sourceStepNumber:step.sourceStepNumber};
    const ref={format:'pose-hub-flare-step@1',usage:'reference-only',id,source,revision:label,step};
    register({id,name:'托马斯 '+(index+1)+' · '+step.name,en:'Flare step '+(index+1),
      aliases:['全旋第'+(index+1)+'步'],tags:['Breaking','托马斯',step.phase,...support],support,source,
      related:['flare',steps[(index+1)%8].id],files:{reference:save(ref)}});
  }
  const target=path.join(out,'entries.json');
  if(fs.existsSync(target)) assert.deepEqual(read(target),entries,'请使用新的输出目录');
  else fs.writeFileSync(target,encode(entries),{flag:'wx'});
  return entries;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const entries=buildStatic(...process.argv.slice(2));
  console.log(JSON.stringify({entries:entries.length,apply:entries.filter(e=>e.files.apply).length}));
}

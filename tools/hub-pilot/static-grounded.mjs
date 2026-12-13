// node tools/hub-pilot/static-grounded.mjs out/hub-cloud/static out/hub-cloud/static-grounded
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyFile} from './catalog.mjs';

const [dir,out]=process.argv.slice(2);
const parent=JSON.parse(fs.readFileSync(path.join(dir,'entries.json'))).find(e=>e.id==='sanjiaocheng');
assert.equal(parent.version,'v349e58b92c6ecf0a');
const delta=[-7,0,-12.25];
const spec=JSON.parse(verifyFile(dir,parent.files.apply).bytes);
spec.pose.neck=spec.pose.neck.map((v,i)=>+(v+delta[i]).toFixed(6));
const source={...parent.source,parentId:parent.id,parentVersion:parent.version,parentSha256:parent.files.apply.sha256,
  neckDeltaDeg:delta};
const sha=b=>createHash('sha256').update(b).digest('hex');
const encode=obj=>Buffer.from(JSON.stringify(obj)+'\n');
const data=encode(spec);
const apply={sha256:sha(data),bytes:data.length,ext:'json'};
const {version,...item}=parent;
item.source=source;
item.files={apply};
item.compatibility=['studio-next03'];
item.cue='Next 03 接地修正版。原始帧与指位见父版本 reference。';
item.version='v'+sha(encode(item)).slice(0,16);
fs.mkdirSync(path.join(out,'files'),{recursive:true});
fs.writeFileSync(path.join(out,'files',apply.sha256+'.json'),data,{flag:'wx'});
fs.writeFileSync(path.join(out,'entries.json'),encode([item]),{flag:'wx'});
console.log(JSON.stringify({version:item.version,parent:version,delta}));

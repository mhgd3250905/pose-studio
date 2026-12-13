// node tests/hub-catalog.mjs [V02 directory] [Hub checkout]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {register,scan} from '../tools/hub-pilot/catalog.mjs';
import {openCatalog} from '../tools/hub-catalog.mjs';

const [root='out/hub-pilot/r2',repo='../3D-Pose-Hub']=process.argv.slice(2);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-inventory-'));
const digest=data=>createHash('sha256').update(data).digest('hex');
const read=async dir=>{
  process.env.POSE_HUB=dir;
  return (await openCatalog('list',{},{})).catalog;
};
const write=data=>fs.writeFileSync(path.join(temp,'catalog.json'),JSON.stringify(data)+'\n');
try {
  const c=await read(root);
  assert.equal(c.entries.length,601);
  assert(!c.entries[0].version);
  const full=register(root,repo);
  assert.equal(full.files.size,603);
  assert.equal(full.excluded.length,56);
  assert.equal(full.entries.length,601);
  const doc=fs.readFileSync(new URL('../docs/HUB-INVENTORY.md',import.meta.url),'utf8');
  for(const row of full.excluded) assert(doc.includes('| '+row.id+' | '+row.name+' | '+row.status+' |'));
  assert(doc.includes(digest(full.data)));
  const ids=['h-squat','h-db-hammer-curl','wood-chair','air-chair-a'];
  const sample=register(root,repo,ids);
  assert(doc.includes(digest(sample.data)));
  assert.equal(sample.files.size,6);
  assert.deepEqual(sample.entries,full.entries.filter(e=>ids.includes(e.id)));
  write(JSON.parse(sample.data));
  assert.deepEqual((await read(temp)).entries,sample.entries);
  const a=full.entries.find(e=>e.id==='s-9090');
  assert.equal(a.name,'90/90 坐姿拉胯');
  assert(!a.aliases.join('').includes('换髋'));
  write({...c,entries:[...c.entries,a]});
  assert.throws(()=>register(temp,repo),/重复 ID/);
  const old=c.entries.find(e=>e.id===a.id);
  old.name='90/90 坐姿换髋';
  write(c);
  assert.throws(()=>register(temp,repo),/V02/);
  old.name=a.name;
  const extra={...sample.entries.find(e=>e.id==='wood-chair'),id:'extra-sample',dependencies:[sample.entries[0].files.reference]};
  c.entries.push(extra);
  write(c);
  fs.mkdirSync(path.join(temp,'files'));
  const install=f=>{
    const name=f.sha256+'.'+f.ext;
    fs.writeFileSync(path.join(temp,'files',name),full.files.get(name));
  };
  install(extra.files.glb);
  const build=()=>register(temp,repo,[extra.id]).entries[0];
  assert.throws(build,/缺失文件或依赖/);
  install(extra.dependencies[0]);
  const v1=build();
  extra.dependencies[0].bytes++;
  write(c);
  assert.throws(build,/指纹不符/);
  extra.dependencies=[];
  write(c);
  assert.notEqual(v1.version,build().version);
  extra.review='pending';
  write(c);
  assert.throws(build,/审核/);
  for(const value of ['C:\\Users\\example','/home/example','https://example.org',{token:'example'}])
    assert.throws(()=>scan(JSON.stringify(value)),/敏感/);
  console.log('V02 601/603, sample 4/6, 56 exclusions, identities, dependencies and privacy checks passed');
} finally {
  fs.rmSync(temp,{recursive:true,force:true});
}

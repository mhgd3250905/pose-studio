// Append checked collections without dropping works saved by Studio in the meantime.
import {publisher,encode,filePath} from './publish.mjs';
import {scan,verifyFile} from '../hub-pilot/catalog.mjs';
import {formats} from '../hub-catalog.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const [expected,...directories]=process.argv.slice(2);
assert(/^[a-f0-9]{64}$/.test(expected)&&directories.length,'expected prior SHA-256 and input folders');
const svc=publisher();
assert.equal(await svc.channel(),expected,'Preview advanced. Refresh before appending');
const catalog=await svc.catalog(expected);
const prior=new Map();
for(const a of catalog.entries) for(const f of [...Object.values(a.files),...a.dependencies]) prior.set(filePath(f),f.bytes);
const queue=new Map();
let added=0;
for(const folder of directories) {
  const meta=fs.readFileSync(path.join(folder,'entries.json'));
  scan(meta);
  for(const asset of JSON.parse(meta)) {
    const a=asset;
    assert(a.name&&a.en&&a.type&&a.collection&&a.source?.revision&&a.source?.sha256&&a.review==='checked'&&a.visibility==='public');
    assert(/^[\w-]+$/.test(a.id)&&/^v[a-f0-9]{16}$/.test(a.version)&&Array.isArray(a.tags));
    assert(Object.keys(a.files).length&&Object.keys(a.files).every(k=>formats.includes(k)));
    const same=catalog.entries.find(b=>b.id===a.id&&b.version===a.version);
    if(same){assert.deepEqual(same,a);continue;}
    const latest=catalog.entries.find(b=>b.id===a.id);
    const parent=a.baseVersion??(a.source.parentId===a.id?a.source.parentVersion:null);
    assert(!latest||parent===latest.version,'a revision must name its parent: '+a.id);
    for(const [k,f] of Object.entries(a.files)) {
      assert.equal(f.ext,k==='glb'?'glb':'json');
      const rel=filePath(f);
      if(prior.has(rel))assert.equal(prior.get(rel),f.bytes);
      else queue.set(rel,verifyFile(folder,f).bytes);
    }
    catalog.entries.unshift(a);
    added++;
  }
}
for(const a of catalog.entries) for (const f of a.dependencies){
  const rel=filePath(f);
  assert.equal(prior.get(rel)??queue.get(rel)?.length,f.bytes,'unresolved dependency '+rel);
}
assert(added,'No new versions');
const jobs=[...queue];
await Promise.all(Array.from({length:4},async()=>{
  while(jobs.length)await svc.store(...jobs.pop());
}));
const next=await svc.stage(encode(catalog));
await svc.activate(next,expected);
console.log(JSON.stringify({previous:expected,current:next,entries:catalog.entries.length,ids:new Set(catalog.entries.map(a=>a.id)).size,added,uploads:queue.size}));

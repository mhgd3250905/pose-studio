// Build a portable hub/ snapshot using a signed channel and optionally local, verified build files.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {openCatalog} from '../hub-catalog.mjs';
const [dest,expected,...roots]=process.argv.slice(2);
if(!dest||!(/^[a-f0-9]{64}$/.test(expected))||process.env.POSE_HUB) throw Error('backup.mjs <new folder> <signed SHA256> [local build folders…], unset POSE_HUB');
const {catalog,materialize,result}=await openCatalog('sync',{});
if(result.sourceMode!=='signed'||result.catalogSha256!==expected)throw Error('Channel changed or not signed');
const hash=b=>createHash('sha256').update(b).digest('hex');
const data=Buffer.from(JSON.stringify(catalog)+'\n');
if(hash(data)!==expected)throw Error('Unexpected serialization');
fs.mkdirSync(dest);
const files=path.join(dest,'hub','files');
fs.mkdirSync(files,{recursive:true});
const all=new Map();
for(const a of catalog.entries)for(const f of [...Object.values(a.files),...a.dependencies])all.set(f.sha256+'.'+f.ext,f);
let bytes=0;
for(const [name,f] of all){
  const local=roots.map(r=>path.join(r,'files',name)).find(p=>fs.existsSync(p));
  const raw=fs.readFileSync(local??(await materialize([f]))[0].file);
  if(hash(raw)!==f.sha256||raw.length!==f.bytes)throw Error('Bad file '+name);
  fs.writeFileSync(path.join(files,name),raw,{flag:'wx'});
  bytes+=raw.length;
}
fs.writeFileSync(path.join(dest,'hub','catalog.json'),data,{flag:'wx'});
console.log(JSON.stringify({expected,versions:catalog.entries.length,files:all.size,bytes}));

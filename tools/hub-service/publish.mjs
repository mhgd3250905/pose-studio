import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import { signer,sha } from './signing.mjs';

export const encode=x=>Buffer.from(JSON.stringify(x)+'\n');
export const fileOf=(bytes,ext='json')=>({sha256:sha(bytes),bytes:bytes.length,ext});
export function filePath(f) {
  if(!/^[0-9a-f]{64}$/.test(f.sha256)||!['glb','json'].includes(f.ext)||!Number.isSafeInteger(f.bytes)||f.bytes<=0||f.bytes>33554432)throw Error('invalid object');
  return 'files/'+f.sha256+'.'+f.ext;
}
const checkSha=d=>{if(!/^[a-f0-9]{64}$/.test(d)) throw Error('invalid hash');return d;};
const stamp=d=>'pose-hub-studio@1:'+checkSha(d);
export function publisher(){
  const config=JSON.parse(fs.readFileSync(new URL('../hub-channel.json',import.meta.url)));
  const key=signer();
  if(key.publicKey!==config.publicKey||!/^https:\/\/pose-studio-hub-preview\.[a-z0-9-]+\.workers\.dev$/.test(config.url))throw Error('预览签名配置不匹配');
  async function request(rel,opts={},optional=false) {
    for(let i=0;;i++){
      try{
        const r=await fetch(config.url+'/'+rel,{...opts,signal:AbortSignal.timeout(45000),redirect:'error'});
        if(optional&&r.status===404){await r.body?.cancel();return null;}
        if(!r.ok){await r.body?.cancel();throw Object.assign(Error(rel+' HTTP '+r.status),{status:r.status});}
        return Buffer.from(await r.arrayBuffer());
      }catch(e){
        if(i>=3||(e.status&&e.status<500&&e.status!==429))throw e;
        await new Promise(resolve=>setTimeout(resolve,800*2**i));
      }
    }
  }
  async function upload(rel,body,prev='-') {
    const ts=String(Date.now()),hash=sha(body);
    const signature=key.sign(['studio-put-v1',rel,hash,prev,ts].join('\n'));
    await request(rel,{method:'PUT',body,headers:{'X-Time':ts,'X-Content-SHA256':hash,'X-Signature':signature,'X-Previous':prev}});
  }
  async function channel(){
    const data=await request('channel.json',{},true);
    if(!data)return '-';
    const {sha256,signature}=JSON.parse(data);
    if(!key.valid(stamp(sha256),signature))throw Error('频道签名不一致');
    return sha256;
  }
  async function read(rel,hash){
    const data=await request(rel);
    if(sha(data)!==hash)throw Error('回读指纹不一致 '+rel);
    return data;
  }
  async function catalog(hash){return JSON.parse(await read('catalogs/'+checkSha(hash)+'.json',hash));}
  async function store(rel,bytes) {
    await upload(rel,bytes);
    await read(rel,sha(bytes));
  }
  async function activate(hash,prev) {
    const pointer=encode({sha256:hash,signature:key.sign(stamp(hash))});
    if(prev!==hash)await upload('channel.json',pointer,prev);
    if(await channel()!==hash)throw Error('版本已变更，请同步');
  }
  async function stage(bytes) {
    if(bytes.length>8388608)throw Error('目录超过 8 MiB');
    const hash=sha(bytes);
    await store('catalogs/'+hash+'.json',bytes);
    return hash;
  }
  return {channel,catalog,read,store,activate,stage};
}

export async function publish(dir,expected,stagedOnly=false) {
  const svc=publisher(),prev=await svc.channel();
  if(prev!==expected) throw Error('预览频道当前为 '+prev+'，请核对预期版本');
  const bytes=fs.readFileSync(path.join(dir,'catalog.json'));
  const c=JSON.parse(bytes),index=new Map(),ids=new Set();
  if(c.format!=='pose-hub-studio@1'||!c.entries?.length)throw Error('无效目录');
  for(const a of c.entries){
    if(a.review!=='checked'||a.visibility!=='public'||!a.version||ids.has(a.id+'@'+a.version))throw Error('未审核或重复 '+a.id);
    ids.add(a.id+'@'+a.version);
    for(const f of [...Object.values(a.files),...a.dependencies]){
      const rel=filePath(f),data=fs.readFileSync(path.join(dir,rel));
      if(sha(data)!==f.sha256||data.length!==f.bytes)throw Error('文件不匹配 '+rel);
      index.set(rel,data);
    }
  }
  const previous=prev==='-'?null:await svc.catalog(prev);
  for(const a of previous?.entries??[]){
    const keep=c.entries.find(e=>a.id===e.id&&a.version===e.version);
    if(!keep||JSON.stringify(keep)!==JSON.stringify(a))throw Error('不得悄悄移除或变更已发版本 '+a.id);
  }
  const todo=[...index];
  let done=0;
  await Promise.all(Array.from({length:6},async()=>{
    while(todo.length) {
      const [rel,data]=todo.pop();
      await svc.store(rel,data);
      if(++done%100===0)console.log('verified',done);
    }
  }));
  const hash=await svc.stage(bytes);
  if(!stagedOnly)await svc.activate(hash,prev);
  console.log(JSON.stringify({previous:prev,sha256:hash,entries:c.entries.length,files:done,activated:!stagedOnly}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  await publish(process.argv[2],process.argv[3],process.argv.includes('--stage-only'));

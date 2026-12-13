// node tests/hub-client.mjs — no cloud account or persistent signing material.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { runHub } from '../tools/pose-hub.mjs';

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hub-client-'));
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const store=new Map(),requests=[];
const server=createServer((req,res)=>{
  requests.push(req.url);
  const data=store.get(req.url);
  if(data===undefined) return res.writeHead(404).end();
  res.end(data);
});
const sha=b=>createHash('sha256').update(b).digest('hex');
function file(body,ext='json') {
  const sha256=sha(body);
  store.set('/files/'+sha256+'.'+ext,body);
  return {sha256,bytes:Buffer.byteLength(body),ext};
}
function publish(entries) {
  const data=JSON.stringify({format:'pose-hub-studio@1',entries});
  const sha256=sha(data);
  const signature=sign(null,Buffer.from('pose-hub-studio@1:'+sha256),privateKey).toString('base64');
  store.set('/catalogs/'+sha256+'.json',data);
  store.set('/channel.json',JSON.stringify({sha256,signature}));
  return sha256;
}
try {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const config={url:'http://127.0.0.1:'+server.address().port,publicKey:publicKey.export({type:'spki',format:'pem'})};
  process.env.POSE_HUB=config.url;
  process.env.POSE_HUB_CACHE=tmp;
  process.env.POSE_STUDIO_PROPS_DIR=path.join(tmp,'props');
  const hub=(...args)=>runHub(args,config);
  const project=file('{"x":1}'),dep=file('{"x":2}'),reference=file('{"ref":1}');
  const gltf='{"asset":{"version":"2.0"},"scenes":[{}],"meshes":[{}]}';
  const json=Buffer.from(gltf.padEnd(Math.ceil(gltf.length/4)*4));
  const header=Buffer.alloc(20);
  [0x46546c67,2,20+json.length,json.length,0x4e4f534a].forEach((n,i)=>header.writeUInt32LE(n,4*i));
  const glb=file(Buffer.concat([header,json]),'glb');
  const asset={id:'prop',version:'v1',name:'握柄',aliases:['标准握把'],collection:'test',tags:['握持'],type:'object',
    contacts:{grip:{diameterM:.032}},equipment:['dumbbell'],muscles:['biceps'],support:['单手'],loop:true,
    files:{project,reference},dependencies:[dep,glb]};
  const other={...asset,version:'v2',name:'另一版',aliases:[],contacts:null};
  const first=publish([asset,other]);
  const realFetch=globalThis.fetch;
  const calls=[];
  try {
    delete process.env.POSE_HUB;
    const alternate='https://posehub-preview.uuugk.win';
    const primary='https://primary.invalid';
    globalThis.fetch=async(url,opts)=>{
      calls.push(new URL(url).origin);
      if(url.startsWith(primary)) throw new DOMException('timeout','TimeoutError');
      assert.equal(new URL(url).origin,alternate);
      return realFetch(config.url+new URL(url).pathname,opts);
    };
    const synced=await runHub(['sync'],{...config,url:primary,alternate});
    assert.equal(synced.catalogSha256,first);
    assert.deepEqual(calls,[primary,alternate,alternate]);
    calls.length=0;
    globalThis.fetch=async url=>{calls.push(new URL(url).origin);return new Response('{}');};
    await assert.rejects(runHub(['sync'],{...config,url:primary,alternate}),/签名/);
    assert.deepEqual(calls,[primary]);
  } finally {
    globalThis.fetch=realFetch;
    process.env.POSE_HUB=config.url;
    requests.length=0;
  }
  const overview=await hub('overview');
  assert.equal(overview.catalogSha256,first);
  assert.deepEqual(overview.collections,[{collection:'test',total:2,types:{object:2}}]);
  assert.deepEqual(requests,['/channel.json','/catalogs/'+first+'.json']);
  assert.equal(overview.network.bytes,requests.reduce((n,url)=>n+Buffer.byteLength(store.get(url)),0));
  assert.equal((await hub('search','标准握把')).total,1);
  assert.equal((await hub('search','32 mm 握把')).total,1);
  assert.equal((await hub('search','握把直径3.2厘米')).total,1);
  assert.equal((await hub('search','握把33mm')).total,0);
  const hit=await hub('browse','object','--collection','test','--muscle','biceps','--equipment','哑铃','--support','单手',
    '--loop','true','--editable','true','--contact','grip','--grip-diameter','32mm');
  assert.equal(hit.total,1);
  assert.equal(hit.items[0].match.length,9);
  assert.equal((await hub('search','--id','prop','--version','v1')).total,1);
  assert.equal((await hub('search','prop@v2')).items[0].name,'另一版');
  assert.equal((await hub('browse','--offset','1','--limit','1')).items.length,1);
  assert.equal((await hub('inspect','prop')).asset.version,'v1');
  assert.equal((await hub('inspect','prop@v1')).asset.version,'v1');
  assert(!requests.some(u=>u.startsWith('/files/')));
  const pull=['pull','prop@v1','--format','project','--out',path.join(tmp,'编辑.json')];
  await assert.rejects(hub(...pull,'--offline'),e=>e.message.includes(project.sha256)&&e.message.includes(dep.sha256));
  const depUrl='/files/'+dep.sha256+'.json';
  store.set(depUrl,'{"x":3}');
  await assert.rejects(hub(...pull),/校验失败/);
  assert(!fs.existsSync(pull.at(-1)));
  store.set(depUrl,'{"x":2}');
  const out=await hub(...pull);
  assert.deepEqual(out.network.requests.map(r=>r.path),['/channel.json',depUrl]);
  assert.equal(sha(fs.readFileSync(out.dependencies[0].file)),dep.sha256);
  assert.equal(sha(fs.readFileSync(path.join(tmp,out.dependencies[1].src))),glb.sha256);
  fs.writeFileSync(out.output,'my edits');
  await assert.rejects(hub(...pull),{code:'EEXIST'});
  assert.equal(fs.readFileSync(out.output,'utf8'),'my edits');
  assert(!requests.some(u=>u.includes(reference.sha256)));
  const latest=publish([other]);
  const channel=store.get('/channel.json');
  store.set('/channel.json',channel.replace(latest,first));
  assert.match((await hub('overview')).warning,/签名/);
  store.set('/channel.json',channel);
  const key='/catalogs/'+latest+'.json';
  const data=store.get(key);
  store.delete(key);
  assert.match((await hub('overview')).warning,/404/);
  store.set(key,'{}');
  assert.match((await hub('overview')).warning,/指纹/);
  publish([asset,asset]);
  await assert.rejects(hub('sync'),/重复/);
  publish([{...asset,dependencies:[{}]}]);
  await assert.rejects(hub('sync'),/不完整/);
  assert.equal((await hub('overview','--offline')).sha256,first);
  publish([other]);
  assert.equal((await hub('overview')).sha256,latest);
  assert.equal((await hub('overview','--sha256',first)).sha256,first);
  assert.equal((await hub('overview','--offline')).sha256,latest);
  assert.equal((await hub('sync','--sha256',first)).sha256,first);
  assert.equal((await hub('overview')).sha256,first);
  assert.equal((await hub('sync')).sha256,latest);
  assert.equal(publish([asset,other]),first);
  assert.equal((await hub('overview')).network.requests.length,1);
  server.close();
  assert.equal((await hub('overview')).sourceMode,'fallback');
  const offline=await hub(...pull.slice(0,-1),path.join(tmp,'again.json'),'--offline');
  assert(offline.cached&&offline.dependencies[0].cached);
  assert.deepEqual(offline.network.requests,[]);
  console.log(JSON.stringify({ok:true,requests:requests.length,signed:true,offline:true,rollback:true}));
} finally {
  if(server.listening) server.close();
  fs.rmSync(tmp,{recursive:true,force:true});
}

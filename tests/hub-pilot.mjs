// node tests/hub-pilot.mjs out/hub-pilot/r2
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { runHub } from '../tools/pose-hub.mjs';
import { validateGLB } from '../site/world-objects.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
assert(process.argv[2],'需传入 pilot 目录');
const folder=path.resolve(process.argv[2]);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hub-roundtrip-'));
const source=JSON.parse(fs.readFileSync(path.join(folder,'catalog.json')));
const requests=[];
let broken=false;
const server=createServer((req,res)=>{
  if (!/^\/(catalog\.json|files\/[0-9a-f]{64}\.(json|glb))$/.test(req.url)) return res.writeHead(404).end();
  requests.push(req.url);
  const data=fs.readFileSync(path.join(folder,req.url));
  if (broken) data[0]^=1;
  res.end(data);
});
try {
  process.env.POSE_HUB=folder;
  const catalog=await runHub(['overview']);
  assert.equal(catalog.total,601);
  for(const a of source.entries) {
    for(const [kind,f] of Object.entries(a.files)){
      const data=fs.readFileSync(path.join(folder,'files',f.sha256+'.'+f.ext));
      assert.equal(data.length,f.bytes);
      assert.equal(sha(data),f.sha256);
      if(kind==='glb') validateGLB(data);
      else if(kind==='reference'&&a.type==='motion'){
        const ref=JSON.parse(data);
        assert.equal(ref.id,a.id);
        assert(ref.roots.length && ref.roots.every(r=>ref.sources.some(s=>s.path===r)));
        assert(ref.sources.every(s=>s.text.trim() && sha(s.text)===s.sha256));
      } else JSON.parse(data);
    }
  }
  for(const q of ['哑铃弯举','哑铃弯局','拿哑铃练二头']) {
    const result=await runHub(['search',q]);
    assert.equal(result.total,7);
    assert.deepEqual(result.items.map(a=>a.id).sort(),['h-chair-seated-db-concentration-curl','h-db-curl',
      'h-db-curl-to-press','h-db-hammer-curl','h-db-reverse-curl','h-db-squat-curl','h-db-zottman-curl']);
  }
  assert.equal((await runHub(['search','掌心相对'])).items[0].id,'h-db-hammer-curl');
  assert.equal((await runHub(['search','托马斯'])).items[0].id,'flare');
  assert.deepEqual((await runHub(['search','45 cm 座高'])).items.map(a=>a.id).sort(),['dark-chair','wood-chair']);
  assert.equal((await runHub(['search','32 mm 握把'])).total,0);
  assert.equal((await runHub(['search','手心相对'])).items[0].id,'h-db-hammer-curl');
  assert.equal((await runHub(['search','Air Flare'])).items[0].id,'breaking-airflare');
  assert.equal((await runHub(['browse','object'])).total,10);
  const related=await runHub(['related','h-db-hammer-curl']);
  assert.deepEqual(related.items.slice(0,2).map(a=>a.id).sort(),['h-db-curl','h-db-reverse-curl']);
  assert.equal((await runHub(['search','脚本不存在'])).total,0);
  await assert.rejects(runHub(['pull','breaking-airflare','--format','animate']),/只提供/);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  process.env.POSE_HUB='http://127.0.0.1:'+server.address().port;
  process.env.POSE_HUB_CACHE=path.join(tmp,'cache');
  const sync=['sync','--sha256',catalog.sha256];
  await runHub(sync);
  await runHub(['search','哑铃']);
  assert.deepEqual(requests,['/catalog.json']);
  const pull=['pull','h-squat','--format','animate','--out',path.join(tmp,'squat.json')];
  const first=await runHub(pull);
  assert(!first.cached);
  assert.equal(requests.length,2);
  await assert.rejects(runHub(pull),{code:'EEXIST'});
  broken=true;
  await assert.rejects(runHub(sync),/指纹/);
  await assert.rejects(runHub(['pull','wood-chair','--out',path.join(tmp,'chair.glb')]),/校验/);
  server.close();
  assert.equal((await runHub(['overview'])).sha256,catalog.sha256);
  const second=await runHub([...pull.slice(0,-1),path.join(tmp,'again.json'),'--offline']);
  assert(second.cached);
  assert.deepEqual(fs.readFileSync(first.output),fs.readFileSync(second.output));
  await assert.rejects(runHub(['pull','wood-chair','--offline']),/离线/);
  console.log(JSON.stringify({ok:true,assets:catalog.total,formats:catalog.formats,requests:requests.length,offline:true}));
} finally {
  if (server.listening) server.close();
  fs.rmSync(tmp,{recursive:true,force:true});
}

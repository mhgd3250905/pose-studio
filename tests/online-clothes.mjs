import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { brotliCompressSync, constants } from 'node:zlib';
import { studioServer } from '../online/server.mjs';
import { isViewerAsset } from '../online/view-assets.mjs';
import { restoreBody } from '../site/body-transfer.js';

const wardrobe=new URL('../site/model/wardrobe/',import.meta.url);
const garments=readdirSync(wardrobe,{recursive:true})
  .map(name=>name.replaceAll('\\','/'))
  .filter(name=>name.endsWith('.glb') && name!=='body-next3.glb' && isViewerAsset('model/wardrobe/'+name));

test('all garment transfers preserve the source and reduce the Brotli payload',async t=>{
  assert.equal(garments.length,31);
  const app=studioServer({region:'cn',filename:':memory:'});
  const origin=await app.listen();
  t.after(()=>new Promise(resolve=>app.server.close(resolve)));
  const owner={email:'clothes@example.test',password:randomUUID()};
  await app.auth.seedAdmin(owner.email,owner.password);
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(owner)});
  assert.equal(login.status,200);
  await login.arrayBuffer();
  const cookie=login.headers.get('set-cookie').split(';')[0];
  function get(prefix,file,encoding='br',tag,guest=false) {
    const headers={'Accept-Encoding':encoding};
    if (!guest) headers.cookie=cookie;
    if (tag) headers['If-None-Match']=tag;
    return fetch(origin+'/'+prefix+'/model/wardrobe/'+file,{headers});
  }
  let before=0,after=0;
  for (const name of garments) {
    const original=readFileSync(new URL(name,wardrobe));
    const file=name.replace(/\.glb$/,'.bin');
    const baseline=brotliCompressSync(original,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}).length;
    const res=await get('edit',file);
    assert.equal(res.status,200,name);
    assert.equal(res.headers.get('content-encoding'),'br',name);
    assert.match(res.headers.get('cache-control'),/private, no-cache/);
    assert.match(res.headers.get('vary'),/Accept-Encoding/);
    const size=Number(res.headers.get('content-length'));
    assert.ok(size>0 && size<baseline,name+' expected fewer than '+baseline+' bytes, got '+size);
    assert.ok(original.equals(Buffer.from(await restoreBody(await res.arrayBuffer()))),name);
    before+=baseline;
    after+=size;
    const tag=res.headers.get('etag');
    assert.ok(tag);
    for (const prefix of ['edit','viewer']) {
      assert.equal((await get(prefix,file,'br',tag)).status,304,prefix+' '+file);
      const denied=await get(prefix,file,'br',tag,true);
      assert.equal(denied.status,prefix==='edit'?401:404,prefix+' '+file);
      await denied.arrayBuffer();
    }
  }
  t.diagnostic(garments.length+' garments, Brotli bytes '+before+' -> '+after);

  const original=readFileSync(new URL('next3/fitted-tee.glb',wardrobe));
  for (const prefix of ['edit','viewer']) {
    let tag;
    for (const encoding of ['br','gzip','identity']) {
      const res=await get(prefix,'next3/fitted-tee.bin',encoding,tag);
      assert.equal(res.status,200);
      assert.equal(res.headers.get('content-encoding'),encoding==='identity'?null:encoding);
      assert.ok(original.equals(Buffer.from(await restoreBody(await res.arrayBuffer()))),prefix+' '+encoding);
      tag=res.headers.get('etag');
      assert.ok(tag);
      assert.equal((await get(prefix,'next3/fitted-tee.bin',encoding,tag)).status,304);
    }
    for (const file of ['body-next4.bin','tank.bin','next3/unknown.bin']) {
      const denied=await get(prefix,file);
      assert.equal(denied.status,404,prefix+' '+file);
      await denied.arrayBuffer();
    }
  }
});

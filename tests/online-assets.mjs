import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, truncateSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync,gunzipSync } from 'node:zlib';
import { assetKey, prepare, prepared } from '../online/precompress.mjs';
import { studioServer } from '../online/server.mjs';

test('prebuilt program bytes are reusable only for their source and encoding',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-prepared-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const source=Buffer.from('function original() { return 1; }'.repeat(100));
  const key=assetKey(source,false);
  const result=await prepare(source,false,dir);
  assert.deepEqual(await prepare(source,false,dir),result);
  assert.deepEqual(brotliDecompressSync(prepared(key,'br',dir)),source);
  assert.deepEqual(gunzipSync(prepared(key,'gzip',dir)),source);
  assert.equal(prepared(assetKey(source,true),'br',dir),undefined);
  assert.equal(prepared(assetKey(Buffer.from('edited'),false),'br',dir),undefined);
  truncateSync(join(dir,key+'.br'),34);
  assert.equal(prepared(key,'br',dir),undefined);
});

test('only static programs use the prebuilt cache and every revalidation requires authorization',async t=>{
  const app=studioServer({region:'cn',filename:':memory:'});
  const origin=await app.listen();
  t.after(()=>new Promise(resolve=>app.server.close(resolve)));
  const owner={email:'assets@example.test',password:randomUUID()};
  await app.auth.seedAdmin(owner.email,owner.password);
  const login=await fetch(origin+'/api/login',{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify(owner)});
  assert.equal(login.status,200);
  const {user}=await login.json();
  const cookie=login.headers.get('set-cookie').split(';')[0];
  for (const [path,source] of [['/edit/app.js','site/app.js'],['/edit/style.css','site/style.css'],
    ['/viewer/wardrobe.js','site/wardrobe.js'],['/three.module.min.js','site/vendor/three.module.min.js'],
    ['/watch.js','online/public/watch.js']]) {
    const expected=readFileSync(new URL('../'+source,import.meta.url));
    for (const [accept,encoding] of [['gzip, br','br'],['br;q=0.4, gzip;q=1','gzip'],['gzip;q=0,br;q=0',null]]) {
      const headers={cookie,'accept-encoding':accept};
      const res=await fetch(origin+path,{headers});
      assert.equal(res.status,200,path);
      assert.equal(res.headers.get('content-encoding'),encoding,path);
      assert.match(res.headers.get('vary'),/Accept-Encoding/);
      if (encoding) {
        const built=prepared(assetKey(expected,false),encoding);
        if (built) assert.equal(Number(res.headers.get('content-length')),built.length);
      }
      assert.ok(expected.equals(Buffer.from(await res.arrayBuffer())),path);
      headers['if-none-match']=res.headers.get('etag');
      const hit=await fetch(origin+path,{headers});
      assert.equal(hit.status,304);
      assert.match(hit.headers.get('cache-control'),/private, no-cache/);
      delete headers.cookie;
      const guest=await fetch(origin+path,{headers});
      assert.equal(guest.status,path.startsWith('/edit/')?401:404);
      await guest.arrayBuffer();
    }
  }
  for (const path of ['/edit/','/api/me','/api/projects']) {
    const res=await fetch(origin+path,{headers:{cookie,'accept-encoding':'br'}});
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control'),/no-store/);
    assert.equal(res.headers.get('etag'),null);
    await res.arrayBuffer();
  }
  // Loading hints must never turn free-form metadata into editor HTML.
  const marker='private-load-test-marker';
  for (const top of ['fitted-tee',marker]) {
    const wardrobe={top,bottom:'loose-pants',footwear:'flow-shoes',notes:marker};
    const save=await fetch(origin+'/api/projects',{method:'POST',
      headers:{cookie,origin,'content-type':'application/json','x-studio-user':user.id},
      body:JSON.stringify({id:null,baseVersion:0,name:marker,
        payload:{base:'bboy-stand',pose:{},camera:{},look:{wardrobe}},
        preview:{fps:30,frames:[Array(63).fill(0)]}})});
    assert.equal(save.status,200);
    const {id}=await save.json();
    const response=await fetch(origin+'/edit/?project='+id,{headers:{cookie}});
    assert.equal(response.status,200);
    assert.match(response.headers.get('cache-control'),/no-store/);
    const html=await response.text();
    assert.ok(!html.includes(marker));
    assert.equal(html.includes('"initialOutfit":'),top==='fitted-tee');
  }
});

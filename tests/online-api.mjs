import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { restoreBody } from '../site/body-transfer.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { studioServer } from '../online/server.mjs';
import { NEXT3_LOOKS } from '../site/wardrobe-palettes.js';
import { encodeFrame, decodeFrame } from '../site/view-codec.js';

const frame = value => ({fps:30, frames:[Array(63).fill(value)]});
const draft = {
  id:null, baseVersion:0, name:'起势',
  payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
  cover:'data:image/jpeg;base64,/9j/AA==',preview:frame(0)
};
const credentials = name => ({email:name+'@example.test',password:randomUUID()});

// Keep session material out of assertions and test diagnostics.
function client(host,cookie,uid) {
  async function request(path, data, expected, extra = {}) {
    const headers = new Headers();
    if (cookie) headers.set('Cookie', cookie);
    if (data) {
      headers.set('Content-Type','application/json');
      headers.set('Origin',host.url);
      if (uid) headers.set('X-Studio-User',uid);
    }
    for (const [key,value] of Object.entries(extra)) {
      if (value === null) headers.delete(key);
      else headers.set(key,value);
    }
    const response = await fetch(host.url+path,{
      method:data?'POST':'GET',headers,body:JSON.stringify(data),redirect:'manual'
    });
    const value = response.headers.get('content-type')?.includes('application/json')
      ? await response.json() : await response.text();
    assert.match(response.headers.get('cache-control') || '',/no-store/);
    if (expected === 'race') return response.status;
    assert.equal(response.status,expected,path);
    if (expected >= 400) assert.equal(typeof value.error,'string');
    if (response.headers.has('set-cookie')) {
      const raw = response.headers.get('set-cookie');
      assert.ok(raw.includes('HttpOnly') && raw.includes('SameSite=Strict'));
      cookie = raw.split(';')[0];
      uid = value.user?.id;
    }
    return value;
  }
  return {
    copySession:()=>client(host,cookie,uid),
    asset:(path,tag,encoding)=>fetch(host.url+path,{headers:{...(cookie?{cookie}:{}),
      ...(tag?{'If-None-Match':tag}:{}),...(encoding?{'Accept-Encoding':encoding}:{})}}),
    get:(path,status=200,extra)=>request(path,undefined,status,extra),
    post:(path,data,status=200,extra)=>request(path,data,status,extra),
    get id(){return uid;}
  };
}

test('Studio loopback HTTP + SQLite',async t=>{
  const dir = mkdtempSync(join(tmpdir(),'pose-online-'));
  const filename = join(dir,'cn.db');
  const host = {};
  async function stop() {
    if (host.server?.listening) await new Promise(resolve=>host.server.close(resolve));
  }
  t.after(async()=>{
    await stop();
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  });
  async function start(options={}) {
    await stop();
    const instance = studioServer({region:'cn',filename,limit:32768,...options});
    host.server = instance.server;
    host.url = await instance.listen();
    return instance.auth;
  }
  const auth = await start();
  const [guest,admin,a,b] = Array.from({length:4},()=>client(host));
  const root = credentials('owner'), alice = credentials('alice'), bob = credentials('bob');
  await auth.seedAdmin(root.email,root.password);
  const projects = '/api/projects', gallery = '/api/gallery';
  const viewerAssets = ['/viewer/view-stage.js','/viewer/model/wardrobe/index.json',
    '/viewer/model/wardrobe/body-next3.bin','/viewer/body-transfer.js',
    '/viewer/model/wardrobe/body-next3.glb','/viewer/hair/buzz.glb','/three.module.min.js','/watch.js'];
  const tags = new Map();
  async function denyViewer(client) {
    for (const url of viewerAssets) await client.get(url,404,{'If-None-Match':tags.get(url)});
  }

  await t.test('guest access and invitation redemption',async()=>{
    assert.deepEqual(await guest.get('/api/me'),{region:'cn',user:null});
    await guest.get('/');
    await guest.get('/portal.js');
    assert.deepEqual((await guest.get(gallery)).works,[]);
    for (const path of ['/edit/','/edit/?studio=classic','/edit/studio.js','/edit/app.js',projects,'/api/admin']) {
      await guest.get(path,401);
    }
    await guest.post(projects,draft,401);
    for(const path of [...viewerAssets,'/viewer/','/viewer/app.js','/viewer/hub-save.js',
      '/viewer/model/hair-v5.glb'])
      await guest.get(path,404);
    await admin.post('/api/login',root);
    const invite = ()=>admin.post('/api/invites',{days:1});
    const revoked = await invite();
    await admin.post('/api/invites/revoke',{id:revoked.id});
    await a.post('/api/register',{...alice,code:revoked.code},400);
    const {code} = await invite();
    const results = await Promise.all([alice,bob].map(person=>
      client(host).post('/api/register',{...person,code},'race')));
    assert.deepEqual([...results].sort(),[200,400]);
    const winner = results.indexOf(200);
    await [a,b][winner].post('/api/login',[alice,bob][winner]);
    await [a,b][1-winner].post('/api/register',{...[alice,bob][1-winner],code:(await invite()).code});
    assert.equal((await admin.get('/api/admin')).users.length,3);
    await a.get('/api/admin',403);
    await a.post('/api/invites',{days:1},403);
    await a.post('/api/access',{id:b.id,enabled:false},403);
  });

  await t.test('static editor is the default for creators and admins',async()=>{
    for (const editor of [a,admin]) {
      assert.match(await editor.get('/edit/'),/window\.__STUDIO_ONLINE__=.*"staticOnly":true/);
      await editor.get('/edit/?anim=flare-arm8legs',404);
      await editor.get('/edit/seed-assets.json',404);
      await editor.get('/edit/anim/flare-arm8legs-v3r3.json',404);
    }
  });

  await t.test('write origin and stale tab identity checks',async()=>{
    for (const headers of [{'X-Studio-User':null},{'X-Studio-User':b.id},{Origin:null},{Origin:'http://127.0.0.1:1'}]) {
      await a.post(projects,draft,403,headers);
    }
    await a.get(projects,403,{'X-Studio-User':b.id});
    assert.equal((await a.get(projects)).bytes,0);
  });

  await t.test('editor revalidation still requires a live creator session',async()=>{
    for (const url of ['/edit/studio-previews/art-cel.webp','/edit/app.js','/edit/hair/buzz.glb',
      '/edit/model/wardrobe/body-next3.glb','/edit/model/wardrobe/body-next3.bin','/edit/body-transfer.js']) {
      const first=await a.asset(url);
      assert.equal(first.status,200);
      await first.arrayBuffer();
      const tag=first.headers.get('etag');
      assert.ok(tag);
      assert.match(first.headers.get('cache-control'),/private, no-cache/);
      assert.equal((await a.asset(url,tag)).status,304);
      assert.equal((await guest.asset(url,tag)).status,401);
    }
  });

  await t.test('editor and viewer restore the exact source GLB across transfer encodings',async()=>{
    const original=readFileSync(new URL('../site/model/wardrobe/body-next3.glb',import.meta.url));
    for (const prefix of ['edit','viewer']) {
      const url='/'+prefix+'/model/wardrobe/body-next3.bin';
      let previous;
      for (const [encoding,limit] of [['br',2300000],['gzip',3000000],['identity',original.length]]) {
        const response=await a.asset(url,previous,encoding);
        assert.equal(response.status,200);
        assert.equal(response.headers.get('content-encoding'),encoding==='identity'?null:encoding);
        assert.match(response.headers.get('vary'),/Accept-Encoding/);
        const size=Number(response.headers.get('content-length'));
        assert.ok(size>0 && size<=limit);
        const data=await response.arrayBuffer();
        assert.ok(original.equals(Buffer.from(await restoreBody(data))),prefix+' '+encoding);
        if (encoding==='br') {
          new Uint8Array(data)[data.byteLength-1]^=1;
          await assert.rejects(restoreBody(data),/校验失败/);
          await assert.rejects(restoreBody(data.slice(0,400)),/校验失败/);
          new DataView(data).setUint32(48,0,true);
          await assert.rejects(restoreBody(data),/校验失败/);
        }
        previous=response.headers.get('etag');
        assert.ok(previous);
        assert.equal((await a.asset(url,previous,encoding)).status,304);
        assert.equal((await guest.asset(url,previous,encoding)).status,prefix==='edit'?401:404);
      }
    }
  });

  await t.test('viewer resources require authentication even for conditional requests',async()=>{
    for (const url of viewerAssets) {
      const response=await a.asset(url);
      assert.equal(response.status,200,url);
      assert.ok((await response.arrayBuffer()).byteLength);
      assert.match(response.headers.get('cache-control'),/private, no-cache/,url);
      const tag=response.headers.get('etag');
      assert.ok(tag,url);
      tags.set(url,tag);
      assert.equal((await a.asset(url,tag)).status,304,url);
    }
    await denyViewer(guest);
    await a.get('/viewer/app.js',404);
  });

  await t.test('reject missing project fields, external references and malformed preview rows',async()=>{
    for (const body of [{payload:{}},{payload:{...draft.payload,world:{objects:[{type:'glb'}]}}},
      {preview:{fps:24,frames:[[1,2,3]]}},{cover:'not an image'}])
      await a.post(projects,{...draft,...body},400);
    assert.equal((await a.get(projects)).bytes,0);
  });

  const {id} = await a.post(projects,draft);
  const path = projects+'/'+id;
  const update = {...draft,id,baseVersion:1,preview:frame(1)};
  const motion = [
    {...draft,preview:{fps:30,frames:[...frame(0).frames,...frame(1).frames]}},
    ...[{sequence:{keys:[]}},{timeline:{base:'flare-arm8legs'}},{cameraTrack:[{t:0}]},
      {keyframes:[{t:0}]},{base:'flare-arm8legs'}].map(fields=>({...draft,payload:{...draft.payload,...fields}}))
  ];
  await t.test('motion cannot be created or saved over a still, even by admins',async()=>{
    for (const creator of [a,admin]) {
      const current = creator===a ? {id} : await creator.post(projects,draft);
      const original = await creator.get(projects);
      for (const data of motion) {
        await creator.post(projects,data,400);
        await creator.post(projects,{...data,id:current.id,baseVersion:1},400);
      }
      assert.deepEqual(await creator.get(projects),original);
    }
  });
  const publish = version=>a.post(path+'/publish',{version});
  const listing = work=>'/api/works/'+work.id;
  const page = work=>work.replace('/api/works/','/watch/');
  async function hidden(work,reader=guest) {
    await reader.get(work,404);
    await reader.get(page(work),404);
  }
  await t.test('private ownership, including historical reads and actions',async()=>{
    assert.deepEqual((await b.get(projects)).projects,[]);
    assert.deepEqual((await guest.get(gallery)).works,[]);
    await guest.get(path,401);
    await guest.get('/edit/?project='+id,401);
    await b.get('/edit/?project='+id+'&version=1',404);
    await admin.get('/edit/?project='+id,404);
    for (const suffix of ['','?version=1','/versions']) await b.get(path+suffix,404);
    await b.post(projects,update,404);
    for (const op of ['publish','delete','unpublish','restore']) await b.post(path+'/'+op,{version:1},404);
    await admin.get(path,404);
    assert.deepEqual((await a.get(path)).payload,draft.payload);
  });

  const work = listing(await publish(1));
  const snapshot = {name:draft.name,cover:draft.cover};
  await t.test('optimistic concurrency and public snapshot isolation',async()=>{
    assert.deepEqual(await guest.get(work),snapshot);
    const html=await guest.get(page(work));
    assert.match(html,/<img\b/i);
    assert.ok(html.includes(draft.cover) && html.includes(draft.name));
    assert.doesNotMatch(html,/<script\b|\/viewer\/|three\.module|watch\.js|["']frames["']/i);
    for (const reader of [b,admin]) {
      assert.deepEqual(await reader.get(work),{...snapshot,preview:draft.preview});
      assert.match(await reader.get(page(work)),/watch\.js/);
    }
    await b.post(work+'/remove',{},403);
    const race = await Promise.all(['剪辑 A','剪辑 B'].map(name=>a.post(projects,{...update,name},'race')));
    assert.deepEqual(race.sort(),[200,409]);
    assert.equal((await a.get(path)).version,2);
    assert.equal((await a.get(path+'?version=1')).name,draft.name);
    assert.deepEqual((await a.get(path+'/versions')).versions.map(v=>v.version),[2,1]);
    await a.post(path+'/publish',{version:1},409);
    assert.deepEqual(await guest.get(work),snapshot);
    const {works} = await guest.get(gallery);
    assert.equal(works.length,1);
    assert.equal(works[0].name,draft.name);
    assert.equal(works[0].cover,draft.cover);
    assert.deepEqual(Object.keys(works[0]).sort(),['cover','id','name','publishedAt']);
  });

  await t.test('account and regional quota rollback, persisted sessions after restart',async()=>{
    const original = await a.get(projects);
    const oversized = {...update,baseVersion:2,payload:{...draft.payload,notes:'a'.repeat(original.limit)}};
    await a.post(projects,oversized,413);
    assert.deepEqual(await a.get(projects),original);
    await start({regionalLimit:original.bytes});
    assert.equal((await a.get('/api/me')).user.id,a.id);
    assert.deepEqual(await guest.get(work),snapshot);
    await b.post(projects,draft,413);
    assert.deepEqual((await b.get(projects)).projects,[]);
    await a.post(projects,{...update,baseVersion:2},413);
    assert.deepEqual(await a.get(projects),original);
    await start();
    assert.deepEqual((await a.get(path+'/versions')).versions.map(v=>v.version),[2,1]);
  });

  await t.test('withdraw, trash, restore privately and moderate',async()=>{
    await a.post(path+'/unpublish',{version:2});
    await hidden(work);
    await hidden(work,b);
    const second = listing(await publish(2));
    assert.deepEqual((await b.get(second)).preview,frame(1));
    assert.deepEqual(await guest.get(second),{name:(await a.get(path)).name,cover:draft.cover});
    await a.post(path+'/delete',{version:2});
    await hidden(second);
    await a.get(path,404);
    assert.deepEqual((await a.get(projects)).projects,[]);
    assert.equal((await a.get(projects+'?trash=1')).projects[0].id,id);
    assert.deepEqual((await b.get(projects+'?trash=1')).projects,[]);
    await b.post(path+'/restore',{version:2},404);
    await a.post(path+'/restore',{version:2});
    assert.equal((await a.get(path)).version,2);
    assert.deepEqual((await guest.get(gallery)).works,[]);
    const third = listing(await publish(2));
    await admin.post(third+'/remove',{});
    await hidden(third);
    await hidden(third,admin);
  });

  const trash=projects+'?trash=1';
  await t.test('purge requires the owner, current password and exact trip to trash',async()=>{
    const {id}=await b.post(projects,draft);
    const target=projects+'/'+id;
    const purge=target+'/purge';
    await b.post(projects,{...draft,id,baseVersion:1,name:'第二版'});
    const {bytes}=await b.get(projects);
    const version=2;
    await b.post(target+'/delete',{version});
    const [first]=(await b.get(trash)).projects;
    assert.equal(first.id,id);
    assert.equal(first.versionCount,2);
    assert.equal(first.bytes,bytes);
    assert.ok(bytes>0);
    assert.equal(first.canPurge,true);
    assert.ok(typeof first.trashId==='string' && first.trashId);
    const stale={version,password:bob.password,trashId:first.trashId};
    await b.post(target+'/restore',{version});
    await b.post(purge,stale,404);
    await b.post(target+'/delete',{version});
    const before=await b.get(trash);
    const [{trashId}]=before.projects;
    assert.ok(typeof trashId==='string' && trashId);
    assert.notEqual(trashId,stale.trashId);
    const current={...stale,trashId};
    await guest.post(purge,current,401);
    await b.post(purge,current,403,{'X-Studio-User':a.id});
    await b.post(purge,{...current,password:alice.password},403);
    await a.post(purge,{...current,password:alice.password},404);
    await admin.post(purge,{...current,password:root.password},404);
    await b.post(purge,stale,409);
    await b.post(purge,{...current,version:1},409);
    assert.deepEqual(await b.get(trash),before);

    // Simulate an inconsistent legacy publication, then fail the final
    // project deletion after its revisions have already been removed.
    const db=new DatabaseSync(filename);
    try {
      const workId=randomUUID();
      db.prepare('INSERT INTO works(id,project,version,publishedAt) VALUES(?,?,1,?)').run(workId,id,Date.now());
      assert.equal((await b.get(trash)).projects[0].canPurge,false);
      await b.post(purge,current,409);
      assert.equal(db.prepare('DELETE FROM works WHERE id=?').run(workId).changes,1);
      db.exec(`CREATE TRIGGER fail_purge BEFORE DELETE ON projects
        BEGIN SELECT RAISE(ABORT,'forced failure'); END`);
      try {
        await b.post(purge,current,500);
        assert.deepEqual(await b.get(trash),before);
      } finally { db.exec('DROP TRIGGER fail_purge'); }
    } finally { db.close(); }

    await start({limit:bytes});
    try {
      await b.post(projects,draft,413);
      assert.equal((await b.post(purge,current)).freedBytes,bytes);
      assert.equal((await b.get(projects)).bytes,0);
      assert.deepEqual((await b.get(trash)).projects,[]);
      await b.post(target+'/restore',{version},404);
      await b.post(purge,current,404);
      const saved=await b.post(projects,draft);
      assert.deepEqual((await b.get(projects+'/'+saved.id)).payload,draft.payload);
      const prior=projects+'/'+saved.id;
      await b.post(prior+'/delete',{version:1});
      // Legacy trash predates per-deletion IDs. It should remain restorable only.
      const legacy=new DatabaseSync(filename);
      try { legacy.prepare('DELETE FROM trash_entries WHERE project=?').run(saved.id); }
      finally { legacy.close(); }
      const [old]=(await b.get(trash)).projects;
      assert.equal(old.canPurge,false);
      await b.post(prior+'/purge',{version:1,trashId:null,password:bob.password},409);
      await b.post(prior+'/restore',{version:1});
      assert.deepEqual((await b.get(prior)).payload,draft.payload);
    } finally { await start(); }
  });

  await t.test('guest visibility follows the published cover and escapes the title',async()=>{
    const item=await b.post(projects,{...draft,name:'<em>姿势</em>',cover:null});
    const target=projects+'/'+item.id;
    const post=async version=>listing(await b.post(target+'/publish',{version}));
    const link=await post(1);
    await hidden(link);
    assert.deepEqual(await a.get(link),{name:'<em>姿势</em>',cover:null,preview:draft.preview});
    await b.post(projects,{...draft,id:item.id,baseVersion:1,name:'<em>姿势</em>'});
    await hidden(link);
    assert.equal(await post(2),link);
    assert.doesNotMatch(await guest.get(page(link)),/<em>/i);
    assert.deepEqual(await guest.get(link),{name:'<em>姿势</em>',cover:draft.cover});
    for (const reader of [a,admin]) await reader.get(target+'?version=2',404);
    await b.post(target+'/unpublish',{version:2});
    await hidden(link,a);
  });

  await t.test('legacy motion stays in storage but is hidden from every role after restart',async()=>{
    // Seed through the public API, then simulate pre-existing motion revisions offline.
    const legacy=[];
    for (const {payload,preview} of [motion[0],...motion]) {
      const {id}=await b.post(projects,draft);
      const link=listing(await b.post(projects+'/'+id+'/publish',{version:1}));
      legacy.push({id,link,payload:JSON.stringify(payload),preview:JSON.stringify(preview)});
    }
    // Keep one published motion revision behind a newer, editable still.
    const [mixed,...hiddenProjects]=legacy;
    const target=projects+'/'+mixed.id;
    await b.post(projects,{...draft,id:mixed.id,baseVersion:1});
    await stop();
    const db=new DatabaseSync(filename);
    try {
      const modify=db.prepare('UPDATE revisions SET payload=?,preview=? WHERE project=? AND version=1');
      for (const item of legacy) assert.equal(modify.run(item.payload,item.preview,item.id).changes,1);
    } finally { db.close(); }
    await start();
    for (const reader of [guest,b,a,admin]) {
      assert.deepEqual(await reader.get(gallery),{works:[],more:false});
      for (const {link} of legacy) await hidden(link,reader);
    }
    const library=await b.get(projects);
    assert.equal(library.hiddenCount,hiddenProjects.length);
    assert.ok(library.projects.some(p=>p.id===mixed.id));
    assert.equal((await b.get(target)).version,2);
    assert.deepEqual((await b.get(target+'/versions')).versions.map(v=>v.version),[2]);
    await b.get(target+'?version=1',404);
    for (const {id} of hiddenProjects) {
      assert.ok(!library.projects.some(p=>p.id===id));
      const url=projects+'/'+id;
      for (const suffix of ['','?version=1','/versions']) await b.get(url+suffix,404);
      await b.post(url+'/publish',{version:1},404);
      await b.post(projects,{...draft,id,baseVersion:1},404);
    }
    await b.post(target+'/delete',{version:2});
    const protectedItem=(await b.get(trash)).projects.find(item=>item.id===mixed.id);
    assert.equal(protectedItem.canPurge,false);
    await b.post(target+'/purge',{version:2,password:bob.password,trashId:protectedItem.trashId},409);
    await b.post(target+'/restore',{version:2});
    assert.equal((await b.get(target)).version,2);
    const stored=new DatabaseSync(filename,{readOnly:true});
    try {
      const read=stored.prepare('SELECT payload,preview FROM revisions WHERE project=? AND version=1');
      for (const {id,payload,preview} of legacy) assert.deepEqual({...read.get(id)},{payload,preview});
    } finally { stored.close(); }
  });

  await t.test('a hidden motion draft cannot strand a published still',async()=>{
    const {id}=await b.post(projects,draft);
    const target=projects+'/'+id;
    const published=await b.post(target+'/publish',{version:1});
    await b.post(projects,{...draft,id,baseVersion:1,name:'private motion'});
    await stop();
    const db=new DatabaseSync(filename);
    try {
      db.prepare('UPDATE revisions SET preview=? WHERE project=? AND version=2')
        .run(JSON.stringify(motion[0].preview),id);
    } finally { db.close(); }
    await start();
    await b.get(target,404);
    assert.deepEqual((await b.get(projects)).publishedOnly,[
      {id,name:draft.name,version:2,publicId:published.id,publishedVersion:1}
    ]);
    assert.deepEqual((await a.get(projects)).publishedOnly,[]);
    await a.post(target+'/unpublish',{version:2},404);
    await b.post(target+'/unpublish',{version:1},409);
    assert.equal((await guest.get(listing(published))).name,draft.name);
    await b.post(target+'/unpublish',{version:2});
    await hidden(listing(published));
    assert.deepEqual((await b.get(projects)).publishedOnly,[]);
  });

  await t.test('Next 03 public playback excludes the authored document and checks frame layout',async()=>{
    const {top,bottom,footwear,colors}=NEXT3_LOOKS[0];
    const look={art:'cel-anime',scene:'rooftop',wardrobe:{top,bottom,footwear,colors},
      face:{eye:'wink',mouth:'grin',brow:'up'},hair:{style:'buzz',color:'brown',cap:'red'}};
    const row=Array(147).fill(0);
    for(let i=6;i<91;i+=4) row[i]=100000;
    row[141]=40000;
    row[145]=350000;
    assert.deepEqual(encodeFrame(decodeFrame(row)),row);
    const data={...draft,payload:{...draft.payload,look:{...look,note:'private'},notes:'private'},
      preview:{format:'next3-v1',aspect:1.6,frames:[row],fps:24,raw:'private'}};
    // A native project cannot masquerade as a guest-visible single frame.
    await b.post(projects,{...data,payload:{...data.payload,timeline:{base:'flare-arm8legs'}}},400);
    for(const frames of [[row.slice(1)],[row.with(6,0)],[row.with(92,77)],[row.with(145,0)]])
      await b.post(projects,{...data,preview:{...data.preview,frames}},400);
    const saved=await b.post(projects,data);
    const target=projects+'/'+saved.id;
    const posted=await b.post(target+'/publish',{version:saved.version});
    assert.deepEqual(await guest.get(listing(posted)),snapshot);
    const result=await a.get(listing(posted));
    assert.deepEqual(result.preview.look,look);
    assert.deepEqual(result.preview.frames,[row]);
    assert.ok(!JSON.stringify(result).includes('private'));
    assert.equal((await b.get(target)).payload.notes,'private');
    await b.post(target+'/unpublish',{version:saved.version});
  });

  await t.test('disabled sessions stay invalid after re-enabling',async()=>{
    await admin.post('/api/access',{id:a.id,enabled:false});
    await denyViewer(a);
    await a.get(projects,401);
    await a.get('/edit/',401);
    await a.post('/api/login',alice,403);
    await admin.post('/api/access',{id:a.id,enabled:true});
    await denyViewer(a);
    await a.get(projects,401);
    await a.post('/api/login',alice);
    assert.equal((await a.get(path)).version,2);
    const oldSession=a.copySession();
    await a.post('/api/logout',{},204);
    await denyViewer(oldSession);
    await a.get(projects,401);
  });

  await t.test('anonymous entry traffic is counted once inside private traffic',async()=>{
    const response=await admin.asset('/api/admin');
    assert.equal(response.status,200);
    const {usage:before}=await response.json();
    assert.equal(before.entryBytes,32*1024**2);
    let bytes=0;
    for (const url of ['/','/portal.js','/portal.css','/api/me']) {
      const asset=await guest.asset(url);
      assert.equal(asset.status,200);
      bytes+=Number(asset.headers.get('content-length'));
      await asset.arrayBuffer();
    }
    const {usage:after}=await admin.get('/api/admin');
    assert.equal(after.entry-before.entry,bytes);
    assert.equal(after.private-before.private,bytes+Number(response.headers.get('content-length')));
    assert.equal(after.public,before.public);
  });

  await t.test('public and entry cutoffs preserve existing sessions and private saves',async()=>{
    await start({publicBytes:1});
    await guest.get(gallery,503);
    await guest.get('/');
    await guest.get('/portal.js');
    await a.post('/api/login',alice);
    const {usage}=await admin.get('/api/admin');
    const entryBytes=usage.entry+Buffer.byteLength(JSON.stringify({region:'cn',user:null}));
    await start({publicBytes:1,entryBytes});
    await guest.get('/api/me');
    await start({publicBytes:1,entryBytes});
    for (const url of ['/','/portal.js','/portal.css','/api/me']) {
      await guest.get(url,503);
      await a.get(url);
    }
    assert.match((await guest.get('/api/me',503)).error,/月/);
    assert.match((await guest.get('/api/me',503,{Cookie:'studio_lang=en; studio_cn=invalid'})).error,/month/i);
    assert.equal((await a.post(projects,{...update,baseVersion:2})).version,3);
    const {usage:current}=await admin.get('/api/admin');
    assert.equal(current.entryBytes,entryBytes);
    assert.equal(current.entry,entryBytes);
    const live=listing(await publish(3));
    await guest.get(live,503);
    await guest.get(page(live),503);
    assert.equal((await a.get(path)).version,3);
  });
  await t.test('region-wide cutoff rejects before mutation and preserves sign-out',async()=>{
    await start({totalBytes:0});
    await guest.get('/',503);
    await a.get(path,503);
    await a.post(projects,{...update,baseVersion:3},503);
    await a.post('/api/logout',{},204);
    await start();
    await a.get(path,401);
    await a.post('/api/login',alice);
    assert.equal((await a.get(path)).version,3);
  });
});

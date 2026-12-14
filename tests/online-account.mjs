import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { studioServer } from '../online/server.mjs';

const issue = '/api/account/recovery';
const change = '/api/account/password';
const signout = '/api/account/signout-others';
const recover = '/api/recover';
const login = '/api/login';
const me = '/api/me';
const closure = '/api/account/closure';
const close = '/api/account/close';

// Keep passwords, cookies and codes out of diagnostics, including failed races.
function client(url,cookie,uid) {
  async function request(path,data,expected=200,identity=uid) {
    const headers = new Headers();
    if (cookie) headers.set('Cookie',cookie);
    if (data) {
      headers.set('Origin',url);
      headers.set('Content-Type','application/json');
    }
    if (identity && (data || path===closure)) headers.set('X-Studio-User',identity);
    const response = await fetch(url+path,{
      method:data?'POST':'GET',headers,body:JSON.stringify(data),redirect:'manual'
    });
    const status = response.status;
    if (expected!=='race') assert.equal(status,expected,path);
    assert.match(response.headers.get('cache-control') || '',/no-store/);
    const value = await response.json();
    if (status>=400) {
      assert.deepEqual(Object.keys(value),['error']);
      assert.equal(typeof value.error,'string');
    }
    if (path===close && status===200) {
      const cleared = response.headers.get('set-cookie') || '';
      assert.ok(cleared.startsWith(cookie.split('=')[0]+'=;') && /; Max-Age=0(?:;|$)/.test(cleared));
      assert.deepEqual(value,{ok:true});
    }
    if (response.headers.has('set-cookie')) {
      cookie = response.headers.get('set-cookie').split(';')[0];
      uid = value.user?.id;
    }
    return expected==='race'?{status,value}:value;
  }
  return {
    get:(path,status)=>request(path,undefined,status),
    post:request,
    copy:()=>client(url,cookie,uid)
  };
}

async function fixture(t,region='cn') {
  const dir = mkdtempSync(join(tmpdir(),'pose-account-'));
  const filename = join(dir,region+'.db');
  const instance = studioServer({region,filename});
  t.after(async()=>{
    await new Promise(resolve=>instance.server.close(resolve));
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  });
  const url = await instance.listen();
  const owner = {email:'owner@example.test',password:randomUUID()};
  await instance.auth.seedAdmin(owner.email,owner.password);
  const admin = client(url);
  await admin.post(login,owner);
  return {admin,owner,filename,guest:()=>client(url)};
}

function codeFrom(value) {
  assert.deepEqual(Object.keys(value),['code']);
  assert.ok(typeof value.code==='string' && /^CN-R(?:-[A-F0-9]{8}){4}$/.test(value.code));
  return value.code;
}

async function signedOut(...clients) {
  for (const reader of clients) {
    const state = await reader.get(me);
    assert.deepEqual(Object.keys(state).sort(),['region','user']);
    assert.ok(state.user===null);
    await reader.get('/api/projects',401);
  }
}

test('account operations require a matching live session and current password',async t=>{
  const {admin,owner,guest} = await fixture(t);
  const other = guest();
  await other.post(login,owner);
  const data = {password:owner.password,newPassword:randomUUID()};
  for (const path of [issue,change,signout]) {
    await guest().post(path,data,401);
    await admin.post(path,data,403,null);
    await admin.post(path,{...data,password:randomUUID()},403);
  }
  await admin.post(change,data,403,randomUUID());
  const security = (await admin.get(me)).security;
  assert.ok(security.recoveryIssuedAt===null);
  assert.equal(security.otherSessions,1);
  assert.ok((await admin.post(signout,{password:owner.password})).ok===true);
  await signedOut(other);
  assert.equal((await admin.get(me)).security.otherSessions,0);
  await admin.get('/api/admin');
});

test('recovery rotates codes, allows one concurrent winner and preserves private projects',async t=>{
  const {admin,guest} = await fixture(t);
  const creator = guest(), other = guest();
  const email = 'creator@example.test', password = randomUUID();
  const invite = await admin.post('/api/invites',{days:1});
  const {user} = await creator.post('/api/register',{email,password,code:invite.code});
  await other.post(login,{email,password});
  const payload = {base:'bboy-stand',pose:{},look:{},camera:{}};
  const {id} = await creator.post('/api/projects',{
    id:null,baseVersion:0,name:'起势',payload,cover:null,
    preview:{fps:30,frames:[Array(63).fill(0)]}
  });
  const old = codeFrom(await creator.post(issue,{password}));
  const code = codeFrom(await creator.post(issue,{password}));
  assert.ok(code!==old);
  const state = await other.get(me);
  assert.ok(Number.isSafeInteger(state.security.recoveryIssuedAt));
  assert.ok(!JSON.stringify(state).includes(code));
  const data = {email,code,newPassword:randomUUID()};
  const invalid = await guest().post(recover,{...data,code:old},400);
  const unknown = await guest().post(recover,{...data,email:'unknown@example.test'},400);
  assert.ok(invalid.error===unknown.error);
  await guest().post(recover,{...data,newPassword:'short'},400);
  await creator.get('/api/projects/'+id);

  const readers = [guest(),guest()];
  const passwords = [randomUUID(),randomUUID()];
  const results = await Promise.all(readers.map((reader,i)=>
    reader.post(recover,{email,code,newPassword:passwords[i]},'race')));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  const winner = results.findIndex(r=>r.status===200);
  const next = codeFrom(results[winner].value);
  assert.ok(next!==code);
  await signedOut(creator,other,...readers);
  await guest().post(recover,data,400);
  const fresh = guest();
  await fresh.post(login,{email,password},401);
  await fresh.post(login,{email,password:passwords[1-winner]},401);
  await fresh.post(login,{email,password:passwords[winner]});
  assert.equal((await fresh.get(me)).user.id,user.id);
  await fresh.get('/api/admin',403);
  await admin.get('/api/admin');
  await admin.get('/api/projects/'+id,404);
  assert.deepEqual((await fresh.get('/api/projects/'+id)).payload,payload);
  codeFrom(await guest().post(recover,{...data,code:' '+next.toLowerCase()+' '}));
  await signedOut(fresh);
});

test('password change revokes even the original cookie and preserves admin rights',async t=>{
  const {admin,owner,guest} = await fixture(t);
  const {email,password} = owner;
  const other = guest(), original = admin.copy();
  await other.post(login,owner);
  const old = codeFrom(await admin.post(issue,{password}));
  const newPassword = randomUUID();
  await admin.post(change,{password,newPassword:'short'},400);
  await admin.post(change,{password,newPassword:password},400);
  const code = codeFrom(await admin.post(change,{password,newPassword}));
  assert.ok(code!==old);
  await signedOut(admin,original,other);
  await guest().post(login,owner,401);
  await guest().post(recover,{email,code:old,newPassword:randomUUID()},400);
  await admin.post(login,{email,password:newPassword});
  await admin.get('/api/admin');
  const reset = randomUUID();
  codeFrom(await guest().post(recover,{email,code,newPassword:reset}));
  await signedOut(admin);
  await admin.post(login,{email,password:reset});
  await admin.get('/api/admin');
});

test('recovery cannot cross regions or restore a disabled account',async t=>{
  const cn = await fixture(t);
  const global = await fixture(t,'global');
  const code = codeFrom(await cn.admin.post(issue,{password:cn.owner.password}));
  const data = {email:cn.owner.email,code,newPassword:randomUUID()};
  await cn.admin.post(recover,data,409);
  await global.guest().post(recover,data,400);
  await global.guest().post(login,global.owner);
  const creator = cn.guest();
  const email = 'disabled@example.test', password = randomUUID();
  const invite = await cn.admin.post('/api/invites',{days:1});
  const {user} = await creator.post('/api/register',{email,password,code:invite.code});
  const ownCode = codeFrom(await creator.post(issue,{password}));
  const mismatch = await cn.guest().post(recover,{...data,email},400);
  await cn.admin.post('/api/access',{id:user.id,enabled:false});
  const disabled = await cn.guest().post(recover,{...data,email,code:ownCode},400);
  assert.ok(disabled.error===mismatch.error);
  await signedOut(creator);
  await cn.admin.post('/api/access',{id:user.id,enabled:true});
  await creator.post(login,{email,password});
  assert.ok((await creator.get(me)).security.recoveryIssuedAt===null);
  await cn.guest().post(recover,{...data,email,code:ownCode},400);
  const fresh = codeFrom(await creator.post(issue,{password}));
  codeFrom(await cn.guest().post(recover,{...data,email,code:fresh}));
});

async function invited({admin,guest},email='artist@example.test') {
  const member = guest(), credentials = {email,password:randomUUID()};
  const {code} = await admin.post('/api/invites',{days:1});
  const {user} = await member.post('/api/register',{...credentials,code});
  return {member,credentials,code,id:user.id};
}

test('only the signed-in invited user can confirm closure',async t=>{
  const site = await fixture(t);
  const {admin,owner,guest} = site;
  const {member,credentials,id} = await invited(site);
  const peer = await invited(site,'peer@example.test');
  await guest().get(closure,401);
  await guest().post(close,credentials,401,id);
  await admin.get(closure,403);
  await admin.post(close,owner,403);
  await member.post(close,credentials,403,null);
  await member.post(close,credentials,403,peer.id);
  await member.post(close,{...credentials,email:peer.credentials.email},400);
  await member.post(close,{...credentials,password:randomUUID()},403);
  assert.equal((await member.get(me)).user.id,id);
  await member.post(close,{...credentials,id:peer.id,userId:peer.id});
  await signedOut(member);
  assert.equal((await peer.member.get(me)).user.id,peer.id);
  await admin.get('/api/admin');
});

const draft = {
  id:null,baseVersion:0,name:'起势',cover:'data:image/jpeg;base64,/9j/AAAA',
  payload:{base:'bboy-stand',pose:{},look:{},camera:{}},
  preview:{fps:30,frames:[Array(63).fill(0)]}
};

test('closure rechecks new saves and preserves published and trashed projects',async t=>{
  const site = await fixture(t);
  const {member,credentials} = await invited(site);
  const editor = site.guest();
  await editor.post(login,credentials);
  await site.admin.post('/api/projects',draft);
  const empty = {active:0,trashed:0,published:0};
  assert.deepEqual(await member.get(closure),empty);
  const {id,version} = await editor.post('/api/projects',draft);
  const path = '/api/projects/'+id;
  await member.post(close,credentials,409);
  const work = await editor.post(path+'/publish',{version});
  const link = '/api/works/'+work.id;
  const visitor = site.guest();
  const before = await visitor.get(link);
  assert.deepEqual(await member.get(closure),{active:1,trashed:0,published:1});
  await member.post(close,credentials,409);
  assert.deepEqual(await visitor.get(link),before);
  await editor.post(path+'/delete',{version});
  assert.deepEqual(await member.get(closure),{active:0,trashed:1,published:0});
  const trash = await editor.get('/api/projects?trash=1');
  await member.post(close,credentials,409);
  assert.deepEqual(await editor.get('/api/projects?trash=1'),trash);
  await editor.post(path+'/purge',{version,trashId:trash.projects[0].trashId,password:credentials.password});
  assert.deepEqual(await member.get(closure),empty);
  await member.post(close,credentials);
  await signedOut(member,editor);
  assert.equal((await site.admin.get('/api/projects')).projects.length,1);
});

test('legacy animation hidden by the static editor still blocks closure',async t=>{
  const site = await fixture(t);
  const {member,credentials} = await invited(site);
  const {id} = await member.post('/api/projects',draft);
  const db = new DatabaseSync(site.filename);
  try {
    const preview = {...draft.preview,frames:[...draft.preview.frames,...draft.preview.frames]};
    db.prepare('UPDATE revisions SET preview=? WHERE project=?').run(JSON.stringify(preview),id);
  } finally { db.close(); }
  assert.equal((await member.get('/api/projects')).hiddenCount,1);
  assert.deepEqual(await member.get(closure),{active:1,trashed:0,published:0});
  await member.post(close,credentials,409);
  assert.equal((await member.get('/api/projects')).hiddenCount,1);
});

test('closure rolls back a failed delete, then revokes all sessions and retires credentials once',async t=>{
  const site = await fixture(t), global = await fixture(t,'global');
  const {member,credentials,id,code} = await invited(site);
  const overseas = await invited(global,credentials.email);
  const other = site.guest(), original = member.copy();
  await other.post(login,credentials);
  const recovery = codeFrom(await member.post(issue,{password:credentials.password}));
  const before = await member.get(me);
  const db = new DatabaseSync(site.filename);
  try {
    db.exec(`CREATE TRIGGER fail_close BEFORE DELETE ON users
      BEGIN SELECT RAISE(ABORT,'forced failure'); END`);
    await member.post(close,credentials,500);
    assert.deepEqual(await member.get(me),before);
    assert.equal((await other.get(me)).user.id,id);
    assert.ok(db.prepare('SELECT 1 FROM invites WHERE usedBy=?').get(id));
    db.exec('DROP TRIGGER fail_close');
    const results = await Promise.all([member,other].map(c=>c.post(close,credentials,'race')));
    assert.equal(results.filter(r=>r.status===200).length,1);
    assert.ok(results.some(r=>[401,403].includes(r.status)));
    assert.ok(!db.prepare('SELECT 1 FROM users WHERE id=?').get(id));
    assert.ok(!db.prepare('SELECT 1 FROM recovery_codes WHERE userId=?').get(id));
    assert.ok(!db.prepare('SELECT 1 FROM sessions WHERE userId=?').get(id));
  } finally { db.close(); }
  await original.post(close,credentials,401);
  await signedOut(member,other,original);
  await site.guest().post(login,credentials,401);
  await site.guest().post('/api/register',{...credentials,code},400);
  const replacement = await invited(site,credentials.email);
  assert.notEqual(replacement.id,id);
  await site.guest().post(recover,{email:credentials.email,code:recovery,newPassword:randomUUID()},400);
  assert.equal((await replacement.member.get(me)).user.id,replacement.id);
  assert.equal((await overseas.member.get(me)).user.id,overseas.id);
  await global.guest().post(login,overseas.credentials);
});

test('recovery, account management and sign-in use separate request budgets',async t=>{
  const {admin,guest} = await fixture(t);
  const reader = guest();
  for (let i=0;i<8;i++) await reader.post(recover,{},400);
  await guest().post(recover,{},429);
  for (let i=0;i<12;i++) await admin.post(i%2?issue:signout,{},403);
  await admin.post(change,{},429);
  // One successful owner login in fixture() counts towards the shared 18.
  for (let i=0;i<17;i++) await reader.post(i%2?login:'/api/register',{},400);
  await reader.post(login,{},429);
  await admin.get(me);
});

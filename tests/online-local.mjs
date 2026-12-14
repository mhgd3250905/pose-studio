// node tests/online-local.mjs — isolated scratch data and temporary loopback only.
import assert from 'node:assert/strict';
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { local } from '../online/local.mjs';
import { studioServer } from '../online/server.mjs';
import { attachAudit, auditPath, reviewSnapshot } from '../online/audit.mjs';
import { createIdentity } from '../online/identity.mjs';
import { createProjects } from '../online/projects.mjs';

const temp = mkdtempSync(join(tmpdir(), 'studio-local-'));
const dir = join(temp, 'isolated');
const filename = join(dir, 'cn.sqlite');
const run = (...args) => local(args, dir);
const close = app => new Promise(resolve => app.server.close(resolve));
const email = 'temporary@example.test', password = 'only-in-tests';

// Simulate a replacement host using only the copied files. Never serve the old pair.
async function replacementDrill({latest,prior,oldTrail,project,token,used}) {
  const target=mkdtempSync(join(temp,'replacement-'));
  const file=join(target,'cn.sqlite');
  const restore=()=>local(['restore','cn',latest],target);
  await assert.rejects(restore(),{code:'ENOENT'});
  copyFileSync(join(dir,latest),join(target,latest));
  await assert.rejects(restore(),/独立管理记录/);
  assert.ok(!existsSync(file));
  const broken=mkdtempSync(join(temp,'corrupt-'));
  copyFileSync(join(dir,latest),join(broken,latest));
  appendFileSync(auditPath(join(broken,'cn.sqlite')),'broken fixture');
  await assert.rejects(local(['restore','cn',latest],broken),{code:'ERR_SQLITE_ERROR'});
  assert.ok(!existsSync(join(broken,'cn.sqlite')));

  // An old pair can agree internally despite including a now-closed account
  // and withdrawn publication. Check this limitation offline, without restoring it.
  const stale=mkdtempSync(join(temp,'older-pair-'));
  copyFileSync(join(dir,prior),join(stale,prior));
  copyFileSync(oldTrail,auditPath(join(stale,'cn.sqlite')));
  assert.match(await local(['review','cn',prior],stale),/检查点一致/);
  const old=new DatabaseSync(join(stale,prior),{readOnly:true});
  try {
    assert.equal(old.prepare('SELECT count(*) n FROM works').get().n,1);
    assert.equal(old.prepare('SELECT count(*) n FROM users').get().n,2);
  } finally { old.close(); }

  copyFileSync(auditPath(filename),auditPath(file));
  await restore();
  const app=studioServer({region:'cn',filename:file});
  try {
    const url=await app.listen();
    assert.equal(app.auth.session(token),null);
    const account=await app.auth.login({email,password});
    const headers={Cookie:'studio_cn='+account.token};
    const get=async path=>{
      const response=await fetch(url+'/api/'+path,{headers});
      assert.equal(response.status,200);
      return response.json();
    };
    const {users,usage}=await get('admin');
    assert.equal(usage.public+usage.private,used);
    assert.equal(users.length,1);
    assert.deepEqual((await (await fetch(url+'/api/gallery')).json()).works,[]);
    const saved=await get('projects/'+project);
    assert.equal(saved.name,'private sample');
    assert.equal(saved.version,1);
    assert.equal(saved.payload.base,'bboy-stand');
  } finally { await close(app); }
  console.log('Replacement directory recovered. A matched old pair cannot prove freshness.');
}

async function managementRecovery() {
  const options={filename,region:'cn'};
  const companion=auditPath(filename);
  const app=studioServer(options);
  const oldTrail=join(temp,'before-withdrawal.sqlite');
  let prior, latest, used, entry, project, token;
  try {
    const url=await app.listen();
    const account=await app.auth.login({email,password});
    token=account.token;
    const admin=account.user;
    const invite=app.auth.invite(admin,1);
    const artist=await app.auth.register({email:'former@example.test',password,code:invite.code});
    const post=async (path,data)=>{
      const response=await fetch(url+'/api/'+path,{method:'POST',headers:{
        Origin:url,'Content-Type':'application/json','X-Studio-User':admin.id,Cookie:'studio_cn='+account.token
      },body:JSON.stringify(data)});
      assert.equal(response.status,200);
      return response.json();
    };
    const {id,version}=await post('projects',{id:null,baseVersion:0,name:'private sample',
      payload:{base:'bboy-stand',pose:{},look:{},camera:{}},cover:'data:image/jpeg;base64,/9j/AA==',
      preview:{fps:30,frames:[Array(63).fill(0)]}});
    const base='projects/'+id;
    project=id;
    await post(base+'/publish',{version});
    prior=await run('backup','cn');
    assert.match(await run('review','cn',prior),/一致/);
    const trail=new DatabaseSync(companion);
    try {
      await backup(trail,oldTrail);
      // A failed event insertion must roll back both the account mutation and checkpoint.
      trail.exec("CREATE TRIGGER reject_event BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'fixture'); END");
      await assert.rejects(app.auth.closeAccount(artist.token,{email:artist.user.email,password}),{status:500});
      assert.equal(app.auth.session(artist.token).id,artist.user.id);
      assert.match(await run('review','cn',prior),/一致/);
      trail.exec('DROP TRIGGER reject_event');
      await app.auth.closeAccount(artist.token,{email:artist.user.email,password});
      await post(base+'/unpublish',{version});
      const diff=await run('review','cn',prior);
      assert.match(diff,/落后 2/);
      assert.match(diff,/注销账号 1/);
      assert.match(diff,/撤回作品 1/);
      assert.ok(!diff.includes(artist.user.email) && !diff.includes(id));
      trail.exec('UPDATE events SET at=0');
      assert.match(await run('review','cn',prior),/已超出记录范围 2/);
      latest=await run('backup','cn');
      await (await fetch(url+'/api/gallery')).text();
      const me=await fetch(url+'/api/me');
      assert.equal(me.status,200);
      entry=(await me.arrayBuffer()).byteLength;
      assert.equal(trail.prepare('SELECT sum(entry) AS n FROM traffic').get().n,entry);
      used=trail.prepare('SELECT sum(public+private) AS n FROM traffic').get().n;
      assert.ok(used>0);
    } finally { trail.close(); }
  } finally { await close(app); }
  await replacementDrill({latest,prior,oldTrail,project,token,used});
  renameSync(filename,join(dir,'after-changes.sqlite'));
  await assert.rejects(run('restore','cn',prior),/落后/);
  assert.ok(!existsSync(filename));
  const parked=join(dir,'parked.sqlite');
  renameSync(companion,parked);
  await assert.rejects(run('restore','cn',latest),/独立管理记录/);
  assert.ok(!existsSync(filename));
  const other=studioServer(options);
  await close(other);
  await assert.rejects(run('review','cn',latest),/来源不匹配/);
  renameSync(filename,join(dir,'other.sqlite'));
  renameSync(companion,join(dir,'other-trail.sqlite'));
  renameSync(parked,companion);
  // Even a manually substituted stale primary cannot be served.
  const source=join(dir,prior);
  renameSync(source,filename);
  assert.throws(()=>studioServer(options),/检查点不一致/);
  renameSync(filename,source);
  await run('restore','cn',latest);
  const limited=studioServer({...options,entryBytes:entry});
  try {
    const url=await limited.listen();
    assert.equal((await fetch(url+'/api/me')).status,503);
  } finally { await close(limited); }
  const restored=studioServer({...options,totalBytes:used});
  try {
    const url=await restored.listen();
    assert.equal((await fetch(url+'/api/gallery')).status,503);
    const {user}=await restored.auth.login({email,password});
    assert.equal(restored.auth.overview(user).users.length,1);
    const check=new DatabaseSync(filename,{readOnly:true});
    try { assert.equal(check.prepare('SELECT count(*) AS n FROM works').get().n,0); }
    finally { check.close(); }
  } finally { await close(restored); }
}

async function upgradeExistingDatabase() {
  const old=join(dir,'global.sqlite');
  const legacy=new DatabaseSync(old);
  try {
    const auth=createIdentity(legacy,'global');
    createProjects(legacy);
    await auth.seedAdmin(email,password);
    legacy.exec("CREATE TABLE usage(month TEXT PRIMARY KEY,public INTEGER,private INTEGER); INSERT INTO usage VALUES('2026-12',123,456)");
    assert.throws(()=>reviewSnapshot(legacy,old,'global'),/旧备份缺少管理检查点/);
  } finally { legacy.close(); }
  const upgraded=studioServer({filename:old,region:'global'});
  try {
    assert.ok((await upgraded.auth.login({email,password})).user.admin);
    const db=new DatabaseSync(auditPath(old),{readOnly:true});
    try {
      const row=db.prepare('SELECT * FROM traffic').get();
      assert.deepEqual({...row},{month:'2026-12',public:123,private:456,entry:0});
    }
    finally { db.close(); }
  } finally { await close(upgraded); }
  // Older companion files hold newer totals than the original main.usage table.
  const trail=new DatabaseSync(auditPath(old));
  try {
    trail.exec('ALTER TABLE traffic DROP COLUMN entry; UPDATE traffic SET private=789');
  } finally { trail.close(); }
  const reopened=studioServer({filename:old,region:'global'});
  try {
    const db=new DatabaseSync(auditPath(old),{readOnly:true});
    try {
      const row=db.prepare('SELECT * FROM traffic').get();
      assert.deepEqual({...row},{month:'2026-12',public:123,private:789,entry:0});
    } finally { db.close(); }
  } finally { await close(reopened); }
}

function retentionLimit() {
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE usage(month TEXT, public INTEGER, private INTEGER)');
    const audit=attachAudit(db,':memory:','cn');
    db.exec(`BEGIN IMMEDIATE;
      UPDATE main.audit_head SET seq=10000;
      UPDATE trail.audit_head SET seq=10000;
      WITH RECURSIVE entries(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM entries WHERE i<10000)
      INSERT INTO trail.events SELECT i,${Date.now()},'workPublished','a','b' FROM entries;`);
    audit.record('workWithdrawn','creator','work');
    db.exec('COMMIT');
    const row=db.prepare('SELECT min(id) first, count(*) n FROM trail.events').get();
    assert.equal(row.first,2);
    assert.equal(row.n,10000);
    assert.equal(audit.page(null).events[0].id,10001);
  } finally { db.close(); }
}
try {
  await assert.rejects(run('start', 'cn'), /尚未初始化/);
  await assert.rejects(run('restore', 'cn', '../cn.sqlite'), /备份文件名/);
  if (!process.stdin.isTTY) await assert.rejects(run('init', 'cn'), /交互终端/);
  assert.ok(!existsSync(dir));
  await assert.rejects(run('restore', 'cn', 'cn-' + 'a'.repeat(36) + '-' + '0'.repeat(64) + '.sqlite'),
    { code: 'ENOENT' });
  const original = studioServer({ filename, region: 'cn' });
  let token, first, second, code;
  try {
    const admin = await original.auth.seedAdmin(email, password);
    await assert.rejects(run('start-guarded','cn'),/流量基线/);
    token = (await original.auth.login({ email, password })).token;
    ({code} = await original.auth.manage(token,'recovery',{password}));
    original.auth.invite(admin, 3);
    first = await run('backup', 'cn');
    second = await run('backup', 'cn');
    assert.notEqual(first, second);
    assert.deepEqual(original.auth.session(token), admin);
    assert.ok(original.auth.security(token).recoveryIssuedAt);
    const copy = new DatabaseSync(join(dir, first), { readOnly: true });
    try {
      assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n, 0);
      assert.equal(copy.prepare('SELECT count(*) n FROM recovery_codes').get().n, 0);
    }
    finally { copy.close(); }
    await assert.rejects(run('restore', 'cn', first), /拒绝覆盖/);
    await assert.rejects(run('restore', 'global', first), /区域不匹配/);
    assert.ok(!existsSync(join(dir, 'global.sqlite')));
  } finally { await close(original); }
  renameSync(filename, join(dir, 'old.sqlite'));
  appendFileSync(join(dir, second), 'damage');
  await assert.rejects(run('restore', 'cn', second), /摘要校验失败/);
  assert.ok(!existsSync(filename));
  await run('restore', 'cn', first);
  const restored = studioServer({ filename, region: 'cn' });
  try {
    assert.equal(restored.auth.session(token), null);
    await assert.rejects(restored.auth.recover({email,code,newPassword:'after-restore-test'}),{status:400});
    const account = await restored.auth.login({ email, password });
    assert.equal(restored.auth.security(account.token).recoveryIssuedAt,null);
    assert.equal(restored.auth.overview(account.user).invites.length, 1);
    const before = readFileSync(filename);
    await assert.rejects(run('restore', 'cn', first), /拒绝覆盖/);
    assert.deepEqual(readFileSync(filename), before);
  } finally { await close(restored); }
  // Reproduce an older database without recovery codes or trash entry identifiers.
  const legacy = new DatabaseSync(filename);
  try { legacy.exec('DROP TABLE recovery_codes; DROP TABLE trash_entries'); }
  finally { legacy.close(); }
  const older = await run('backup','cn');
  renameSync(filename, join(dir,'pre-recovery.sqlite'));
  await run('restore','cn',older);
  const upgraded = studioServer({filename,region:'cn'});
  try {
    const account = await upgraded.auth.login({email,password});
    assert.equal(upgraded.auth.overview(account.user).invites.length,1);
    assert.equal(upgraded.auth.security(account.token).recoveryIssuedAt,null);
    await upgraded.auth.manage(account.token,'recovery',{password});
    assert.ok(upgraded.auth.security(account.token).recoveryIssuedAt);
  } finally { await close(upgraded); }
  await managementRecovery();
  await upgradeExistingDatabase();
  retentionLimit();
  console.log('Backup, rollback, stale restore rejection, usage retention and upgrade passed');
} finally {
  rmSync(temp, { recursive: true, force: true });
}

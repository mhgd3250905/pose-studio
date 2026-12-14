// node tests/online-identity.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createIdentity } from '../online/identity.mjs';

const dir = mkdtempSync(join(tmpdir(), 'studio-identity-'));
const file = join(dir, 'cn.sqlite');
const password = 'abcdefghijkl';
const owner = 'owner@example.test';
let db = new DatabaseSync(file);
const globalDb = new DatabaseSync(join(dir, 'global.sqlite'));
try {
  const cn = createIdentity(db, 'cn');
  const other = createIdentity(globalDb, 'global');
  assert.throws(() => createIdentity(db, 'global'), { status: 409 });
  const admin = await cn.seedAdmin(' OWNER@Example.test ', password);
  assert.deepEqual(admin, { id: admin.id, email: owner, admin: true, enabled: true });
  await assert.rejects(cn.seedAdmin('second@example.test', password), { status: 409 });
  const ownerLogin = await cn.login({ email: owner, password });
  assert.deepEqual(cn.session(ownerLogin.token), admin);
  assert.equal(other.session(ownerLogin.token), null);
  assert.throws(() => other.overview(admin), { status: 403 });
  assert.throws(() => cn.invite(admin, 0), { status: 400 });
  assert.throws(() => cn.setAccess(admin, admin.id, false), { status: 403 });
  const invitation = cn.invite(admin, 7);
  const input = { email: 'creator@example.test', password, code: invitation.code };
  await assert.rejects(other.register(input), { status: 400 });
  for (const bad of ['a'.repeat(11), '😀'.repeat(129), null])
    await assert.rejects(cn.register({ ...input, password: bad }), { status: 400 });
  await assert.rejects(cn.register({ ...input, email: owner.toUpperCase() }), { status: 409 });

  // A failure after consuming the invite must roll back the whole registration.
  db.exec(`CREATE TEMP TRIGGER fail_session BEFORE INSERT ON sessions BEGIN
    SELECT RAISE(ABORT,'test insert failure'); END`);
  await assert.rejects(cn.register(input), error =>
    error.status === 500 && error.cause.message.includes('test insert failure'));
  db.exec('DROP TRIGGER fail_session');
  assert.equal(cn.overview(admin).users.length, 1);
  assert.equal(cn.overview(admin).invites[0].usedBy, null);

  const race = await Promise.allSettled([
    cn.register(input), cn.register({ ...input, email: 'other@example.test' }),
    cn.login({ email: owner, password }),
  ]);
  assert.equal(race[2].reason.status, 429);
  assert.equal(race.slice(0, 2).find(r => r.status === 'rejected').reason.status, 400);
  const { user, token } = race.find(r => r.status === 'fulfilled').value;
  const { users, invites } = cn.overview(admin);
  assert.deepEqual(users, [admin, user]);
  assert.deepEqual(invites, [{ id: invitation.id, expiresAt: invites[0].expiresAt, usedBy: user.email, revoked: false }]);
  assert.equal(user.admin, false);
  assert.equal(user.enabled, true);
  await assert.rejects(cn.register(input), { status: 400 });
  assert.throws(() => cn.overview({ ...user, admin: true }), { status: 403 });
  assert.throws(() => cn.setAccess(user, user.id, true), { status: 403 });
  assert.throws(() => cn.invite(user, 1), { status: 403 });
  assert.throws(() => cn.revokeInvite(user, invitation.id), { status: 403 });
  for (const name of ['users', 'invites', 'sessions']) {
    const rows = JSON.stringify(db.prepare('SELECT * FROM ' + name).all());
    for (const secret of [password, token, invitation.code]) assert.ok(!rows.includes(secret));
  }

  const revoked = cn.invite(admin, 1);
  const pending = cn.register({ ...input, email: 'pending@example.test', code: revoked.code });
  cn.revokeInvite(admin, revoked.id);
  await assert.rejects(pending, { status: 400 });
  assert.equal(cn.overview(admin).invites[0].revoked, true);
  assert.equal(cn.overview(admin).users.length, 2);
  const expired = cn.invite(admin, 1);
  db.prepare('UPDATE invites SET expiresAt=? WHERE id=?').run(Date.now(), expired.id);
  await assert.rejects(cn.register({ ...input, code: expired.code }), { status: 400 });
  db.close();
  db = new DatabaseSync(file);
  const restarted = createIdentity(db, 'cn');
  assert.deepEqual(restarted.session(token), user);
  assert.equal(restarted.session(null), null);
  assert.equal(restarted.overview(admin).invites.length, 3);
  const login = () => restarted.login({ email: user.email, password });
  await assert.rejects(restarted.login({ email: user.email, password: password + '!' }), { status: 401 });
  const second = await login();
  const pendingLogin = login();
  restarted.setAccess(admin, user.id, false);
  await assert.rejects(pendingLogin, { status: 403 });
  await assert.rejects(login(), { status: 403 });
  restarted.setAccess(admin, user.id, true);
  assert.equal(restarted.session(token), null);
  assert.equal(restarted.session(second.token), null);
  const before = Date.now();
  const fresh = await login();
  const { expiresAt } = db.prepare('SELECT expiresAt FROM sessions WHERE userId=?').get(user.id);
  const start = expiresAt - 7 * 86400000;
  assert.ok(start >= before && start <= Date.now());
  const {code} = await restarted.manage(fresh.token,'recovery',{password});
  const record = () => db.prepare('SELECT * FROM recovery_codes WHERE userId=?').get(user.id);
  assert.ok(!JSON.stringify(record()).includes(code));
  const savedDigest = record().digest;
  db.exec(`CREATE TEMP TRIGGER fail_rotate BEFORE UPDATE ON recovery_codes BEGIN
    SELECT RAISE(ABORT,'test rotation failure'); END`);
  await assert.rejects(restarted.recover({email:user.email,code,newPassword:password+'!'}),{status:500});
  db.exec('DROP TRIGGER fail_rotate');
  assert.ok(record().digest === savedDigest);
  assert.deepEqual(restarted.session(fresh.token),user);
  restarted.logout((await login()).token);
  const aborted = restarted.manage(fresh.token,'recovery',{password});
  const purge = restarted.withPassword(fresh.token,password,()=>assert.fail('logged-out mutation'));
  restarted.logout(fresh.token);
  await Promise.all([assert.rejects(aborted,{status:403}),assert.rejects(purge,{status:403})]);
  assert.ok(record().digest === savedDigest);
  assert.equal(restarted.session(fresh.token), null);
  // Simulate a password replacement while an old login is deriving its key.
  const staleLogin = login();
  db.prepare('UPDATE users SET passwordKey=zeroblob(32) WHERE id=?').run(user.id);
  await assert.rejects(staleLogin,{status:401});
  assert.equal(db.prepare('SELECT count(*) n FROM sessions WHERE userId=?').get(user.id).n,0);
  db.exec('UPDATE sessions SET expiresAt=0');
  assert.equal(restarted.session(ownerLogin.token), null);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  console.log('Online identity checks passed');
} finally {
  if (db.isOpen) db.close();
  globalDb.close();
  rmSync(dir, { recursive: true, force: true });
}

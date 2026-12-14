import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const DAY = 86_400_000;
const derive = promisify(scrypt);
const digest = secret => createHash('sha256').update(secret).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
const user = row => ({ id: row.id, email: row.email, admin: !!row.admin, enabled: !!row.enabled });

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function credentials(email, password) {
  const name = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const [local, domain = '', ...extra] = name.split('@');
  if (name.length > 254 || extra.length || local.length > 64 ||
      !/^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*$/.test(local) ||
      !domain.includes('.') || !domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)))
    fail(400, '请输入有效的邮箱地址');
  if (typeof password !== 'string' || !password.isWellFormed() || !/^.{12,128}$/su.test(password))
    fail(400, '密码长度须为 12 至 128 个字符');
  return name;
}

// Bound memory across both regions. Each scrypt operation needs about 128 MiB.
let running = 0;
async function passwordKey(password, salt) {
  if (running >= 2) fail(429, '账号请求较多，请稍后重试');
  running++;
  try {
    return await derive(password, salt, 32, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 ** 2 });
  } finally {
    running--;
  }
}

export function createIdentity(db, region, recordEvent = () => {}) {
  if (region !== 'cn' && region !== 'global') fail(400, '未知的账号区域');
  db.exec(`CREATE TABLE IF NOT EXISTS identity_region (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1), region TEXT NOT NULL
  ) STRICT`);
  db.prepare('INSERT OR IGNORE INTO identity_region VALUES (1, ?)').run(region);
  if (db.prepare('SELECT region FROM identity_region').get().region !== region)
    fail(409, '账号数据库与服务区域不匹配');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, admin INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1, salt BLOB NOT NULL, passwordKey BLOB NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS invites (
      id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, expiresAt INTEGER NOT NULL,
      usedBy TEXT REFERENCES users(id), revoked INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expiresAt INTEGER NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(userId);
    CREATE INDEX IF NOT EXISTS sessions_by_expiry ON sessions(expiresAt);
    CREATE TABLE IF NOT EXISTS recovery_codes (
      userId TEXT PRIMARY KEY REFERENCES users(id), digest TEXT NOT NULL UNIQUE, issuedAt INTEGER NOT NULL
    ) STRICT;
  `);

  // No async work while holding a write lock. Recheck eligibility after scrypt.
  function transaction(write) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = write();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      if (error.status) throw error;
      throw Object.assign(new Error('账号保存失败，请稍后重试', { cause: error }), { status: 500 });
    }
  }

  function requireAdmin(actor) {
    if (typeof actor?.id !== 'string' ||
        !db.prepare('SELECT 1 FROM users WHERE id=? AND admin=1 AND enabled=1').get(actor.id))
      fail(403, '仅站主可以执行此操作');
  }

  function addUser(email, salt, key, admin) {
    const id = randomUUID();
    const result = db.prepare(`INSERT INTO users(id,email,admin,salt,passwordKey)
      VALUES (?,?,?,?,?) ON CONFLICT(email) DO NOTHING`).run(id, email, Number(admin), salt, key);
    if (!result.changes) fail(409, '该邮箱已注册');
    return { id, email, admin, enabled: true };
  }

  function issue(account) {
    const token = secret();
    const now = Date.now();
    db.prepare('DELETE FROM sessions WHERE expiresAt<=?').run(now);
    db.prepare('INSERT INTO sessions(digest,userId,expiresAt) VALUES (?,?,?)')
      .run(digest(token), account.id, now + 7 * DAY);
    return { user: account, token };
  }

  async function seedAdmin(email, password) {
    const name = credentials(email, password);
    const salt = randomBytes(16);
    const key = await passwordKey(password, salt);
    return transaction(() => {
      if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) fail(409, '账号库已初始化');
      return addUser(name, salt, key, true);
    });
  }

  async function register(input) {
    const { email, password, code } = input ?? {};
    const name = credentials(email, password);
    const invalid = () => fail(400, '邀请码无效、已过期或已使用');
    if (typeof code !== 'string' || !code.startsWith(region + '.') || code.length !== region.length + 44)
      invalid();
    const hash = digest(code);
    const eligible = 'digest=? AND revoked=0 AND usedBy IS NULL AND expiresAt>?';
    if (!db.prepare('SELECT 1 FROM invites WHERE ' + eligible).get(hash, Date.now())) invalid();
    const salt = randomBytes(16);
    const key = await passwordKey(password, salt);
    return transaction(() => {
      const account = addUser(name, salt, key, false);
      if (!db.prepare('UPDATE invites SET usedBy=? WHERE ' + eligible).run(account.id, hash, Date.now()).changes)
        invalid();
      const session = issue(account);
      recordEvent('accountCreated', account.id, account.id);
      return session;
    });
  }

  async function login(input, ownerOnly=false) {
    const { email, password } = input ?? {};
    const name = credentials(email, password);
    const row = db.prepare('SELECT * FROM users WHERE email=?').get(name);
    const key = await passwordKey(password, row?.salt ?? randomBytes(16));
    if (!row || !timingSafeEqual(key, row.passwordKey) || (ownerOnly && !row.admin)) fail(401, '邮箱或密码错误');
    return transaction(() => {
      // A concurrent password reset may have completed during scrypt.
      const current = db.prepare('SELECT * FROM users WHERE id=?').get(row.id);
      if (!current?.enabled) fail(403, '该账号已停用');
      if (ownerOnly && !current.admin) fail(401, '邮箱或密码错误');
      if (!timingSafeEqual(key, current.passwordKey)) fail(401, '邮箱或密码错误');
      return issue(user(current));
    });
  }

  function session(token) {
    if (typeof token !== 'string' || token.length !== 43) return null;
    const row = db.prepare(`SELECT id,email,admin,enabled FROM users JOIN sessions ON users.id=userId
      WHERE digest=? AND expiresAt>? AND enabled=1`).get(digest(token), Date.now());
    return row ? user(row) : null;
  }

  function logout(token) {
    if (typeof token === 'string' && token.length === 43)
      db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token));
  }

  function security(token) {
    const actor = session(token);
    if (!actor) fail(401, '请重新登录');
    const recovery = db.prepare('SELECT issuedAt FROM recovery_codes WHERE userId=?').get(actor.id);
    const other = db.prepare('SELECT count(*) n FROM sessions WHERE userId=? AND digest<>? AND expiresAt>?')
      .get(actor.id, digest(token), Date.now());
    return { recoveryIssuedAt: recovery?.issuedAt ?? null, otherSessions: other.n };
  }

  // These writes run inside the same transaction as the final credential check.
  function rotateCode(id) {
    const groups = randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g);
    const code = region.toUpperCase() + '-R-' + groups.join('-');
    db.prepare(`INSERT INTO recovery_codes(userId,digest,issuedAt) VALUES (?,?,?)
      ON CONFLICT(userId) DO UPDATE SET digest=excluded.digest,issuedAt=excluded.issuedAt`)
      .run(id, digest(code), Date.now());
    return { code };
  }

  function replacePassword(id, salt, key, event) {
    db.prepare('UPDATE users SET salt=?,passwordKey=? WHERE id=?').run(salt,key,id);
    db.prepare('DELETE FROM sessions WHERE userId=?').run(id);
    const recovery = rotateCode(id);
    recordEvent(event, id, id);
    return recovery;
  }

  const denied = () => fail(403, '当前密码错误或登录已失效');
  async function verifyPassword(actor, password) {
    if (typeof password !== 'string' || !password.isWellFormed() || !/^.{12,128}$/su.test(password)) denied();
    const row = db.prepare('SELECT salt,passwordKey FROM users WHERE id=?').get(actor.id);
    const verified = await passwordKey(password, row.salt);
    if (!timingSafeEqual(verified, row.passwordKey)) denied();
  }

  // Invoke the synchronous mutation only after rechecking the live session under the write lock.
  async function withPassword(token, password, mutate) {
    const actor = session(token);
    if (!actor) fail(401, '请重新登录');
    await verifyPassword(actor, password);
    return transaction(() => {
      if (session(token)?.id !== actor.id) denied();
      return mutate(actor);
    });
  }

  function closure(actor) {
    if (actor.admin) fail(403, '站主账号不能注销');
    // Include hidden and legacy projects. The static studio list is deliberately filtered.
    return db.prepare(`SELECT count(*) FILTER (WHERE p.trashed=0) AS active,
      count(*) FILTER (WHERE p.trashed<>0) AS trashed, count(w.id) AS published
      FROM projects p LEFT JOIN works w ON w.project=p.id WHERE p.owner=?`).get(actor.id);
  }

  function closeAccount(token, {email,password}) {
    return withPassword(token,password,actor => {
      const {active,trashed,published} = closure(actor);
      if (typeof email !== 'string' || email.trim().toLowerCase() !== actor.email)
        fail(400, '请输入当前账号的登录邮箱');
      if (active || trashed || published) fail(409, '仍有工程，请先检查工作室和回收站');
      // A consumed invitation must never become redeemable when its user is removed.
      db.prepare('UPDATE invites SET revoked=1,usedBy=NULL WHERE usedBy=?').run(actor.id);
      db.prepare('DELETE FROM sessions WHERE userId=?').run(actor.id);
      db.prepare('DELETE FROM recovery_codes WHERE userId=?').run(actor.id);
      if (!db.prepare('DELETE FROM users WHERE id=? AND admin=0').run(actor.id).changes)
        fail(409, '账号状态已变化，请重新登录');
      recordEvent('accountClosed', actor.id, actor.id);
      return {ok:true};
    });
  }

  async function manage(token, action, { password, newPassword }) {
    const actor = session(token);
    if (!actor) fail(401, '请重新登录');
    if (action === 'password') {
      credentials(actor.email, newPassword);
      if (newPassword === password) fail(400, '新密码不能与当前密码相同');
    }
    await verifyPassword(actor, password);
    const salt = action === 'password' ? randomBytes(16) : null;
    const key = salt && await passwordKey(newPassword, salt);
    return transaction(() => {
      if (session(token)?.id !== actor.id) denied();
      if (action === 'recovery') return rotateCode(actor.id);
      if (action === 'password') return replacePassword(actor.id, salt, key, 'passwordChanged');
      if (action !== 'signout-others') fail(400, '账号操作无效');
      db.prepare('DELETE FROM sessions WHERE userId=? AND digest<>?').run(actor.id,digest(token));
      return { ok:true };
    });
  }

  async function recover({ email, code, newPassword }) {
    const name = credentials(email, newPassword);
    const invalid = () => fail(400, '邮箱或恢复码无效，请检查账号所属区域');
    if (typeof code !== 'string') invalid();
    // Look up the random secret, never reveal whether a login name exists.
    const hash = digest(code.trim().toUpperCase());
    const eligible = db.prepare(`SELECT u.id FROM recovery_codes r JOIN users u ON u.id=r.userId
      WHERE r.digest=? AND u.email=? AND u.enabled=1`);
    const actor = eligible.get(hash,name);
    if (!actor) invalid();
    const salt = randomBytes(16);
    const key = await passwordKey(newPassword, salt);
    return transaction(() => {
      if (eligible.get(hash,name)?.id !== actor.id) invalid();
      return replacePassword(actor.id, salt, key, 'passwordReset');
    });
  }

  function invite(actor, days) {
    requireAdmin(actor);
    if (!Number.isInteger(days) || days < 1 || days > 30) fail(400, '有效期须为 1 至 30 天的整数');
    const code = region + '.' + secret();
    const id = randomUUID();
    return transaction(() => {
      db.prepare('INSERT INTO invites(id,digest,expiresAt) VALUES (?,?,?)')
        .run(id, digest(code), Date.now() + days * DAY);
      recordEvent('inviteCreated', actor.id, id);
      return { code, id };
    });
  }

  function revokeInvite(actor, id) {
    requireAdmin(actor);
    transaction(() => {
      const row = typeof id === 'string' && db.prepare('SELECT revoked FROM invites WHERE id=? AND usedBy IS NULL').get(id);
      if (!row) fail(404, '邀请码不存在或已使用');
      if (row.revoked) return;
      db.prepare('UPDATE invites SET revoked=1 WHERE id=?').run(id);
      recordEvent('inviteRevoked', actor.id, id);
    });
  }

  function setAccess(actor, id, enabled) {
    requireAdmin(actor);
    if (typeof enabled !== 'boolean' || typeof id !== 'string') fail(400, '账号或权限参数错误');
    if (actor.id === id) fail(403, '不能变更站主权限');
    transaction(() => {
      const row = db.prepare('SELECT enabled FROM users WHERE id=? AND admin=0').get(id);
      if (!row) fail(404, '创作者账号不存在');
      if (row.enabled === Number(enabled)) return;
      db.prepare('UPDATE users SET enabled=? WHERE id=?').run(Number(enabled), id);
      if (!enabled) {
        db.prepare('DELETE FROM sessions WHERE userId=?').run(id);
        db.prepare('DELETE FROM recovery_codes WHERE userId=?').run(id);
      }
      recordEvent(enabled ? 'accountEnabled' : 'accountDisabled', actor.id, id);
    });
  }

  function overview(actor) {
    requireAdmin(actor);
    const users = db.prepare('SELECT id,email,admin,enabled FROM users ORDER BY rowid').all().map(user);
    const invites = db.prepare(`SELECT i.id,i.expiresAt,u.email AS usedBy,i.revoked
      FROM invites i LEFT JOIN users u ON i.usedBy=u.id ORDER BY i.rowid DESC`).all()
      .map(row => ({ ...row, revoked: !!row.revoked }));
    return { users, invites };
  }

  return { seedAdmin, register, login, session, logout, security, manage, recover, withPassword,
    invite, revokeInvite, setAccess, overview, closure, closeAccount };
}

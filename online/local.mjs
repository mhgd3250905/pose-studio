import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants, copyFileSync, createReadStream, existsSync, linkSync, lstatSync,
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { backup, DatabaseSync } from 'node:sqlite';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { studioServer } from './server.mjs';
import { hostGuard } from './traffic.mjs';
import { auditPath, reviewSnapshot } from './audit.mjs';

import { regions } from './regions.mjs';
import { requireCnIsolation } from './isolation.mjs';

const root = fileURLToPath(new URL('../out/studio-online', import.meta.url));

function privateDirectory(dir) {
  const created = mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!lstatSync(dir).isDirectory()) throw Error('数据目录不能是链接');
  if (created) restrictWindowsAccess(dir);
}

function restrictWindowsAccess(dir) {
  if (process.platform === 'win32') {
    const options = { encoding: 'utf8', windowsHide: true };
    const sid = execFileSync('whoami.exe', ['/user','/fo','csv','/nh'], options).match(/S-1-[\d-]+/)?.[0];
    if (!sid) throw Error('无法确认本机用户');
    execFileSync('icacls.exe', [dir, '/inheritance:r', '/grant:r', '*' + sid + ':(OI)(CI)F'], options);
  }
}

function fresh(file) {
  for (const suffix of ['', '-wal', '-shm', '-journal'])
    if (lstatSync(file + suffix, { throwIfNoEntry: false })) throw Error('目标库或辅助文件已存在，拒绝覆盖');
}

// Older snapshots predate recovery codes and are still valid.
const hasRecovery = db => db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='recovery_codes'").get();
function verify(db, region, snapshot) {
  db.exec('PRAGMA trusted_schema=OFF');
  if (db.prepare('SELECT region FROM identity_region WHERE singleton=1').get()?.region !== region)
    throw Error('数据库区域不匹配');
  if (db.prepare('SELECT count(*) n FROM users WHERE admin=1 AND enabled=1').get().n !== 1)
    throw Error('缺少有效站主');
  if (!snapshot) return;
  if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get() || db.prepare('SELECT 1 FROM sessions LIMIT 1').get() ||
      (hasRecovery(db) && db.prepare('SELECT 1 FROM recovery_codes LIMIT 1').get()))
    throw Error('数据库完整性或会话校验失败');
  for (const table of ['invites', 'projects', 'revisions', 'works', 'usage'])
    db.prepare('SELECT 1 FROM ' + table + ' LIMIT 1').get();
}

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function initialize(file, region) {
  const silent = new Writable({ write(chunk, encoding, done) { done(); } });
  const input = createInterface({ input: process.stdin, output: silent, terminal: true, historySize: 0 });
  const cancel = new AbortController();
  input.once('SIGINT', () => cancel.abort());
  input.once('close', () => cancel.abort());
  async function ask(label) {
    process.stdout.write(label + '（输入不显示） ');
    const result = await input.question('', { signal: cancel.signal });
    process.stdout.write('\n');
    return result;
  }
  try {
    const email = await ask('站主邮箱');
    const password = await ask('密码，12 至 128 个字符');
    if (password !== await ask('再次输入密码')) throw Error('两次密码不一致');
    const app = studioServer({ filename: file, region });
    try {
      await app.auth.seedAdmin(email, password);
    } finally {
      await new Promise(resolve => app.server.close(resolve));
    }
  } finally {
    input.close();
  }
}

export async function local(args, dir = root) {
  const [command, region, name] = args;
  const fromBackup = command === 'restore' || command === 'review';
  const cnTunnel=command==='start-cn-tunnel';
  const pilot=command==='start-cn-pilot' || cnTunnel;
  if ((pilot && region!=='cn') || (!pilot && !['init','start','start-guarded','start-proxy','backup','review','restore'].includes(command)) || !Object.hasOwn(regions, region) ||
      args.length !== (fromBackup ? 3 : 2))
    throw Error('用法 node online/local.mjs <init|start|start-guarded|start-proxy|backup|review|restore> <cn|global> [备份名]');
  const filename = join(dir, region + '.sqlite');
  if (command === 'init' || command === 'restore') fresh(filename);
  else if (!fromBackup && !existsSync(filename)) throw Error('尚未初始化，请运行 node online/local.mjs init ' + region);
  if (command === 'init') fresh(auditPath(filename));
  if (command === 'init' && (!process.stdin.isTTY || !process.stdout.isTTY))
    throw Error('请在本机交互终端初始化站主');
  if (fromBackup && !/^(cn|global)-[a-f0-9-]{36}-[a-f0-9]{64}\.sqlite$/.test(name))
    throw Error('请提供完整备份文件名');
  privateDirectory(dir);
  if (pilot || ['start','start-guarded','start-proxy'].includes(command)) {
    const httpsProxy=command==='start-cn-pilot' || command==='start-proxy';
    let guard;
    if (command !== 'start') {
      try {
        const path=join(dir,region+'.traffic.json');
        const stat=lstatSync(path);
        if (!stat.isFile() || stat.size>2048) throw Error();
        guard=hostGuard({region,baseline:JSON.parse(readFileSync(path,'utf8'))});
        guard.check(0);
      } catch {
        throw Error('整机流量基线缺失、失效或余量不足，拒绝启动');
      }
    }
    if ((httpsProxy || cnTunnel) && region==='cn') requireCnIsolation();
    if (!lstatSync(filename).isFile()) throw Error('数据库文件无效');
    const db = new DatabaseSync(filename, { readOnly: true });
    try { verify(db, region, false); } finally { db.close(); }
    const app = studioServer({ region, filename, guard, httpsProxy, cnTunnel });
    return app.listen(regions[region].port);
  }

  // Stage on the same volume. A hard link publishes the complete file without replacing a target.
  const stage = mkdtempSync(join(dir, '.pending-'));
  const file = join(stage, 'data.sqlite');
  try {
    // Restrict staging even if the parent directory was created manually.
    restrictWindowsAccess(stage);
    if (fromBackup) {
      const source = join(dir, name);
      if (!lstatSync(source).isFile()) throw Error('备份必须是普通文件');
      copyFileSync(source, file, constants.COPYFILE_EXCL);
      if (!name.endsWith('-' + await checksum(file) + '.sqlite')) throw Error('备份摘要校验失败');
    } else {
      writeFileSync(file, '', { flag: 'wx', mode: 0o600 });
      if (command === 'init') await initialize(file, region);
      else {
        if (!lstatSync(filename).isFile()) throw Error('数据库文件无效');
        const db = new DatabaseSync(filename, { readOnly: true });
        try {
          verify(db, region, false);
          await backup(db, file);
        } finally { db.close(); }
      }
    }
    const snapshot = new DatabaseSync(file, { readOnly: fromBackup });
    try {
      if (command === 'backup') {
        snapshot.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; DELETE FROM sessions;');
        if (hasRecovery(snapshot)) snapshot.exec('DELETE FROM recovery_codes');
        snapshot.exec('VACUUM');
      }
      verify(snapshot, region, true);
      if (command !== 'init') {
        const {matches,summary} = reviewSnapshot(snapshot,filename,region);
        if (command === 'review') return summary;
        if (!matches) throw Error(summary);
      }
    } finally { snapshot.close(); }
    if (command === 'backup') {
      const output = region + '-' + randomUUID() + '-' + await checksum(file) + '.sqlite';
      linkSync(file, join(dir, output));
      return output;
    }
    fresh(filename);
    if (command === 'init') {
      fresh(auditPath(filename));
      linkSync(auditPath(file),auditPath(filename));
    }
    linkSync(file, filename);
    return region + (command === 'init' ? ' 站主初始化完成' : ' 恢复完成，请重新登录');
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  local(process.argv.slice(2)).then(console.log).catch(error => {
    console.error(error.code ? '操作失败，请检查文件、权限或端口（' + error.code + '）' : error.message);
    process.exitCode = 1;
  });
}

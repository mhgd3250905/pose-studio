import { createHash, randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export const auditPath = filename => filename === ':memory:' ? filename : filename + '.audit.sqlite';
const retention = 90 * 86400000;
const maxRows = 10000;
const labels = {
  inviteCreated:'生成邀请', inviteRevoked:'撤销邀请', accountCreated:'注册账号',
  passwordChanged:'修改密码', passwordReset:'重置密码', accountDisabled:'禁用账号',
  accountEnabled:'启用账号', accountClosed:'注销账号', workPublished:'发布或更新',
  workWithdrawn:'撤回作品', workRemoved:'站主下架', projectTrashed:'移入回收站',
  projectRestored:'恢复工程', projectPurged:'彻底删除'
};
const present = db => db.prepare("SELECT 1 FROM main.sqlite_schema WHERE type='table' AND name='audit_head'").get();
const fileInfo = file => lstatSync(file,{throwIfNoEntry:false});
const readHead = (db,schema='main') => db.prepare(`SELECT * FROM ${schema}.audit_head WHERE singleton=1`).get();
function compare(a,b,region) {
  if (!a || !b || a.region!==region || b.region!==region || !a.lineage || a.lineage!==b.lineage)
    throw Error('管理记录与数据库区域或来源不匹配');
  return a.seq===b.seq && a.tag===b.tag;
}

// The companion is never copied out of a snapshot. A restored main DB must still match
// the latest management state at startup, even if it was checked before publication.
export function reviewSnapshot(db,filename,region) {
  if (!present(db)) throw Error('旧备份缺少管理检查点，只能隔离核对');
  const file = auditPath(filename);
  if (!fileInfo(file)?.isFile()) throw Error('缺少本区独立管理记录，拒绝恢复');
  const trail = new DatabaseSync(file,{readOnly:true});
  try {
    trail.exec('PRAGMA trusted_schema=OFF; BEGIN');
    if (trail.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')
      throw Error('管理记录完整性校验失败');
    const snapshot=readHead(db), current=readHead(trail);
    const matches=compare(snapshot,current,region);
    if (matches) return {matches,summary:'管理检查点一致。仅核对管理操作，普通草稿仍以备份时为准。'};
    const gap=current.seq-snapshot.seq;
    if (gap<=0) throw Error('管理检查点存在分歧，拒绝恢复');
    const rows=trail.prepare(`SELECT action,count(*) n FROM events WHERE id>? AND at>=?
      GROUP BY action ORDER BY action`).all(snapshot.seq,Date.now()-retention);
    const details=rows.map(row=>labels[row.action]+' '+row.n);
    const expired=gap-rows.reduce((n,row)=>n+row.n,0);
    if (expired>0) details.push('已超出记录范围 '+expired);
    return {matches,summary:'备份落后 '+gap+' 条管理操作（'+details.join('、')+'），拒绝恢复。'};
  } finally { trail.close(); }
}

export function attachAudit(db,filename,region) {
  const file=auditPath(filename);
  const memory=file===':memory:';
  const enrolled=!!present(db);
  if (!memory) {
    const info=fileInfo(file);
    if (enrolled && !info?.isFile()) throw Error('缺少本区独立管理记录，拒绝启动');
    if (!enrolled && info) throw Error('管理记录已存在，主库缺少检查点，拒绝启动');
  }
  db.prepare('ATTACH DATABASE ? AS trail').run(file);
  // Cross-file atomic commits require disk databases with rollback journals.
  for (const schema of ['main','trail']) {
    if (!memory && db.prepare(`PRAGMA ${schema}.journal_mode`).get().journal_mode!=='delete')
      throw Error('管理记录需要 DELETE 回滚日志模式');
    db.exec(`PRAGMA ${schema}.synchronous=FULL`);
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!enrolled) {
      const lineage=randomUUID(), tag=randomUUID();
      for (const schema of ['main','trail']) {
        db.exec(`CREATE TABLE ${schema}.audit_head(
          singleton INTEGER PRIMARY KEY CHECK(singleton=1), region TEXT NOT NULL,
          lineage TEXT NOT NULL, seq INTEGER NOT NULL, tag TEXT NOT NULL) STRICT`);
        db.prepare(`INSERT INTO ${schema}.audit_head VALUES(1,?,?,0,?)`).run(region,lineage,tag);
      }
      db.exec(`CREATE TABLE trail.events(id INTEGER PRIMARY KEY, at INTEGER NOT NULL,
        action TEXT NOT NULL, actor TEXT NOT NULL, target TEXT NOT NULL) STRICT;
        CREATE INDEX trail.events_time ON events(at);
        CREATE TABLE trail.traffic(month TEXT PRIMARY KEY,public INTEGER NOT NULL,private INTEGER NOT NULL,
          entry INTEGER NOT NULL DEFAULT 0) STRICT;
        INSERT INTO trail.traffic(month,public,private) SELECT month,public,private FROM main.usage;`);
    }
    if (!compare(readHead(db),readHead(db,'trail'),region))
      throw Error('管理检查点不一致，拒绝启动');
    // Entry is a subset of private. Older months retain their full totals.
    if (!db.prepare('PRAGMA trail.table_info(traffic)').all().some(col=>col.name==='entry'))
      db.exec('ALTER TABLE trail.traffic ADD COLUMN entry INTEGER NOT NULL DEFAULT 0');
    db.prepare('SELECT month,public,private,entry FROM trail.traffic LIMIT 1').get();
    db.prepare('DELETE FROM trail.events WHERE at<?').run(Date.now()-retention);
    db.exec('COMMIT');
  } catch (e) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw e;
  }

  const {lineage}=readHead(db);
  const short = id => createHash('sha256').update(lineage+':'+id).digest('hex').slice(0,10);
  function record(action,actor,target) {
    if (!db.isTransaction || !Object.hasOwn(labels,action) || !actor || !target)
      throw Error('无效的管理操作');
    const head=readHead(db);
    const seq=head.seq+1, tag=randomUUID(), at=Date.now();
    for (const schema of ['main','trail']) {
      const changed=db.prepare(`UPDATE ${schema}.audit_head SET seq=?,tag=?
        WHERE singleton=1 AND lineage=? AND seq=? AND tag=?`).run(seq,tag,lineage,head.seq,head.tag);
      if (!changed.changes) throw Error('管理检查点不一致');
    }
    db.prepare('INSERT INTO trail.events VALUES(?,?,?,?,?)').run(seq,at,action,short(actor),short(target));
    db.prepare('DELETE FROM trail.events WHERE id<=? OR at<?').run(seq-maxRows,at-retention);
  }
  function page(before) {
    const cursor=before===null ? Number.MAX_SAFE_INTEGER : Number(before);
    if (!Number.isSafeInteger(cursor) || cursor<1 || (before!==null && String(cursor)!==before))
      throw Object.assign(Error('记录位置无效'),{status:400});
    const rows=db.prepare('SELECT id,at,action,actor,target FROM trail.events WHERE id<? AND at>=? ORDER BY id DESC LIMIT 21')
      .all(cursor,Date.now()-retention);
    return {events:rows.slice(0,20),more:rows.length>20};
  }
  return {record,page};
}

import { randomUUID } from 'node:crypto';
import { validFrame } from '../site/view-codec.js';
import { cleanLook, cleanWorld } from './view-style.mjs';
import { staticBases, motionFields, isStillProject } from '../site/static-project.js';

export function fail(status, message) {
  throw Object.assign(new Error(message), {status});
}
const missing = () => fail(404,'找不到作品');
const conflict = () => fail(409,'云端已有新版本，请另存副本或重新打开');
const record = x => x && typeof x === 'object' && !Array.isArray(x);

// Classify the selected revision, including work saved before guest limits.
// Never trust a client visibility flag or the current unpublished draft.
// SQL fragments below contain constants from the built-in catalog only.
const still = `json_array_length(r.preview,'$.frames')=1
  AND json_extract(r.payload,'$.base') IN ('${staticBases.join("','")}')
  AND ${motionFields.map(k=>"coalesce(json_type(r.payload,'$."+k+"'),'null')='null'").join(' AND ')}`;

function validate({name,payload,cover,preview}) {
  if (typeof name !== 'string' || !name.trim() || [...name].length > 60 ||
      !record(payload) || !record(payload.pose) || !record(payload.look) ||
      !record(payload.camera) || typeof payload.base!=='string' || !payload.base)
    fail(400,'请检查工程名称和姿势');
  if (cover != null && (typeof cover !== 'string' || cover.length > 96000 ||
      !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(cover))) fail(400,'仅支持小尺寸 JPEG 封面');
  const frames = preview?.frames;
  if (!isStillProject(payload) || !Array.isArray(frames) || frames.length!==1)
    fail(400,'当前版本只支持单帧静态作品');
  const next = preview?.format==='next3-v1';
  if (!Number.isFinite(preview?.fps) || preview.fps<1 || preview.fps>120 ||
      (preview.format!==undefined && !next) ||
      !frames.every(row => next ? validFrame(row) : Array.isArray(row) && row.length===63 &&
        row.every(n=>Number.isInteger(n) && Math.abs(n)<=100000)))
    fail(400,'请检查静态预览数据');
  // Rebuild from explicit public fields. Never send the private editor document.
  const source = JSON.stringify(payload);
  if (Buffer.byteLength(source) > 6*1024**2 || /"(?:data:|blob:|file:|https?:|\/\/)/i.test(source) ||
      payload.world?.objects?.some?.(o => o?.type === 'glb'))
    fail(400,'工程过大或包含暂不支持的外部资源，请保留本机副本');
  const display={fps:preview.fps,frames};
  if (next) {
    try {
      display.format='next3-v1';
      if (!Number.isFinite(preview.aspect) || preview.aspect<=0 || preview.aspect>32) throw Error();
      display.aspect=preview.aspect;
      display.look=cleanLook(payload.look);
      display.world=cleanWorld(payload.world);
    } catch { fail(400,'造型或场景不支持公开渲染，请检查所选资源'); }
  }
  return {source, display:JSON.stringify(display)};
}

export function createProjects(db, limit=100*1024**2, regionalLimit=1024**3, recordEvent=()=>{}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id),
      version INTEGER NOT NULL, trashed INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner);
    CREATE TABLE IF NOT EXISTS trash_entries(
      project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      trashId TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS revisions(
      project TEXT NOT NULL REFERENCES projects(id), version INTEGER NOT NULL,
      name TEXT NOT NULL, updatedAt INTEGER NOT NULL,
      payload TEXT NOT NULL, cover TEXT, preview TEXT NOT NULL, bytes INTEGER NOT NULL,
      PRIMARY KEY(project,version)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS works(
      id TEXT PRIMARY KEY, project TEXT NOT NULL UNIQUE, version INTEGER NOT NULL,
      publishedAt INTEGER NOT NULL, FOREIGN KEY(project,version) REFERENCES revisions(project,version)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS works_latest ON works(publishedAt DESC);
  `);
  const query = sql => db.prepare(sql);
  const bytes = user => query('SELECT coalesce(sum(bytes),0) n FROM revisions r JOIN projects p ON p.id=r.project WHERE owner=?').get(user.id).n;
  function find(user,id,trash=0) {
    if (typeof id !== 'string') missing();
    return query(`SELECT p.* FROM projects p JOIN revisions r ON r.project=p.id AND r.version=p.version
      WHERE p.id=? AND p.owner=? AND p.trashed=? AND ${still}`).get(id,user.id,trash) ?? missing();
  }
  function write(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch(e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    }
  }
  function save(user,data) {
    const {source,display} = validate(data);
    const {name,cover=null,baseVersion} = data;
    const size = Buffer.byteLength(source)+Buffer.byteLength(display)+(cover?.length??0)+Buffer.byteLength(name);
    return write(()=>{
      const {id,version:current} = data.id === null ?
        {id:randomUUID(),version:0} : find(user,data.id);
      if (current !== baseVersion) conflict();
      const version = current+1;
      if (!current) query('INSERT INTO projects(id,owner,version) VALUES(?,?,?)').run(id,user.id,version);
      else query('UPDATE projects SET version=? WHERE id=?').run(version,id);
      query('INSERT INTO revisions VALUES(?,?,?,?,?,?,?,?)')
        .run(id,version,name.trim(),Date.now(),source,cover,display,size);
      // Pin the published revision even if thirty newer revisions exist.
      query(`DELETE FROM revisions AS r WHERE project=? AND version<=? AND ${still} AND
        version NOT IN (SELECT version FROM works WHERE project=?)`).run(id,version-30,id);
      if (bytes(user)>limit || query('SELECT sum(bytes) AS n FROM revisions').get().n>regionalLimit)
        fail(413,'存储额度不足，云端原版本已保留');
      return {id,name:name.trim(),version};
    });
  }
  // Count all retained revisions, including any older animation hidden from the static editor.
  const trashSummary = query(`SELECT t.trashId, count(*) versionCount, sum(r.bytes) bytes,
    (t.trashId IS NOT NULL AND w.id IS NULL AND min(CASE WHEN ${still} THEN 1 ELSE 0 END)=1) canPurge
    FROM revisions r LEFT JOIN trash_entries t ON t.project=r.project
    LEFT JOIN works w ON w.project=r.project WHERE r.project=?`);
  function trashInfo(id) {
    const info = trashSummary.get(id);
    return {...info, canPurge:Boolean(info.canPurge)};
  }
  function list(user,trash=false) {
    const projects = query(`SELECT p.id,r.name,r.version,r.updatedAt,w.id publicId,w.version publishedVersion,
      (r.cover IS NOT NULL) guestVisible
      FROM projects p JOIN revisions r ON p.id=r.project AND p.version=r.version
      LEFT JOIN works w ON p.id=w.project AND EXISTS (
        SELECT 1 FROM revisions r WHERE r.project=w.project AND r.version=w.version AND ${still})
      WHERE owner=? AND trashed=? AND ${still} ORDER BY r.updatedAt DESC`).all(user.id,Number(trash));
    const total=query('SELECT count(*) n FROM projects WHERE owner=? AND trashed=?').get(user.id,Number(trash)).n;
    const hiddenCount=total-projects.length;
    const visible=new Set(projects.map(p=>p.id));
    // A hidden draft does not revoke a previously published still. Its owner
    // must retain the same ability to withdraw that specific public release.
    const publishedOnly=hiddenCount && !trash ? query(`SELECT p.id,p.version,w.id publicId,
      w.version publishedVersion,r.name ${shared} JOIN projects p ON p.id=w.project
      WHERE p.owner=? AND p.trashed=0`).all(user.id).filter(p=>!visible.has(p.id)) : [];
    if (trash) for (const p of projects) Object.assign(p,trashInfo(p.id));
    return {projects,hiddenCount,publishedOnly,bytes:bytes(user),limit};
  }
  function read(user,id,version) {
    const p = find(user,id);
    const row = query(`SELECT name,version,cover,payload FROM revisions r WHERE project=? AND version=? AND ${still}`)
      .get(id,version===null?p.version:Number(version)) ?? missing();
    return {...row,id,payload:JSON.parse(row.payload)};
  }
  function versions(user,id) {
    find(user,id);
    return {versions:query(`SELECT version,updatedAt FROM revisions r WHERE project=? AND ${still} ORDER BY version DESC`).all(id)};
  }
  function action(user,id,op,version) {
    return write(()=>{
      const project = op==='unpublish' ?
        query(`SELECT p.version ${shared} JOIN projects p ON p.id=w.project
          WHERE p.owner=? AND p.id=? AND p.trashed=0`).get(user.id,id) ?? missing() :
        find(user,id,Number(op==='restore'));
      if (project.version!==version) conflict();
      if (op==='publish') {
        const current = query('SELECT id FROM works WHERE project=? AND version=?').get(id,version);
        if (current) return current;
        const work = query(`INSERT INTO works VALUES(?,?,?,?) ON CONFLICT(project)
          DO UPDATE SET version=excluded.version,publishedAt=excluded.publishedAt RETURNING id`)
          .get(randomUUID(),id,version,Date.now());
        recordEvent('workPublished',user.id,id);
        return work;
      }
      if (op==='delete' || op==='unpublish') query('DELETE FROM works WHERE project=?').run(id);
      if (op==='delete' || op==='restore') query('UPDATE projects SET trashed=? WHERE id=?').run(Number(op==='delete'),id);
      if (op==='delete') {
        query('INSERT INTO trash_entries(project,trashId) VALUES(?,?)').run(id,randomUUID());
        recordEvent('projectTrashed',user.id,id);
      } else if (op==='restore') {
        query('DELETE FROM trash_entries WHERE project=?').run(id);
        recordEvent('projectRestored',user.id,id);
      } else if (op==='unpublish') recordEvent('workWithdrawn',user.id,id);
      return {ok:true};
    });
  }
  function purge(user,id,{version,trashId}) {
    if (!db.isTransaction) throw Error('清除工程需要账号复验事务');
    const project = find(user,id,1);
    const info = trashInfo(id);
    if (!info.canPurge || info.trashId!==trashId || project.version!==version)
      fail(409,'回收站记录已变化或包含受保护版本，请刷新后查看');
    query('DELETE FROM revisions WHERE project=?').run(id);
    query('DELETE FROM projects WHERE id=? AND owner=? AND trashed=1').run(id,user.id);
    recordEvent('projectPurged',user.id,id);
    return {freedBytes:info.bytes};
  }
  const shared = ` FROM works w JOIN revisions r ON w.project=r.project AND w.version=r.version AND ${still} `;
  function gallery(page,user) {
    if (!Number.isSafeInteger(page) || page<1 || page>100000) fail(400,'页码无效');
    const works = query('SELECT w.id,r.name,r.cover,w.publishedAt'+shared+(user?'':'WHERE r.cover IS NOT NULL ')+
      'ORDER BY w.publishedAt DESC,w.id LIMIT 13 OFFSET ?').all((page-1)*12);
    return {works:works.slice(0,12),more:works.length>12};
  }
  function watch(id,user,pageOnly=false) {
    if (!user) return query('SELECT r.name,r.cover'+shared+'WHERE w.id=? AND r.cover IS NOT NULL').get(id) ?? missing();
    if (pageOnly) return query('SELECT 1'+shared+'WHERE w.id=?').get(id) ?? missing();
    const row = query('SELECT r.name,r.cover,r.preview'+shared+'WHERE w.id=?').get(id) ?? missing();
    return {...row,preview:JSON.parse(row.preview)};
  }
  function remove(user,id) {
    if (!user.admin) fail(403,'仅站主可以下架');
    return write(()=>{
      const {project} = query('DELETE FROM works WHERE id=? RETURNING project').get(id) ?? missing();
      recordEvent('workRemoved',user.id,project);
      return {ok:true};
    });
  }
  return {save,list,read,versions,action,purge,gallery,watch,remove};
}

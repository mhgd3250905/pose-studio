// Pose Studio v4：姿势库存储封装。
// 优先级：
//   1) 本机项目服务目录（tools/studio-server.mjs 注入 __STUDIO_LOCAL_FS__，默认 <项目目录>/pose-library，跨浏览器共享）
//   2) 浏览器直接授权目录（File System Access API showDirectoryPicker，静态站回退）
//   3) 浏览器 IndexedDB（在线云版 STATIC_ONLY 或无本地目录时兜底）
import { prefix, draftRefKey } from './studio-state.js';

const DB_NAME = prefix + 'pose-studio-v4', DB_VER = 1;
const STATIC_ONLY = !!globalThis.__STUDIO_ONLINE__?.staticOnly;
const localService = globalThis.__STUDIO_LOCAL_FS__;
const LOCAL_FS = !STATIC_ONLY && localService?.api && localService?.token ? localService : null;
const BROWSER_ONLY_KV = new Set(['draftRef', draftRefKey, 'fileHandle', 'dirHandle', 'migrated-to-local-fs']);

let dbp = null;
function openIdb() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (!('indexedDB' in window)) { rej(new Error('此浏览器不支持 IndexedDB')); return; }
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('数据库被另一个标签页占用，请关闭其它 Pose Studio 标签页后刷新'));
  });
  return dbp;
}
function tx(storeName, mode, fn) {
  return openIdb().then(db => new Promise((res, rej) => {
    const t = db.transaction(storeName, mode), s = t.objectStore(storeName); let out;
    Promise.resolve(fn(s, v => { out = v; })).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('事务中止'));
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

const idb = {
  ok: () => openIdb().then(() => true, () => false),
  all: () => tx('assets', 'readonly', async (s, set) => set(await req(s.getAll()))),
  get: id => tx('assets', 'readonly', async (s, set) => set(await req(s.get(id)))),
  put: a => tx('assets', 'readwrite', s => { s.put(a); }),
  putMany: list => tx('assets', 'readwrite', s => { for (const a of list) s.put(a); }),
  del: id => tx('assets', 'readwrite', s => { s.delete(id); }),
  kvGet: k => tx('kv', 'readonly', async (s, set) => set(await req(s.get(k)))),
  kvPrefix: pfx => tx('kv', 'readonly', async (s, set) => set(await req(s.getAll(IDBKeyRange.bound(pfx, pfx + '\uffff'))))),
  kvSet: (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); }),
  kvDel: k => tx('kv', 'readwrite', s => { s.delete(k); }),
};

// ---------- 本机项目服务目录客户端（/__local-lib/*） ----------
async function apiFetch(subpath, { method = 'GET', body } = {}) {
  const headers = { 'X-Studio-Local-Token': LOCAL_FS.token };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(LOCAL_FS.api + subpath, {
    method,
    mode: 'same-origin',
    cache: 'no-store',
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data?.ok) throw new Error(data?.error || `本地目录服务异常 (${r.status})`);
  return data;
}

// ---------- 静态站浏览器目录句柄后端（File System Access API） ----------
let dirHandle = null;
let dirPerm = 'none';
const encodeKvName = k => btoa(unescape(encodeURIComponent(String(k)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') + '.json';
const safeAssetName = id => {
  const s = String(id || '').trim();
  if (!s || !/^[A-Za-z0-9._-]+$/.test(s)) throw new Error('无效的姿势 ID');
  return s + '.json';
};

async function dhSub(name) { return dirHandle.getDirectoryHandle(name, { create: true }); }
async function dhWriteJson(sub, file, obj) {
  const dir = await dhSub(sub);
  const fh = await dir.getFileHandle(file, { create: true });
  const w = await fh.createWritable();
  await w.write(JSON.stringify(obj));
  await w.close();
}
async function dhReadJson(sub, file) {
  try {
    const dir = await dhSub(sub);
    const fh = await dir.getFileHandle(file);
    return JSON.parse(await (await fh.getFile()).text());
  } catch { return undefined; }
}
async function dhAllAssets() {
  const dir = await dhSub('poses');
  const out = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'file' || !name.endsWith('.json')) continue;
    try {
      const a = JSON.parse(await (await handle.getFile()).text());
      if (a && typeof a.id === 'string') out.push(a);
    } catch {}
  }
  return out;
}
async function dhMergeAssets(list) {
  let added = 0, updated = 0;
  for (const item of list) {
    if (!item || !item.id) continue;
    let file;
    try { file = safeAssetName(item.id); } catch { continue; }
    const cur = await dhReadJson('poses', file);
    if (!cur) {
      await dhWriteJson('poses', file, item);
      added++;
    } else if (Number(item.updated || item.deleted || 0) > Number(cur.updated || cur.deleted || 0)) {
      const seen = new Set((item.versions || []).map(v => `${v.t}|${v.code}`));
      const vs = [...(item.versions || []), ...(cur.versions || []).filter(v => !seen.has(`${v.t}|${v.code}`))]
        .sort((x, y) => (y.t || 0) - (x.t || 0)).slice(0, 30);
      await dhWriteJson('poses', file, { ...item, versions: vs });
      updated++;
    }
  }
  return { added, updated };
}
async function dhKvPrefix(pfx) {
  const dir = await dhSub('kv');
  const out = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'file' || !name.endsWith('.json')) continue;
    try {
      const rec = JSON.parse(await (await handle.getFile()).text());
      if (rec && typeof rec.k === 'string' && rec.k.startsWith(pfx)) out.push(rec.v);
    } catch {}
  }
  return out;
}

// ---------- 运行态管理 ----------
let mode = 'idb'; // 'server' | 'dir-handle' | 'idb'
let serverInfo = null;
let initDone = false;
let migratedInfo = null;

async function migrateIdbToServerOnce() {
  try {
    if (!(await idb.ok())) return;
    if (await idb.kvGet('migrated-to-local-fs')) return;
    const oldAssets = await idb.all();
    const oldHub = await idb.kvPrefix('hub:revision:');
    let migrated = { added: 0, updated: 0 };
    if (oldAssets.length) {
      const r = await apiFetch('/assets/bulk', { method: 'POST', body: { merge: true, assets: oldAssets } });
      migrated = { added: r.added || 0, updated: r.updated || 0 };
    }
    for (const rev of oldHub) {
      if (rev && rev.id) {
        await apiFetch('/kv', { method: 'PUT', body: { key: 'hub:revision:' + rev.id, value: rev } }).catch(() => {});
      }
    }
    await idb.kvSet('migrated-to-local-fs', Date.now());
    if (migrated.added || migrated.updated) migratedInfo = migrated;
  } catch (e) {
    console.warn('local-fs migration skipped:', e);
  }
}

async function ensureReady() {
  if (initDone) return;
  initDone = true;
  if (LOCAL_FS) {
    try {
      serverInfo = await apiFetch('/info');
      mode = 'server';
      await migrateIdbToServerOnce();
      serverInfo = await apiFetch('/info');
      return;
    } catch (e) {
      console.warn('local-fs unavailable, falling back to IndexedDB:', e);
      mode = 'idb';
    }
  }
  if (!STATIC_ONLY && 'showDirectoryPicker' in window) {
    try {
      if (await idb.ok()) {
        const h = await idb.kvGet('dirHandle');
        if (h) {
          dirHandle = h;
          dirPerm = await h.queryPermission({ mode: 'readwrite' });
          if (dirPerm === 'granted') mode = 'dir-handle';
        }
      }
    } catch { dirHandle = null; dirPerm = 'none'; }
  }
}

const useServer = () => mode === 'server';
const useDirHandle = () => mode === 'dir-handle' && dirHandle && dirPerm === 'granted';

export const store = {
  async ok() {
    await ensureReady();
    if (useServer() || useDirHandle()) return true;
    return idb.ok();
  },
  async all() {
    await ensureReady();
    if (useServer()) {
      const r = await apiFetch('/assets');
      return r.assets || [];
    }
    if (useDirHandle()) return dhAllAssets();
    return idb.all();
  },
  async get(id) {
    await ensureReady();
    if (useServer()) {
      const r = await apiFetch('/asset?id=' + encodeURIComponent(id));
      return r.asset || undefined;
    }
    if (useDirHandle()) return dhReadJson('poses', safeAssetName(id));
    return idb.get(id);
  },
  async put(a) {
    await ensureReady();
    if (useServer()) {
      await apiFetch('/asset', { method: 'PUT', body: { asset: a } });
      return;
    }
    if (useDirHandle()) {
      await dhWriteJson('poses', safeAssetName(a.id), a);
      return;
    }
    return idb.put(a);
  },
  async putMany(list) {
    await ensureReady();
    if (!list?.length) return;
    if (useServer()) {
      await apiFetch('/assets/bulk', { method: 'POST', body: { assets: list } });
      return;
    }
    if (useDirHandle()) {
      for (const a of list) await dhWriteJson('poses', safeAssetName(a.id), a);
      return;
    }
    return idb.putMany(list);
  },
  async del(id) {
    await ensureReady();
    if (useServer()) {
      await apiFetch('/asset?id=' + encodeURIComponent(id), { method: 'DELETE' });
      return;
    }
    if (useDirHandle()) {
      try {
        const dir = await dhSub('poses');
        await dir.removeEntry(safeAssetName(id));
      } catch {}
      return;
    }
    return idb.del(id);
  },
  async kvGet(k) {
    await ensureReady();
    if (BROWSER_ONLY_KV.has(k)) return idb.ok().then(ok => ok ? idb.kvGet(k) : undefined).catch(() => undefined);
    if (useServer()) {
      const r = await apiFetch('/kv?key=' + encodeURIComponent(k));
      return r.found ? r.value : undefined;
    }
    if (useDirHandle()) {
      const rec = await dhReadJson('kv', encodeKvName(k));
      return rec ? rec.v : undefined;
    }
    return idb.kvGet(k);
  },
  async kvPrefix(pfx) {
    await ensureReady();
    if (useServer()) {
      const r = await apiFetch('/kv?prefix=' + encodeURIComponent(pfx));
      return r.values || [];
    }
    if (useDirHandle()) return dhKvPrefix(pfx);
    return idb.kvPrefix(pfx);
  },
  async kvSet(k, v) {
    await ensureReady();
    if (BROWSER_ONLY_KV.has(k)) return idb.ok().then(ok => ok ? idb.kvSet(k, v) : undefined).catch(() => undefined);
    if (useServer()) {
      await apiFetch('/kv', { method: 'PUT', body: { key: k, value: v } });
      return;
    }
    if (useDirHandle()) {
      await dhWriteJson('kv', encodeKvName(k), { k: String(k), v });
      return;
    }
    return idb.kvSet(k, v);
  },
  async kvDel(k) {
    await ensureReady();
    if (BROWSER_ONLY_KV.has(k)) return idb.ok().then(ok => ok ? idb.kvDel(k) : undefined).catch(() => undefined);
    if (useServer()) {
      await apiFetch('/kv?key=' + encodeURIComponent(k), { method: 'DELETE' });
      return;
    }
    if (useDirHandle()) {
      try {
        const dir = await dhSub('kv');
        await dir.removeEntry(encodeKvName(k));
      } catch {}
      return;
    }
    return idb.kvDel(k);
  },
  fs: {
    get mode() { return mode; },
    get migrated() { const m = migratedInfo; migratedInfo = null; return m; },
    get hasPendingDirHandle() { return mode !== 'server' && !!dirHandle && dirPerm !== 'granted'; },
    get dirHandleName() { return dirHandle?.name || ''; },
    async info() {
      await ensureReady();
      if (useServer()) {
        serverInfo = await apiFetch('/info');
        return { mode: 'server', canOpen: true, needsGrant: false, ...serverInfo };
      }
      if (dirHandle) {
        try { dirPerm = await dirHandle.queryPermission({ mode: 'readwrite' }); } catch { dirPerm = 'prompt'; }
        mode = dirPerm === 'granted' ? 'dir-handle' : 'idb';
        return {
          mode,
          dir: dirHandle.name,
          name: dirHandle.name,
          isDefault: false,
          canPick: 'showDirectoryPicker' in window,
          canOpen: false,
          needsGrant: dirPerm !== 'granted',
        };
      }
      return {
        mode: 'idb',
        dir: null,
        name: null,
        isDefault: true,
        canPick: !STATIC_ONLY && ('showDirectoryPicker' in window),
        canOpen: false,
        needsGrant: false,
      };
    },
    async pickDirectory({ copyCurrent = true } = {}) {
      await ensureReady();
      if (useServer()) {
        const r = await apiFetch('/pick-dir', { method: 'POST', body: {} });
        if (r.cancelled || !r.dir) return { cancelled: true };
        return this.setDirectory(r.dir, { copyCurrent });
      }
      if (!('showDirectoryPicker' in window)) throw new Error('此浏览器不支持直接选择本地文件夹，请用本机启动的 Pose Studio 或 Chrome / Edge 桌面版');
      let h;
      try { h = await window.showDirectoryPicker({ mode: 'readwrite' }); }
      catch (e) { if (e.name === 'AbortError') return { cancelled: true }; throw e; }
      const prevAssets = copyCurrent ? await store.all() : [];
      dirHandle = h;
      dirPerm = 'granted';
      mode = 'dir-handle';
      await idb.kvSet('dirHandle', h).catch(() => {});
      const migrated = copyCurrent && prevAssets.length ? await dhMergeAssets(prevAssets) : { added: 0, updated: 0 };
      return { cancelled: false, ...(await this.info()), migrated };
    },
    async setDirectory(dirPath, { copyCurrent = true, reset = false } = {}) {
      await ensureReady();
      if (!useServer()) throw new Error('仅本机启动的 Pose Studio 支持按路径切换目录');
      const r = await apiFetch('/dir', { method: 'POST', body: { dir: dirPath, copyCurrent: !!copyCurrent, reset: !!reset } });
      serverInfo = r;
      return { cancelled: false, mode: 'server', canOpen: true, needsGrant: false, ...r };
    },
    async grantDirectory() {
      if (!dirHandle) return false;
      dirPerm = await dirHandle.requestPermission({ mode: 'readwrite' });
      if (dirPerm === 'granted') {
        mode = 'dir-handle';
        return true;
      }
      return false;
    },
    async disconnectDirectory() {
      dirHandle = null;
      dirPerm = 'none';
      if (mode === 'dir-handle') mode = 'idb';
      await idb.kvDel('dirHandle').catch(() => {});
      return this.info();
    },
    async openDirectory() {
      await ensureReady();
      if (!useServer()) return false;
      await apiFetch('/open-dir', { method: 'POST', body: {} });
      return true;
    },
  },
};

export const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

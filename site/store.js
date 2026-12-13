// Pose Studio v4：浏览器本地数据库（IndexedDB）封装。
// 库：pose-studio-v4；表 assets（姿势资产，主键 id）、kv（草稿、设置、备份状态、备份文件句柄等）。
// 数据只存在「本浏览器 + 本网址」；换浏览器/换网址要用库文件导出→导入。
import { isNextStudio } from './studio-state.js';
const DB_NAME = isNextStudio ? 'next:pose-studio-v4' : 'pose-studio-v4', DB_VER = 1;
let dbp = null;
function open() {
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
function tx(store, mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(store, mode), s = t.objectStore(store); let out;
    Promise.resolve(fn(s, v => { out = v; })).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('事务中止'));
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export const store = {
  ok: () => open().then(() => true, () => false),
  all: () => tx('assets', 'readonly', async (s, set) => set(await req(s.getAll()))),
  get: id => tx('assets', 'readonly', async (s, set) => set(await req(s.get(id)))),
  put: a => tx('assets', 'readwrite', s => { s.put(a); }),
  putMany: list => tx('assets', 'readwrite', s => { for (const a of list) s.put(a); }),
  del: id => tx('assets', 'readwrite', s => { s.delete(id); }),
  kvGet: k => tx('kv', 'readonly', async (s, set) => set(await req(s.get(k)))),
  kvPrefix: prefix => tx('kv', 'readonly', async (s, set) => set(await req(s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))))),
  kvSet: (k, v) => tx('kv', 'readwrite', s => { s.put(v, k); }),
  kvDel: k => tx('kv', 'readwrite', s => { s.delete(k); }),
};
export const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

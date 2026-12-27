// Local browser character library for imported VRM 1.0 avatars.
// Deduplicates by content SHA-256, separates metadata from binary payloads,
// and stores only local browser data (never uploaded or embedded in share codes).
import { prefix, localStorage } from './studio-state.js';

export const VRM_MAPPING_VERSION = 1;
const DB_NAME = prefix + 'pose-studio-vrm-v1';
const DB_VER = 1;
const ACTIVE_KEY = 'ps4-active-char';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('此浏览器不支持 IndexedDB，无法持久保存本机角色库'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('aliases')) db.createObjectStore('aliases', { keyPath: 'fromId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('本机角色库被其他标签页占用，请关闭多余标签页后重试'));
  });
  return dbPromise;
}

function wrapReq(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function runTx(stores, mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const map = {};
    for (const name of Array.isArray(stores) ? stores : [stores]) map[name] = t.objectStore(name);
    let out;
    Promise.resolve(fn(map, v => { out = v; })).catch(err => {
      try { t.abort(); } catch {}
      reject(err);
    });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('角色库事务中止'));
  }));
}

function fallbackHashHex(bytes) {
  const view = new Uint8Array(bytes);
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9, h3 = 0x85ebca6b, h4 = 0xc2b2ae35;
  for (let i = 0; i < view.length; i++) {
    const b = view[i];
    h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (b + (i & 255)), 0x27d4eb2d) >>> 0;
    h3 = Math.imul(h3 ^ (b ^ (i >>> 8)), 0x165667b1) >>> 0;
    h4 = Math.imul(h4 ^ ((b << 1) ^ (i & 63)), 0x85ebca6b) >>> 0;
  }
  return [h1, h2, h3, h4, view.length >>> 0].map(n => n.toString(16).padStart(8, '0')).join('');
}

export async function computeVrmHash(buffer) {
  const bytes = buffer instanceof ArrayBuffer ? buffer : buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  if (globalThis.crypto?.subtle?.digest) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    } catch {}
  }
  return fallbackHashHex(bytes);
}

export function sanitizeFileName(name) {
  const base = String(name || '').split(/[\\/]/).pop() || 'character.vrm';
  return base.slice(0, 120);
}

function normalizeActiveRef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.kind === 'next06' && ['yellow','black'].includes(raw.id)) {
    return { kind:'next06', id:raw.id, name:raw.id==='black'?'黑衣战神':'运动黄人', mappingVersion:1 };
  }
  if (raw.kind === 'felt04' && raw.id === 'felt04') {
    return {
      kind: 'felt04',
      id: 'felt04',
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 80) : 'Next 04 毛毡',
      mappingVersion: 1,
    };
  }
  if (raw.kind !== 'vrm' || typeof raw.id !== 'string' || !/^vrm_[a-z0-9_-]{6,64}$/i.test(raw.id)) return null;
  return {
    kind: 'vrm',
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 80) : raw.id,
    mappingVersion: Number.isInteger(raw.mappingVersion) ? raw.mappingVersion : VRM_MAPPING_VERSION,
  };
}

// Other editors can keep non-VRM records in this database. Leave them
// available to their owner, outside the VRM 1.0 picker and auto-loader.
const supportsVrm = meta => !meta.specVersion || meta.specVersion === '1.0';

async function resolveId(stores, id) {
  let cur = id;
  const visited = new Set();
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const direct = await wrapReq(stores.meta.get(cur));
    if (direct) return supportsVrm(direct) ? { id: cur, meta: direct, aliased: cur !== id } : null;
    const alias = await wrapReq(stores.aliases.get(cur));
    if (!alias?.toId) break;
    cur = alias.toId;
  }
  return null;
}

export const vrmStore = {
  ok: () => openDb().then(() => true, () => false),

  async list() {
    const items = await runTx('meta', 'readonly', async ({ meta }, set) => {
      set(await wrapReq(meta.getAll()));
    });
    return (items || []).filter(supportsVrm).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  },

  async getMeta(id) {
    if (!id) return null;
    return runTx(['meta', 'aliases'], 'readonly', async (stores, set) => {
      const found = await resolveId(stores, id);
      set(found ? { meta: found.meta, resolvedId: found.id, aliased: found.aliased } : null);
    });
  },

  async get(id) {
    if (!id) return null;
    return runTx(['meta', 'blobs', 'aliases'], 'readonly', async (stores, set) => {
      const found = await resolveId(stores, id);
      if (!found) { set(null); return; }
      const blob = await wrapReq(stores.blobs.get(found.id));
      if (!blob?.bytes) { set(null); return; }
      set({ meta: found.meta, bytes: blob.bytes, resolvedId: found.id, aliased: found.aliased });
    });
  },

  async put({ bytes, name, fileName, thumb = null, boneSummary = null, specVersion = '1.0', mappingVersion = VRM_MAPPING_VERSION }) {
    const buffer = bytes instanceof ArrayBuffer
      ? bytes.slice(0)
      : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const hash = await computeVrmHash(buffer);
    const id = 'vrm_' + hash.slice(0, 16);
    const now = Date.now();
    const safeFile = sanitizeFileName(fileName);
    const cleanName = String(name || safeFile.replace(/\.vrm$/i, '') || 'VRoid 角色').trim().slice(0, 80);

    return runTx(['meta', 'blobs'], 'readwrite', async ({ meta, blobs }, set) => {
      const existing = await wrapReq(meta.get(id));
      const record = {
        id,
        hash,
        name: existing?.name && !name ? existing.name : cleanName,
        fileName: safeFile,
        byteLength: buffer.byteLength,
        thumb: thumb || existing?.thumb || null,
        specVersion,
        mappingVersion,
        boneSummary: boneSummary || existing?.boneSummary || null,
        created: existing?.created || now,
        updated: now,
      };
      meta.put(record);
      blobs.put({ id, bytes: buffer });
      set({ id, meta: record, deduplicated: !!existing });
    });
  },

  async rename(id, nextName) {
    const clean = String(nextName || '').trim().slice(0, 80);
    if (!id || !clean) return null;
    return runTx('meta', 'readwrite', async ({ meta }, set) => {
      const cur = await wrapReq(meta.get(id));
      if (!cur) { set(null); return; }
      cur.name = clean;
      cur.updated = Date.now();
      meta.put(cur);
      set(cur);
    });
  },

  async del(id) {
    if (!id) return false;
    return runTx(['meta', 'blobs', 'aliases'], 'readwrite', async ({ meta, blobs, aliases }, set) => {
      meta.delete(id);
      blobs.delete(id);
      const allAliases = await wrapReq(aliases.getAll());
      for (const a of allAliases || []) {
        if (a.fromId === id || a.toId === id) aliases.delete(a.fromId);
      }
      set(true);
    });
  },

  async linkAlias(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    await runTx('aliases', 'readwrite', ({ aliases }) => {
      aliases.put({ fromId, toId, updated: Date.now() });
    });
  },

  getActiveRef() {
    try {
      const raw = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null');
      return normalizeActiveRef(raw);
    } catch {
      return null;
    }
  },

  setActiveRef(ref) {
    try {
      const norm = normalizeActiveRef(ref);
      if (norm) localStorage.setItem(ACTIVE_KEY, JSON.stringify(norm));
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {}
  },

  normalizeRef: normalizeActiveRef,
};

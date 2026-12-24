// Local Pose Studio development server with cross-browser filesystem pose library.
// Default save directory: <projectRoot>/pose-library (configurable via UI or POSE_LIBRARY_DIR).
// Loopback-only (127.0.0.1) with per-process token protection on all /__local-lib/* endpoints.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createMocapApi } from './mocap/server-api.mjs';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const siteRoot = path.resolve(process.argv[2] || path.join(projectRoot, 'site'));
const defaultLibDir = path.resolve(process.env.POSE_LIBRARY_DIR || path.join(projectRoot, 'pose-library'));
const configDir = path.join(projectRoot, 'out');
const configPath = path.resolve(process.env.POSE_CONFIG_PATH || path.join(configDir, 'studio-local-config.json'));
const token = crypto.randomBytes(24).toString('hex');

const CT = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  glb: 'model/gltf-binary',
  vrm: 'model/gltf-binary',
  json: 'application/json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  wasm: 'application/wasm',
  txt: 'text/plain; charset=utf-8',
  woff2: 'font/woff2',
};

function readConfig() {
  try {
    if (fs.existsSync(configPath)) {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (cfg && typeof cfg.libraryDir === 'string' && cfg.libraryDir.trim()) {
        return { libraryDir: path.resolve(cfg.libraryDir.trim()) };
      }
    }
  } catch {}
  return { libraryDir: defaultLibDir };
}

function writeConfig(libraryDir) {
  fs.mkdirSync(configDir, { recursive: true });
  const resolved = path.resolve(libraryDir);
  const tmp = configPath + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ libraryDir: resolved, updatedAt: new Date().toISOString() }, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, configPath);
  return resolved;
}

let activeLibDir = readConfig().libraryDir;

function ensureLibDirs(dir = activeLibDir) {
  const posesDir = path.join(dir, 'poses');
  const kvDir = path.join(dir, 'kv');
  fs.mkdirSync(posesDir, { recursive: true });
  fs.mkdirSync(kvDir, { recursive: true });
  return { dir, posesDir, kvDir };
}

function safeId(id) {
  const s = String(id || '').trim();
  if (!s || s.length > 140 || !/^[A-Za-z0-9._-]+$/.test(s) || s === '.' || s === '..') {
    throw Object.assign(new Error('无效的记录 ID'), { status: 400 });
  }
  return s;
}

function safeKvFile(key) {
  const s = String(key || '').trim();
  if (!s || s.length > 200) throw Object.assign(new Error('无效的键名'), { status: 400 });
  const encoded = Buffer.from(s, 'utf8').toString('base64url');
  return encoded + '.json';
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, filePath);
}

function listAssets(dir = activeLibDir) {
  const { posesDir } = ensureLibDirs(dir);
  const out = [];
  for (const name of fs.readdirSync(posesDir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const a = JSON.parse(fs.readFileSync(path.join(posesDir, name), 'utf8'));
      if (a && typeof a.id === 'string') out.push(a);
    } catch {}
  }
  return out;
}

function getAsset(id, dir = activeLibDir) {
  const { posesDir } = ensureLibDirs(dir);
  const file = path.join(posesDir, safeId(id) + '.json');
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function putAsset(a, dir = activeLibDir) {
  if (!a || typeof a !== 'object') throw Object.assign(new Error('无效的姿势数据'), { status: 400 });
  const id = safeId(a.id);
  const { posesDir } = ensureLibDirs(dir);
  atomicWriteJson(path.join(posesDir, id + '.json'), a);
  return a;
}

function mergeAssets(list, dir = activeLibDir) {
  const { posesDir } = ensureLibDirs(dir);
  let added = 0, updated = 0;
  for (const item of list) {
    if (!item || typeof item !== 'object' || !item.id) continue;
    let id;
    try { id = safeId(item.id); } catch { continue; }
    const file = path.join(posesDir, id + '.json');
    if (!fs.existsSync(file)) {
      atomicWriteJson(file, item);
      added++;
      continue;
    }
    try {
      const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
      const curT = Number(cur?.updated || cur?.deleted || 0);
      const inT = Number(item.updated || item.deleted || 0);
      if (inT > curT) {
        const seen = new Set((item.versions || []).map(v => `${v.t}|${v.code}`));
        const mergedVersions = [...(item.versions || []), ...(cur.versions || []).filter(v => !seen.has(`${v.t}|${v.code}`))]
          .sort((x, y) => (y.t || 0) - (x.t || 0)).slice(0, 30);
        atomicWriteJson(file, { ...item, versions: mergedVersions });
        updated++;
      }
    } catch {
      atomicWriteJson(file, item);
      updated++;
    }
  }
  return { added, updated };
}

function deleteAsset(id, dir = activeLibDir) {
  const { posesDir } = ensureLibDirs(dir);
  const file = path.join(posesDir, safeId(id) + '.json');
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function kvGet(key, dir = activeLibDir) {
  const { kvDir } = ensureLibDirs(dir);
  const file = path.join(kvDir, safeKvFile(key));
  if (!fs.existsSync(file)) return undefined;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')).v; } catch { return undefined; }
}

function kvSet(key, val, dir = activeLibDir) {
  const { kvDir } = ensureLibDirs(dir);
  atomicWriteJson(path.join(kvDir, safeKvFile(key)), { k: String(key), v: val });
}

function kvDel(key, dir = activeLibDir) {
  const { kvDir } = ensureLibDirs(dir);
  const file = path.join(kvDir, safeKvFile(key));
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function kvPrefix(prefix, dir = activeLibDir) {
  const { kvDir } = ensureLibDirs(dir);
  const p = String(prefix || '');
  const out = [];
  for (const name of fs.readdirSync(kvDir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(path.join(kvDir, name), 'utf8'));
      if (rec && typeof rec.k === 'string' && rec.k.startsWith(p)) out.push(rec.v);
    } catch {}
  }
  return out;
}

function calcUsageBytes(dir = activeLibDir) {
  let total = 0;
  for (const sub of ['poses', 'kv']) {
    const p = path.join(dir, sub);
    if (!fs.existsSync(p)) continue;
    for (const name of fs.readdirSync(p)) {
      try { total += fs.statSync(path.join(p, name)).size; } catch {}
    }
  }
  return total;
}

function pickFolderNative(initialDir, description = '选择 Pose Studio 姿势库保存目录') {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      const safeInit = String(initialDir || defaultLibDir).replace(/'/g, "''");
      const safeDesc = String(description || '选择文件夹').replace(/'/g, "''");
      const psScript = [
        'Add-Type -AssemblyName System.Windows.Forms',
        '$f = New-Object System.Windows.Forms.FolderBrowserDialog',
        `$f.Description = '${safeDesc}'`,
        '$f.ShowNewFolderButton = $true',
        `if (Test-Path -LiteralPath '${safeInit}') { $f.SelectedPath = '${safeInit}' }`,
        '$owner = New-Object System.Windows.Forms.Form',
        '$owner.TopMost = $true',
        '$owner.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen',
        '$owner.Width = 1; $owner.Height = 1; $owner.ShowInTaskbar = $false',
        '$res = $f.ShowDialog($owner)',
        '$owner.Dispose()',
        'if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($f.SelectedPath) }',
      ].join('; ');
      execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript], { encoding: 'utf8', timeout: 180000 }, (err, stdout) => {
        if (err) return reject(new Error('无法打开系统目录选择器：' + err.message));
        const picked = String(stdout || '').trim();
        resolve(picked || null);
      });
      return;
    }
    if (process.platform === 'darwin') {
      const safeDesc = String(description || '选择文件夹').replace(/"/g, '\\"');
      const cmd = `POSIX path of (choose folder with prompt "${safeDesc}")`;
      execFile('osascript', ['-e', cmd], { encoding: 'utf8', timeout: 180000 }, (err, stdout) => {
        if (err) return resolve(null);
        resolve(String(stdout || '').trim() || null);
      });
      return;
    }
    reject(new Error('当前系统请直接输入目标目录路径'));
  });
}

function openFolderNative(dir, { createLibSubdirs = true } = {}) {
  if (createLibSubdirs) ensureLibDirs(dir);
  else fs.mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') {
    const child = spawn('explorer.exe', [path.resolve(dir)], { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  }
  if (process.platform === 'darwin') {
    const child = spawn('open', [path.resolve(dir)], { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  }
  const child = spawn('xdg-open', [path.resolve(dir)], { detached: true, stdio: 'ignore' });
  child.unref();
  return true;
}

function readJsonBody(req, limitBytes = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limitBytes) {
        req.destroy();
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(Object.assign(new Error('JSON 格式错误'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': body.length,
  });
  res.end(body);
}

function checkToken(req) {
  const got = req.headers['x-studio-local-token'];
  if (!got || got !== token) {
    throw Object.assign(new Error('本地访问令牌无效，请刷新页面重试'), { status: 403 });
  }
}

function libInfoPayload() {
  ensureLibDirs(activeLibDir);
  const assets = listAssets(activeLibDir);
  const live = assets.filter(a => !a.deleted).length;
  const trash = assets.length - live;
  return {
    ok: true,
    dir: activeLibDir,
    defaultDir: defaultLibDir,
    isDefault: path.resolve(activeLibDir).toLowerCase() === path.resolve(defaultLibDir).toLowerCase(),
    name: path.basename(activeLibDir) || activeLibDir,
    live,
    trash,
    usageBytes: calcUsageBytes(activeLibDir),
    canPick: process.platform === 'win32' || process.platform === 'darwin',
  };
}

async function handleApi(req, res, pathname, query) {
  try {
    checkToken(req);
    if (pathname === '/__local-lib/info' && req.method === 'GET') {
      return sendJson(res, 200, libInfoPayload());
    }
    if (pathname === '/__local-lib/assets' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, dir: activeLibDir, assets: listAssets(activeLibDir) });
    }
    if (pathname === '/__local-lib/asset' && req.method === 'GET') {
      const id = query.get('id');
      return sendJson(res, 200, { ok: true, asset: getAsset(id, activeLibDir) });
    }
    if (pathname === '/__local-lib/asset' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      putAsset(body.asset, activeLibDir);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/__local-lib/assets/bulk' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const list = Array.isArray(body.assets) ? body.assets : [];
      if (body.merge) {
        const stats = mergeAssets(list, activeLibDir);
        return sendJson(res, 200, { ok: true, ...stats, assets: listAssets(activeLibDir) });
      }
      for (const a of list) putAsset(a, activeLibDir);
      return sendJson(res, 200, { ok: true, count: list.length });
    }
    if (pathname === '/__local-lib/asset' && req.method === 'DELETE') {
      const id = query.get('id');
      deleteAsset(id, activeLibDir);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/__local-lib/kv' && req.method === 'GET') {
      if (query.has('prefix')) {
        return sendJson(res, 200, { ok: true, values: kvPrefix(query.get('prefix'), activeLibDir) });
      }
      const val = kvGet(query.get('key'), activeLibDir);
      return sendJson(res, 200, { ok: true, found: val !== undefined, value: val ?? null });
    }
    if (pathname === '/__local-lib/kv' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      kvSet(body.key, body.value, activeLibDir);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/__local-lib/kv' && req.method === 'DELETE') {
      kvDel(query.get('key'), activeLibDir);
      return sendJson(res, 200, { ok: true });
    }
    if (pathname === '/__local-lib/pick-dir' && req.method === 'POST') {
      const picked = await pickFolderNative(activeLibDir);
      return sendJson(res, 200, { ok: true, cancelled: !picked, dir: picked });
    }
    if (pathname === '/__local-lib/dir' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const raw = body.reset ? defaultLibDir : String(body.dir || '').trim();
      if (!raw) throw Object.assign(new Error('目录路径不能为空'), { status: 400 });
      const nextDir = path.resolve(raw);
      ensureLibDirs(nextDir);
      let migrated = { added: 0, updated: 0 };
      if (body.copyCurrent && path.resolve(nextDir).toLowerCase() !== path.resolve(activeLibDir).toLowerCase()) {
        migrated = mergeAssets(listAssets(activeLibDir), nextDir);
        const hubRevs = kvPrefix('hub:revision:', activeLibDir);
        for (const rev of hubRevs) {
          if (rev && rev.id) kvSet('hub:revision:' + rev.id, rev, nextDir);
        }
      }
      activeLibDir = writeConfig(nextDir);
      return sendJson(res, 200, { ...libInfoPayload(), migrated });
    }
    if (pathname === '/__local-lib/open-dir' && req.method === 'POST') {
      openFolderNative(activeLibDir);
      return sendJson(res, 200, { ok: true, dir: activeLibDir });
    }
    return sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || String(err) });
  }
}

ensureLibDirs(activeLibDir);
const mocapApi = createMocapApi({
  projectRoot,
  configDir: path.dirname(configPath),
  pickFolderNative,
  openFolderNative,
  readJsonBody,
  sendJson,
  checkToken,
});

const srv = http.createServer((req, res) => {
  try {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(parsed.pathname);
    if (pathname.startsWith('/__local-lib/')) {
      handleApi(req, res, pathname, parsed.searchParams);
      return;
    }
    if (pathname.startsWith('/__mocap/')) {
      mocapApi.handle(req, res, pathname, parsed.searchParams);
      return;
    }
    let u = pathname;
    if (u.endsWith('/')) u += 'index.html';
    let f = path.resolve(siteRoot, '.' + u);
    if (f !== siteRoot && !f.startsWith(siteRoot + path.sep)) {
      res.writeHead(403); res.end(); return;
    }
    if (!fs.existsSync(f)) {
      res.writeHead(404); res.end('Not found'); return;
    }
    if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) {
      res.writeHead(404); res.end('Not found'); return;
    }
    const ext = path.extname(f).slice(1).toLowerCase();
    if (ext === 'html' && path.basename(f) === 'index.html') {
      let html = fs.readFileSync(f, 'utf8');
      const boot = `<script>window.__STUDIO_LOCAL_FS__=${JSON.stringify({ api: '/__local-lib', mocapApi: '/__mocap', token })};</script>`;
      html = html.includes('</head>') ? html.replace('</head>', boot + '\n</head>') : boot + html;
      const buf = Buffer.from(html, 'utf8');
      res.writeHead(200, { 'content-type': CT.html, 'cache-control': 'no-store', 'content-length': buf.length });
      res.end(buf);
      return;
    }
    res.writeHead(200, {
      'content-type': CT[ext] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    fs.createReadStream(f).pipe(res);
  } catch (err) {
    res.writeHead(500);
    res.end(String(err));
  }
});

let port = Number(process.argv[3] || process.env.PORT || 8000);
srv.on('error', err => {
  if (err.code === 'EADDRINUSE' && !process.env.STRICT_PORT && port < 8020) {
    port += 1;
    srv.listen(port, '127.0.0.1');
  } else {
    console.error(err);
    process.exit(1);
  }
});
srv.listen(port, '127.0.0.1', () => {
  console.log(`READY http://127.0.0.1:${port}/ (site: ${siteRoot}, library: ${activeLibDir})`);
});

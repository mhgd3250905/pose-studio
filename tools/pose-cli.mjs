#!/usr/bin/env node
/**
 * tools/pose-cli.mjs — AI Agent 驱动 Pose Studio 的命令行与常驻暖机引擎
 *
 * 用法：
 *   node tools/pose-cli.mjs status
 *   node tools/pose-cli.mjs schema [--section summary|joints|bases|look|all]
 *   node tools/pose-cli.mjs recipes
 *   node tools/pose-cli.mjs apply [spec.json | - | --json '{...}'] [--recipe <id>] [--out out.png] [--inspect sheet.png] [--photo] [...]
 *   node tools/pose-cli.mjs patch [delta.json | - | --json '{...}'] [--out out.png] [--inspect sheet.png] [...]
 *   node tools/pose-cli.mjs inspect [--out sheet.png]
 *   node tools/pose-cli.mjs render --out out.png [--mode photo|view|inspect|sheet] [...]
 *   node tools/pose-cli.mjs export [--format share|asset|v5|kp2d|spec] [--out file] [--name 标题]
 *   node tools/pose-cli.mjs stop
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, 'site');
const RECIPES_PATH = path.join(ROOT, 'skills', 'pose-studio', 'references', 'recipes.json');
const STATE_FILE = path.join(os.tmpdir(), 'pose-studio-agent-daemon.json');
const IDLE_MS = Math.max(30000, Number(process.env.POSE_CLI_IDLE_MS || 15 * 60 * 1000));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1');
        let rel = decodeURIComponent(u.pathname);
        if (rel === '/' || rel === '') rel = '/index.html';
        const fp = path.resolve(SITE_DIR, '.' + rel);
        if (!fp.startsWith(SITE_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
        let target = fp;
        if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
        if (!fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404); res.end('Not Found'); return; }
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(target).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err?.message || err));
      }
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, port: addr.port });
    });
  });
}

async function openBrowserPage(staticPort) {
  const attempts = process.platform === 'win32'
    ? [
        { name: 'angle-d3d11', args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'] },
        { name: 'angle-swiftshader', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
      ]
    : [
        { name: 'angle-swiftshader', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
        { name: 'default-gl', args: [] },
      ];

  let lastErr = null;
  for (const mode of attempts) {
    let browser = null;
    try {
      browser = await chromium.launch({ headless: true, args: mode.args });
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      await page.goto(`http://127.0.0.1:${staticPort}/?clean=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => !!window.__poseStudio?.ready && !!window.__poseStudio?.agent, null, { timeout: 45000 });
      return { browser, page, glMode: mode.name, pageErrors };
    } catch (err) {
      lastErr = err;
      try { await browser?.close(); } catch {}
    }
  }
  throw lastErr || new Error('无法启动无头渲染浏览器');
}

async function execRpcAction(page, method, params = {}) {
  switch (method) {
    case 'describe':
      return await page.evaluate(() => window.__poseStudio.agent.describe());
    case 'inspect':
      return await page.evaluate(() => window.__poseStudio.agent.inspect());
    case 'applySpec':
      return await page.evaluate(
        ({ spec, reset }) => window.__poseStudio.agent.applySpec(spec, { reset }),
        { spec: params.spec || {}, reset: params.reset !== false },
      );
    case 'render':
      return await page.evaluate(opts => window.__poseStudio.agent.render(opts), params.options || {});
    case 'loadSequence':
      return await page.evaluate(({ seq, opts }) => window.__poseStudio.agent.loadSequence(seq, opts), params);
    case 'renderSequenceFrame':
      return await page.evaluate(({ frameIdx, opts }) => window.__poseStudio.agent.renderSequenceFrame(frameIdx, opts), params);
    case 'renderSequenceStrip':
      return await page.evaluate(opts => window.__poseStudio.agent.renderSequenceStrip(opts), params.opts || {});
    case 'export':
      return await page.evaluate(({ format, name }) => {
        const ps = window.__poseStudio;
        if (format === 'asset') return { format, value: ps.assetCode({ name: name || '' }) };
        if (format === 'v5') return { format, value: ps.v5Pose({ name: name || '' }) };
        if (format === 'kp2d') return { format, value: ps.keypoints2D() };
        if (format === 'spec') return { format, value: ps.agent.inspect().spec };
        return { format: 'share', value: ps.exportCode() };
      }, params);
    default:
      throw new Error(`未知 RPC 方法: ${method}`);
  }
}

async function runDaemon() {
  const { server: staticSrv, port: staticPort } = await startStaticServer();
  const { browser, page, glMode, pageErrors } = await openBrowserPage(staticPort);
  const token = crypto.randomBytes(24).toString('hex');
  const startedAt = new Date().toISOString();

  let idleTimer = null;
  let busyChain = Promise.resolve();
  let closing = false;

  const cleanup = async () => {
    if (closing) return;
    closing = true;
    clearTimeout(idleTimer);
    try {
      const cur = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : null;
      if (cur?.pid === process.pid) fs.unlinkSync(STATE_FILE);
    } catch {}
    try { rpcSrv.close(); } catch {}
    try { staticSrv.close(); } catch {}
    try { await browser.close(); } catch {}
    process.exit(0);
  };

  const bumpIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { cleanup(); }, IDLE_MS);
  };
  bumpIdle();

  const readJson = req => new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(new Error('无效 JSON 请求体')); }
    });
    req.on('error', reject);
  });

  const rpcSrv = http.createServer(async (req, res) => {
    if (req.headers['x-pose-token'] !== token) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      return;
    }
    bumpIdle();
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (req.method === 'GET' && u.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, pid: process.pid, glMode, staticPort, startedAt, pageErrors: pageErrors.length }));
      return;
    }
    if (req.method === 'POST' && u.pathname === '/stop') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, stopped: true }));
      setTimeout(() => { cleanup(); }, 20);
      return;
    }
    if (req.method === 'POST' && u.pathname === '/rpc') {
      try {
        const body = await readJson(req);
        const result = await (busyChain = busyChain.then(() => execRpcAction(page, body.method, body.params)));
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
      }
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
  });

  await new Promise((resolve, reject) => {
    rpcSrv.on('error', reject);
    rpcSrv.listen(0, '127.0.0.1', resolve);
  });
  const port = rpcSrv.address().port;
  fs.writeFileSync(STATE_FILE, JSON.stringify({ pid: process.pid, port, token, staticPort, glMode, startedAt }, null, 2));

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  browser.on('disconnected', () => { cleanup(); });
}

function readDaemonState() {
  try {
    if (!fs.existsSync(STATE_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (!data?.port || !data?.token) return null;
    return data;
  } catch {
    return null;
  }
}

function httpJson(port, token, method, pathname, body = null, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : JSON.stringify(body);
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path: pathname,
      timeout: timeoutMs,
      headers: {
        'x-pose-token': token,
        ...(payload != null ? { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) } : {}),
      },
    }, res => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(raw || '{}');
          if (res.statusCode >= 400 || parsed.ok === false) reject(new Error(parsed.error || `HTTP ${res.statusCode}`));
          else resolve(parsed);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('timeout', () => { req.destroy(new Error('CLI 请求超时')); });
    req.on('error', reject);
    if (payload != null) req.write(payload);
    req.end();
  });
}

async function probeDaemon() {
  const st = readDaemonState();
  if (!st) return null;
  try {
    const health = await httpJson(st.port, st.token, 'GET', '/health', null, 1500);
    return { ...st, health };
  } catch {
    return null;
  }
}

async function ensureDaemon() {
  const live = await probeDaemon();
  if (live) return live;
  try { fs.unlinkSync(STATE_FILE); } catch {}

  let exitedEarly = null;
  const child = spawn(process.execPath, [__filename, '__daemon'], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.once('exit', code => { exitedEarly = code ?? 1; });
  child.unref();

  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (exitedEarly != null) throw new Error(`渲染守护进程提前退出（exit ${exitedEarly}）`);
    const st = await probeDaemon();
    if (st) return st;
    await new Promise(r => setTimeout(r, 120));
  }
  throw new Error('等待渲染守护进程就绪超时（60s）');
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  const cmd = args.shift() || 'help';
  const flags = {};
  const pos = [];
  const VALUE_FLAGS = new Set([
    'json', 'recipe', 'out', 'inspect', 'mode', 'ratio', 'theme', 'art',
    'title', 'view', 'w', 'h', 'section', 'format', 'name', 'code-out', 'web-url',
    'gif', 'mp4', 'strip', 'frames-dir', 'fps', 'hold-start', 'hold-end', 'cols',
  ]);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-' || !a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('=');
    if (eq > 0) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
      continue;
    }
    const key = a.slice(2);
    if (VALUE_FLAGS.has(key)) {
      if (i + 1 >= args.length) throw new Error(`参数 --${key} 缺少取值`);
      flags[key] = args[++i];
    } else {
      flags[key] = true;
    }
  }
  return { cmd, pos, flags };
}

function loadRecipesFile() {
  if (!fs.existsSync(RECIPES_PATH)) return [];
  const raw = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  return Array.isArray(raw?.recipes) ? raw.recipes : [];
}

function mergeSpec(baseSpec, patchSpec) {
  if (!patchSpec) return structuredClone(baseSpec || {});
  const out = structuredClone(baseSpec || {});
  for (const [k, v] of Object.entries(patchSpec)) {
    if (['pose', 'poseDelta', 'hands', 'look', 'camera', 'rom', 'ik'].includes(k) && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = { ...(out[k] || {}), ...v };
      if (k === 'look' && v.wardrobe && typeof v.wardrobe === 'object') {
        out.look.wardrobe = { ...(out.look.wardrobe || {}), ...v.wardrobe };
      }
      if (k === 'look' && v.hair && typeof v.hair === 'object') {
        out.look.hair = { ...(out.look.hair || {}), ...v.hair };
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

function readInputSpec(pos, flags) {
  let baseSpec = null;
  let recipeMeta = null;
  if (flags.recipe) {
    const list = loadRecipesFile();
    recipeMeta = list.find(r => r.id === flags.recipe);
    if (!recipeMeta) throw new Error(`未找到动作配方: ${flags.recipe}（可用 recipes 命令查看列表）`);
    baseSpec = recipeMeta.spec || {};
  }
  let overrideSpec = null;
  if (flags.json) {
    overrideSpec = JSON.parse(String(flags.json).replace(/^\uFEFF/, ''));
  } else if (pos[0]) {
    const raw = pos[0] === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(pos[0]), 'utf8');
    overrideSpec = JSON.parse(raw.replace(/^\uFEFF/, ''));
  }
  const merged = mergeSpec(baseSpec, overrideSpec);
  return { spec: merged, recipeMeta };
}

function writePngFromDataUrl(outPath, dataUrl) {
  const m = String(dataUrl || '').match(/^data:image\/png;base64,(.+)$/);
  if (!m) throw new Error('渲染结果不是有效 PNG DataURL');
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.from(m[1], 'base64'));
  return abs;
}

function buildRenderOptions(flags, recipeMeta = null, defaultMode = null) {
  const mode = flags.mode || (flags.photo ? 'photo' : (defaultMode || 'view'));
  const opts = { mode };
  if (flags.theme) opts.theme = flags.theme;
  else if (recipeMeta?.photo?.theme && mode === 'photo') opts.theme = recipeMeta.photo.theme;
  if (flags.ratio) opts.ratio = flags.ratio;
  else if (recipeMeta?.photo?.ratio && mode === 'photo') opts.ratio = recipeMeta.photo.ratio;
  if (flags.art) opts.art = flags.art;
  if (flags.title) opts.title = flags.title;
  else if (recipeMeta?.title && (mode === 'photo' || mode === 'sheet')) opts.title = recipeMeta.title;
  if (flags.view) opts.view = flags.view;
  if (flags.w) opts.w = Number(flags.w);
  if (flags.h) opts.h = Number(flags.h);
  if (flags.hires) opts.hiRes = true;
  if (flags['keep-cam']) opts.keepCam = true;
  if (flags['no-frame']) opts.frame = false;
  if (flags.transparent) opts.transparent = true;
  if (flags.anno) opts.anno = true;
  return opts;
}

function summarizeSchema(desc, section = 'summary') {
  if (section === 'all') return desc;
  if (section === 'joints') return { coordinateSystem: desc.coordinateSystem, joints: desc.joints, hands: desc.hands };
  if (section === 'bases') return { bases: desc.bases, views: desc.views };
  if (section === 'look') {
    return {
      art: desc.art,
      scenes: desc.scenes,
      photoThemes: desc.photoThemes,
      photoRatios: desc.photoRatios,
      wardrobe: desc.wardrobe,
      hair: desc.hair,
      face: desc.face,
    };
  }
  return {
    version: desc.version,
    coordinateSystem: desc.coordinateSystem,
    bases: desc.bases.map(b => `${b.id}(${b.name})`),
    joints: desc.joints.map(j => ({ id: j.id, name: j.name, axes: j.axes, hinge: j.hinge || undefined })),
    handPresets: Object.keys(desc.hands.presets),
    artStyles: desc.art.map(a => `${a.id}(${a.name})`),
    scenes: desc.scenes.map(s => `${s.id}(${s.name})`),
    photoThemes: desc.photoThemes.map(t => `${t.id}(${t.name})`),
    photoRatios: desc.photoRatios,
    wardrobe: desc.wardrobe.available ? Object.fromEntries(Object.entries(desc.wardrobe.slots).map(([k, list]) => [k, list.map(i => `${i.id}(${i.name})`)])) : false,
    hair: { styles: desc.hair.styles.map(s => s.id), colors: desc.hair.colors.map(c => c.id), caps: desc.hair.caps.map(c => c.id) },
    facePresets: desc.face.presets.map(p => `${p.id}(${p.name})`),
    views: desc.views,
    romProfiles: desc.romProfiles,
  };
}

function printHelp() {
  console.log(`Pose Studio Agent CLI (tools/pose-cli.mjs)

用法:
  node tools/pose-cli.mjs <command> [options]

命令:
  status                    查看暖机渲染守护进程状态
  schema [--section ...]    输出模型关节/画风/场景/换装/发型/表情目录 (summary|joints|bases|look|all)
  recipes                   列出预置语义动作配方 (skills/pose-studio/references/recipes.json)
  apply [spec.json|-]       重置并应用声明式动作/造型/场景剧本 (--recipe <id> / --json '{...}')
  patch [delta.json|-]      在当前姿态基础上增量微调（极快热更新）
  inspect [--out sheet.png] 返回当前解剖/重心体检并可选导出 2x2 自检拼图
  render --out out.png      导出图片 (--mode photo|view|inspect|sheet)
  animate <seq.json>        加载多关键帧序列并渲染分步图解/GIF/MP4 (--strip/--gif/--mp4)
  export [--format ...]     导出结果 (share|asset|v5|kp2d|spec)
  stop                      关闭常驻渲染守护进程

常用渲染参数:
  --out <file.png>          输出图片路径
  --inspect <sheet.png>     同步输出 2x2 多角度自检拼图（AI 视觉检查用）
  --photo                   等价于 --mode photo（默认使用当前/配方场景与 3:4 构图）
  --mode <mode>             photo | view | inspect | sheet
  --theme <id>              dancehall | rooftop | court | stage | transparent | none
  --ratio <r>               3:4 | 1:1 | 16:9
  --title <text>            棚拍海报底部标题
  --hires                   高分辨率出图（如 1440x1920）
  --keep-cam                棚拍按当前相机机位与构图裁切（默认开）
  --no-frame                关闭棚拍底部海报脚签
  --code-out <file.txt>     保存 PS1. 分享码到文件
  --web-url <url>           网页交付链接前缀，默认 http://localhost:8000
  --no-daemon               单次临时起浏览器运行（不复用守护进程）`);
}

async function runWithBackend(flags, fn) {
  if (flags['no-daemon']) {
    const { server: staticSrv, port: staticPort } = await startStaticServer();
    const { browser, page, glMode } = await openBrowserPage(staticPort);
    try {
      const rpc = (method, params) => execRpcAction(page, method, params);
      return await fn(rpc, { glMode, daemon: false });
    } finally {
      try { await browser.close(); } catch {}
      try { staticSrv.close(); } catch {}
    }
  }
  const st = await ensureDaemon();
  const rpc = async (method, params) => (await httpJson(st.port, st.token, 'POST', '/rpc', { method, params })).result;
  return await fn(rpc, { glMode: st.glMode, pid: st.pid, daemon: true });
}

function summarizeReport(report, webBaseUrl) {
  const baseUrl = (webBaseUrl || 'http://localhost:8000').replace(/\/+$/, '');
  return {
    base: report.base,
    baseName: report.baseName,
    rom: report.rom,
    analysis: report.analysis,
    moved: report.moved,
    hands: report.hands,
    look: report.look,
    ...(report.warnings ? { warnings: report.warnings } : {}),
    shareCode: report.shareCode,
    webUrl: report.previewHash ? `${baseUrl}/${report.previewHash}` : null,
  };
}

async function main() {
  if (process.argv[2] === '__daemon') {
    await runDaemon();
    return;
  }

  const t0 = Date.now();
  const { cmd, pos, flags } = parseCliArgs(process.argv);
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'recipes') {
    const list = loadRecipesFile().map(r => ({
      id: r.id,
      title: r.title,
      tags: r.tags || [],
      description: r.description,
      base: r.spec?.base,
      look: r.spec?.look,
    }));
    console.log(JSON.stringify({ ok: true, count: list.length, recipes: list }, null, 2));
    return;
  }

  if (cmd === 'status') {
    const st = await probeDaemon();
    if (!st) {
      console.log(JSON.stringify({ ok: true, running: false }, null, 2));
      return;
    }
    const info = await httpJson(st.port, st.token, 'POST', '/rpc', { method: 'inspect', params: {} });
    console.log(JSON.stringify({
      ok: true,
      running: true,
      pid: st.pid,
      port: st.port,
      glMode: st.glMode,
      startedAt: st.startedAt,
      currentBase: info.result.base,
      currentLook: info.result.look,
    }, null, 2));
    return;
  }

  if (cmd === 'stop') {
    const st = await probeDaemon();
    if (!st) {
      try { fs.unlinkSync(STATE_FILE); } catch {}
      console.log(JSON.stringify({ ok: true, running: false, stopped: false }, null, 2));
      return;
    }
    await httpJson(st.port, st.token, 'POST', '/stop', {});
    console.log(JSON.stringify({ ok: true, stopped: true, pid: st.pid }, null, 2));
    return;
  }

  const out = await runWithBackend(flags, async (rpc, backend) => {
    if (cmd === 'schema') {
      const desc = await rpc('describe', {});
      return { backend, schema: summarizeSchema(desc, flags.section || 'summary') };
    }

    if (cmd === 'inspect') {
      const report = await rpc('inspect', {});
      const outputs = [];
      if (flags.out) {
        const rendered = await rpc('render', { options: buildRenderOptions({ ...flags, mode: flags.mode || 'inspect' }) });
        outputs.push({ kind: rendered.mode, path: writePngFromDataUrl(flags.out, rendered.dataUrl), width: rendered.width, height: rendered.height });
      }
      return { backend, ...summarizeReport(report, flags['web-url']), ...(outputs.length ? { outputs } : {}) };
    }

    if (cmd === 'apply' || cmd === 'patch') {
      const { spec, recipeMeta } = readInputSpec(pos, flags);
      const report = await rpc('applySpec', { spec, reset: cmd === 'apply' });
      const outputs = [];
      if (flags.out) {
        const rendered = await rpc('render', { options: buildRenderOptions(flags, recipeMeta, flags.photo ? 'photo' : 'photo') });
        outputs.push({ kind: rendered.mode, path: writePngFromDataUrl(flags.out, rendered.dataUrl), width: rendered.width, height: rendered.height });
      }
      if (flags.inspect) {
        const sheet = await rpc('render', { options: { mode: 'inspect', title: flags.title || recipeMeta?.title || undefined } });
        outputs.push({ kind: 'inspect', path: writePngFromDataUrl(flags.inspect, sheet.dataUrl), width: sheet.width, height: sheet.height });
      }
      if (flags['code-out'] && report.shareCode) {
        const abs = path.resolve(flags['code-out']);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, report.shareCode + '\n', 'utf8');
        outputs.push({ kind: 'shareCode', path: abs });
      }
      return { backend, ...summarizeReport(report, flags['web-url']), outputs };
    }

    if (cmd === 'render') {
      if (!flags.out) throw new Error('render 命令需要指定 --out <file.png>');
      const rendered = await rpc('render', { options: buildRenderOptions(flags, null, flags.photo ? 'photo' : 'view') });
      const saved = writePngFromDataUrl(flags.out, rendered.dataUrl);
      return { backend, output: { kind: rendered.mode, path: saved, width: rendered.width, height: rendered.height } };
    }

    if (cmd === 'animate') {
      const seqRaw = flags.json
        ? JSON.parse(String(flags.json).replace(/^\uFEFF/, ''))
        : pos[0]
          ? JSON.parse((pos[0] === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(pos[0]), 'utf8')).replace(/^\uFEFF/, ''))
          : null;
      if (!seqRaw) throw new Error('animate 命令需要传入序列 JSON 文件路径或 --json');

      const loadOpts = {};
      if (flags.fps) loadOpts.fps = Number(flags.fps);
      if (flags['hold-start'] != null) loadOpts.holdStartFrames = Number(flags['hold-start']);
      if (flags['hold-end'] != null) loadOpts.holdEndFrames = Number(flags['hold-end']);

      const seqInfo = await rpc('loadSequence', { seq: seqRaw, opts: loadOpts });
      const outputs = [];
      const baseOpts = buildRenderOptions(flags, null, 'photo');

      if (flags.strip) {
        const strip = await rpc('renderSequenceStrip', {
          opts: {
            mode: baseOpts.mode,
            theme: baseOpts.theme,
            art: baseOpts.art,
            title: baseOpts.title,
            cols: flags.cols ? Number(flags.cols) : undefined,
          },
        });
        outputs.push({ kind: 'strip', path: writePngFromDataUrl(flags.strip, strip.dataUrl), width: strip.width, height: strip.height });
      }

      if (flags.gif || flags.mp4 || flags['frames-dir']) {
        const keepFrames = !!flags['frames-dir'];
        const fDir = keepFrames ? path.resolve(flags['frames-dir']) : fs.mkdtempSync(path.join(os.tmpdir(), 'pose-seq-'));
        fs.mkdirSync(fDir, { recursive: true });
        try {
          let frameW = 0, frameH = 0;
          for (let i = 0; i < seqInfo.totalFrames; i++) {
            const fr = await rpc('renderSequenceFrame', {
              frameIdx: i,
              opts: { ...baseOpts, frame: !flags['no-frame'] && !!flags['keep-frame'] },
            });
            frameW = fr.width; frameH = fr.height;
            const fp = path.join(fDir, `frame_${String(i).padStart(4, '0')}.png`);
            writePngFromDataUrl(fp, fr.dataUrl);
          }
          if (keepFrames) outputs.push({ kind: 'frames', path: fDir, count: seqInfo.totalFrames, width: frameW, height: frameH });

          const pat = path.join(fDir, 'frame_%04d.png');
          const runFfmpeg = args => {
            const r = spawnSync('ffmpeg', args, { encoding: 'utf8', windowsHide: true });
            if (r.error) throw new Error(`执行 ffmpeg 失败: ${r.error.message}`);
            if (r.status !== 0) throw new Error(`ffmpeg 退出 ${r.status}: ${(r.stderr || '').slice(-400)}`);
          };

          if (flags.mp4) {
            const mp4Out = path.resolve(flags.mp4);
            fs.mkdirSync(path.dirname(mp4Out), { recursive: true });
            runFfmpeg(['-y', '-framerate', String(seqInfo.fps), '-i', pat, '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-movflags', '+faststart', mp4Out]);
            outputs.push({ kind: 'mp4', path: mp4Out, width: frameW, height: frameH, fps: seqInfo.fps, bytes: fs.statSync(mp4Out).size });
          }
          if (flags.gif) {
            const gifOut = path.resolve(flags.gif);
            fs.mkdirSync(path.dirname(gifOut), { recursive: true });
            runFfmpeg(['-y', '-framerate', String(seqInfo.fps), '-i', pat, '-vf', 'split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3', '-loop', '0', gifOut]);
            outputs.push({ kind: 'gif', path: gifOut, width: frameW, height: frameH, fps: seqInfo.fps, bytes: fs.statSync(gifOut).size });
          }
        } finally {
          if (!keepFrames) {
            try { fs.rmSync(fDir, { recursive: true, force: true }); } catch {}
          }
        }
      }

      return { backend, ...seqInfo, outputs };
    }

    if (cmd === 'export') {
      const format = flags.format || 'share';
      const exported = await rpc('export', { format, name: flags.name || '' });
      if (flags.out) {
        const abs = path.resolve(flags.out);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        const text = typeof exported.value === 'string' ? exported.value + '\n' : JSON.stringify(exported.value, null, 2) + '\n';
        fs.writeFileSync(abs, text, 'utf8');
        return { backend, format, path: abs };
      }
      return { backend, ...exported };
    }

    throw new Error(`未知命令: ${cmd}（运行 node tools/pose-cli.mjs help 查看用法）`);
  });

  console.log(JSON.stringify({ ok: true, elapsedMs: Date.now() - t0, ...out }, null, 2));
}

main().catch(err => {
  console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2));
  process.exit(1);
});

#!/usr/bin/env node
/**
 * tools/pose-cli.mjs — AI Agent 驱动 Pose Studio 的命令行与常驻暖机引擎
 *
 * 用法：
 *   node tools/pose-cli.mjs status
 *   node tools/pose-cli.mjs schema [--section summary|joints|fingers|world|camera|bases|look|body|audit|all]
 *   node tools/pose-cli.mjs recipes
 *   node tools/pose-cli.mjs apply [spec.json | - | --json '{...}'] [--recipe <id>] [--char next03|felt04|next06] [--face <preset>] [--out out.png] [...]
 *   node tools/pose-cli.mjs patch [delta.json | - | --json '{...}'] [--out out.png] [--inspect sheet.png] [...]
 *   node tools/pose-cli.mjs inspect [--out sheet.png]
 *   node tools/pose-cli.mjs render --out out.png [--mode photo|view|inspect|sheet] [...]
 *   node tools/pose-cli.mjs animate sequence.json [--char next03|felt04|next06] [--strip strip.png] [--mp4 video.mp4] [--gif loop.gif]
 *   node tools/pose-cli.mjs animate --clip SixStep [--variant yellow|black] [--strip strip.png]
 *   node tools/pose-cli.mjs mocap inspect <dir>
 *   node tools/pose-cli.mjs mocap run <dir> [--out-dir out] [--versions a,b,c] [--camera dynamic|fixed] [--sequence-only|--qa-only] [--char felt04] [--felt-mat ...] [--art ...] [--outfit ...]
 *   node tools/pose-cli.mjs export [--format share|asset|kp2d|spec] [--out file] [--name 标题]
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
import { readStudioFile, studioCode } from '../site/studio-files.js';

import { FELT04_TOP_IDS, FELT04_BOTTOM_IDS, FELT04_BOTTOM_MAP, FELT04_HAIR_IDS } from '../site/felt04-materials.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SITE_DIR = path.join(ROOT, 'site');
const PROP_DIR = process.env.POSE_STUDIO_PROPS_DIR
  ? path.resolve(process.env.POSE_STUDIO_PROPS_DIR) : path.join(SITE_DIR,'props');
// The installed CLI keeps imported props in a user directory. The private 06
// library may instead live alongside the checkout. Prefer an explicit file.
function propPath(name) {
  const file = path.join(PROP_DIR,name);
  return fs.existsSync(file) ? file : path.join(SITE_DIR,'props',name);
}
const NEXT06_INDEX = propPath('next06.json');
const NEXT06_MOCAP = 'Next 06 使用已有动作。先用 mocap run 目录 --char next03 --sequence-only 求解，再用 animate 序列.json --char next06 回放并检查接地。';
const RECIPES_PATH = path.join(ROOT, 'skills', 'pose-studio', 'references', 'recipes.json');
const WORKBENCH = { studio: 'next', body: 'next3', inspect: '0' };
const WEB_BASE = process.env.POSE_STUDIO_URL || 'http://127.0.0.1:8989/';
// Each repo and named batch owns its browser, even when several Agents render at once.
let session, STATE_FILE;
function selectSession(name) {
  if (typeof name !== 'string' || !name.trim()) throw new Error('--session 需要任务名');
  session = name;
  const scope = crypto.createHash('sha256').update(JSON.stringify([ROOT, session])).digest('hex').slice(0,24);
  STATE_FILE = path.join(os.tmpdir(), 'pose-studio-v4-' + scope + '.json');
}
const IDLE_MS = Math.max(30000, Number(process.env.POSE_CLI_IDLE_MS || 15 * 60 * 1000));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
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
        if (fp !== SITE_DIR && !fp.startsWith(SITE_DIR + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
        let target = /^\/props\/(?:[a-f0-9]{64}\.glb|next06\.json)$/.test(rel) ? propPath(path.basename(fp)) : fp;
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
      browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: mode.args });
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      const query = new URLSearchParams({ ...WORKBENCH, anim:'bboy-stand', clean:'1', mobile:'0' });
      await page.goto(`http://127.0.0.1:${staticPort}/?${query}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => window.__poseStudio?.ready && window.__poseStudio.agent && window.__ssOutline?.frames, null, { timeout: 45000 });
      const ok = await page.evaluate(() => {
        const s = window.__poseStudio, w = s.wardrobe, d = s.agent.describe();
        return d.version === 'pose-agent@4' && d.studio === 'next' && d.body === 'next3' &&
          w?.catalog.body === 'body-next3.glb' && !w.inspecting && !w.failedGarments.length &&
          w.selection.top === 'fitted-tee' && w.selection.bottom === 'loose-pants' && w.selection.footwear === 'flow-shoes' &&
          d.hair.available && d.face.available && !window.__ssOutline.lastErr;
      });
      if (!ok || pageErrors.length) throw new Error('V4 工作台或 Next 03 资源加载失败。' + pageErrors.join(' '));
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
      return await page.evaluate(async opts => {
        if (opts?.theme) await window.__poseStudio.photo?.ensureReady?.(opts.theme);
        return window.__poseStudio.agent.render(opts);
      }, params.options || {});
    case 'loadSequence':
      return await page.evaluate(({ seq, opts }) => window.__poseStudio.agent.loadSequence(seq, opts), params);
    case 'sampleSequenceFrames':
      return await page.evaluate(({start,count}) => window.__poseStudio.agent.sampleSequenceFrames(start,count), params);
    case 'renderSequenceFrame':
      return await page.evaluate(async ({ frameIdx, opts }) => {
        if (opts?.theme) await window.__poseStudio.photo?.ensureReady?.(opts.theme);
        return window.__poseStudio.agent.renderSequenceFrame(frameIdx, opts);
      }, params);
    case 'renderSequenceStrip':
      return await page.evaluate(async opts => {
        if (opts?.theme) await window.__poseStudio.photo?.ensureReady?.(opts.theme);
        return window.__poseStudio.agent.renderSequenceStrip(opts);
      }, params.opts || {});
    case 'export':
      return await page.evaluate(({ format, name }) => {
        const ps = window.__poseStudio;
        if (format === 'asset') return { format, value: ps.assetCode({ name: name || '' }) };
        if (format === 'kp2d') return { format, value: ps.keypoints2D() };
        if (format === 'spec') return { format, value: ps.agent.inspect().spec };
        if (format === 'world') return { format, value: ps.agent.inspect().spec.world ?? null };
        if (format === 'share') return { format, value: ps.exportCode() };
        throw new Error('未知导出格式 ' + format + '，可选 share、asset、spec、kp2d');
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
      res.end(JSON.stringify({ ok: true, pid: process.pid, glMode, staticPort, startedAt, pageErrors: pageErrors.length, animationAudit:2 }));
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
        const task = busyChain.then(() => execRpcAction(page, body.method, body.params));
        busyChain = task.catch(() => {}); // One rejected spec must not poison the next job.
        const result = await task;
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
  fs.writeFileSync(STATE_FILE, JSON.stringify({ pid: process.pid, port, token, staticPort, glMode, startedAt }, null, 2), {mode:0o600});
  if (process.connected) process.disconnect();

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
    env: { ...process.env, POSE_CLI_SESSION: session, POSE_STUDIO_PROPS_DIR: PROP_DIR },
    detached: true,
    stdio: ['ignore','ignore','ignore','ipc'],
    windowsHide: true,
  });
  child.on('message', message => { if (message.error) exitedEarly = message.error; });
  child.once('exit', code => { exitedEarly ??= code ?? 1; });
  child.channel.unref();
  child.unref();

  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (exitedEarly != null) throw new Error(`渲染进程未就绪，${exitedEarly}`);
    const st = await probeDaemon();
    if (st) return st;
    await new Promise(r => setTimeout(r, 120));
  }
  throw new Error('等待渲染进程就绪超时（120s）');
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  const cmd = args.shift() || 'help';
  const flags = {};
  const pos = [];
  const VALUE_FLAGS = new Set([
    'json', 'recipe', 'out', 'inspect', 'mode', 'ratio', 'theme', 'art', 'face',
    'hair', 'hair-color', 'cap',
    'char', 'character', 'variant', 'next06-look', 'clip', 'felt-mat', 'felt-material', 'felt-suit',
    'felt-top', 'felt-bottom', 'felt-top-color', 'felt-bottom-color',
    'felt-hair', 'felt-hair-color',
    'felt-shoes', 'felt-shoe-style', 'felt-shoe-color', 'felt-face',
    'outfit', 'top', 'bottom', 'footwear',
    'lens', 'roll', 'quality', 'blur', 'fx', 'body-preset', 'head-size',
    'title', 'view', 'w', 'h', 'section', 'format', 'name', 'code-out', 'web-url',
    'gif', 'mp4', 'strip', 'frames-dir', 'fps', 'hold-start', 'hold-end', 'cols',
    'session', 'spec-out', 'code-file', 'world', 'audit-out', 'reference', 'intent', 'repair-out',
  ]);
  const SWITCHES = new Set(['photo','hires','no-shadow','ground','keep-cam','no-frame','keep-frame','transparent','anno','floor','no-daemon','help']);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-' || !a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('=');
    const key = a.slice(2, eq > 0 ? eq : undefined);
    if (VALUE_FLAGS.has(key)) {
      const value = eq > 0 ? a.slice(eq + 1) : args[++i];
      if (!value || value.startsWith('--')) throw new Error(`参数 --${key} 缺少取值`);
      flags[key] = value;
    } else if (SWITCHES.has(key) && eq < 0) {
      flags[key] = true;
    } else throw new Error(`未知参数 ${a}，可运行 help 查看`);
  }
  for (const key of ['w','h','cols']) {
    if (key in flags && (!Number.isSafeInteger(+flags[key]) || +flags[key] < 1)) throw new Error('--'+key+' 需要正整数');
  }
  if (flags.mode && !['view','photo','inspect','sheet'].includes(flags.mode)) throw new Error('--mode 可用 view、photo、inspect、sheet');
  if (flags['head-size'] !== undefined || flags['body-preset']) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--head-size 和 --body-preset 只用于 apply、patch 和 animate');
    if (flags['head-size'] !== undefined && !/^[+-]?\d+$/.test(flags['head-size'])) throw new Error('--head-size 需要整数百分比，例如 -8');
  }
  if (flags.char && flags.character) throw new Error('--char 和 --character 只需传一个');
  if (flags.character) flags.char = flags.character;
  if (flags.char !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--char 只用于 apply、patch、animate 和 mocap run');
    const c = String(flags.char).toLowerCase();
    if (['next03','next3','native'].includes(c)) flags.char = 'next03';
    else if (['felt04','next04'].includes(c)) flags.char = 'felt04';
    else if (['next06','next6'].includes(c)) flags.char = 'next06';
    else throw new Error(`--char 无效: ${flags.char}，可选 next03、felt04、next06`);
  }
  if (flags.variant || flags['next06-look'] || flags.clip) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('Next 06 角色选项只用于 apply、patch、animate');
    if (flags.char && flags.char !== 'next06') throw new Error('--variant、--next06-look、--clip 仅用于 Next 06');
    if (flags.variant && !['yellow','black'].includes(flags.variant)) throw new Error('--variant 可选 yellow、black');
    if (flags.clip) {
      if (cmd !== 'animate') throw new Error('--clip 只用于 animate');
      if (flags.json || pos.length) throw new Error('--clip 与序列 JSON 只能选一个');
      flags.clip = ['SixStep','Flare'].find(name => name.toLowerCase() === flags.clip.toLowerCase());
      if (!flags.clip) throw new Error('--clip 可选 SixStep、Flare');
    }
    if (flags['next06-look']) {
      let value;
      try { value = JSON.parse(flags['next06-look']); }
      catch { throw new Error('--next06-look 需要合法的 JSON 对象，例如 {"eyes":"sharp"}'); }
      if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('--next06-look 需要 JSON 对象');
      flags['next06-look'] = value;
    }
    if (flags.variant || cmd !== 'patch') flags.char = 'next06';
  }
  if (flags.char === 'next06' || flags['next06-look']) checkNext06Flags(flags);
  if (flags['felt-mat'] && flags['felt-material']) throw new Error('--felt-mat 和 --felt-material 只需传一个');
  if (flags['felt-material']) flags['felt-mat'] = flags['felt-material'];
  if (flags['felt-mat'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-mat 只用于 apply、patch、animate 和 mocap run');
    const fm = String(flags['felt-mat']).toLowerCase();
    const alias = { felt:'wool-felt', wool:'wool-felt', suede:'flocked-suede', velvet:'flocked-suede', flocked:'flocked-suede', clay:'sculpt-clay', bisque:'sculpt-clay', wax:'soft-wax', silicone:'soft-wax' };
    const norm = alias[fm] || fm;
    if (!['wool-felt','flocked-suede','sculpt-clay','soft-wax'].includes(norm)) {
      throw new Error(`--felt-mat 无效: ${flags['felt-mat']}，可选 wool-felt、flocked-suede、sculpt-clay、soft-wax`);
    }
    if (flags.char === 'next03') throw new Error('--felt-mat 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-mat'] = norm;
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-suit'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-suit 只用于 apply、patch、animate 和 mocap run');
    const fsVal = String(flags['felt-suit']).toLowerCase();
    const sAlias = { none:'bare', naked:'bare', default:'bare', dragon:'bruce-lee', jumpsuit:'bruce-lee', kungfu:'bruce-lee', 'flow-dragon':'bruce-lee', yellow:'bruce-lee', short:'short-set', shorts:'short-set', long:'long-set' };
    const norm = sAlias[fsVal] || fsVal;
    if (!['bare','bruce-lee','short-set','long-set'].includes(norm)) throw new Error(`--felt-suit 无效: ${flags['felt-suit']}，可选 bare、bruce-lee、short-set、long-set`);
    if (flags.char === 'next03') throw new Error('--felt-suit 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    if (norm === 'short-set') {
      flags['felt-suit'] = 'bare';
      flags['felt-top'] ??= 'short-sleeve';
      flags['felt-bottom'] ??= 'shorts';
    } else if (norm === 'long-set') {
      flags['felt-suit'] = 'bare';
      flags['felt-top'] ??= 'long-sleeve';
      flags['felt-bottom'] ??= 'long-pants';
    } else {
      flags['felt-suit'] = norm;
    }
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-top'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-top 只用于 apply、patch、animate 和 mocap run');
    const ft = String(flags['felt-top']).toLowerCase();
    const tAlias = { short:'short-sleeve', tee:'short-sleeve', tshirt:'short-sleeve', 't-shirt':'short-sleeve', ss:'short-sleeve', long:'long-sleeve', ls:'long-sleeve', off:'none', bare:'none' };
    const norm = tAlias[ft] || ft;
    if (!FELT04_TOP_IDS.includes(norm)) throw new Error(`--felt-top 无效: ${flags['felt-top']}，可选 ${FELT04_TOP_IDS.join('、')}`);
    if (flags.char === 'next03') throw new Error('--felt-top 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-top'] = norm;
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-bottom'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-bottom 只用于 apply、patch、animate 和 mocap run');
    const fb = String(flags['felt-bottom']).toLowerCase();
    const bAlias = { short:'shorts', half:'shorts', long:'long-pants', pants:'long-pants', trousers:'long-pants', off:'none', bare:'none' };
    const norm = bAlias[fb] || fb;
    if (!FELT04_BOTTOM_IDS.includes(norm)) throw new Error(`--felt-bottom 无效: ${flags['felt-bottom']}，可选 ${FELT04_BOTTOM_IDS.join('、')}`);
    if (flags.char === 'next03') throw new Error('--felt-bottom 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-bottom'] = norm;
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  for (const ck of ['felt-top-color', 'felt-bottom-color']) {
    if (flags[ck] !== undefined) {
      if (!['apply','patch','animate'].includes(cmd)) throw new Error(`--${ck} 只用于 apply、patch、animate 和 mocap run`);
      const raw = String(flags[ck]).trim().replace(/^#/, '');
      if (!/^[0-9a-fA-F]{6}$/.test(raw) && !/^[0-9a-fA-F]{3}$/.test(raw)) {
        throw new Error(`--${ck} 无效: ${flags[ck]}，需要十六进制颜色如 #355c87`);
      }
      if (flags.char === 'next03') throw new Error(`--${ck} 仅用于 Next 04（--char felt04），不能与 --char next03 同用`);
      flags[ck] = '#' + (raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw).toLowerCase();
      if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
    }
  }
  const shoeStyleAlias = {
    'shell-toe':'shell-toe', superstar:'shell-toe', adidas:'shell-toe', shell:'shell-toe', shelltoe:'shell-toe',
    'aj1-low':'aj1-low', aj1:'aj1-low', jordan:'aj1-low', jordan1:'aj1-low', aj1low:'aj1-low', dunk:'aj1-low',
    'puma-suede':'puma-suede', puma:'puma-suede', suede:'puma-suede', pumasuede:'puma-suede', studio:'puma-suede', bboy:'puma-suede',
    'retro-runner':'retro-runner', runner:'retro-runner', bruce:'retro-runner', 'bruce-lee':'retro-runner', onitsuka:'retro-runner', kungfu:'retro-runner',
  };
  const shoeColorPresets = new Set([
    'classic-wb','white-red','black-gold','cream-green','white-royal','triple-white',
    'chicago','panda','unc','bred','shadow','mocha',
    'black-white','crimson-white','royal-white','forest-white','mocha-gum','sakura-cream',
    'bruce-yellow','classic-wr','navy-cream','stealth-black',
  ]);
  if (flags['felt-shoes'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-shoes 只用于 apply、patch、animate 和 mocap run');
    const fv = String(flags['felt-shoes']).toLowerCase();
    if (shoeStyleAlias[fv]) {
      if (flags.char === 'next03') throw new Error('--felt-shoes 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
      flags['felt-shoes'] = true;
      flags['felt-shoe-style'] ??= shoeStyleAlias[fv];
    } else if (['on','off','1','0','true','false','yes','no'].includes(fv)) {
      if (flags.char === 'next03') throw new Error('--felt-shoes 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
      flags['felt-shoes'] = ['on','1','true','yes'].includes(fv);
    } else {
      throw new Error(`--felt-shoes 无效: ${flags['felt-shoes']}，可选 on、off 或鞋款 shell-toe、aj1-low、puma-suede、retro-runner`);
    }
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-shoe-style'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-shoe-style 只用于 apply、patch、animate 和 mocap run');
    const norm = shoeStyleAlias[String(flags['felt-shoe-style']).toLowerCase()];
    if (!norm) throw new Error(`--felt-shoe-style 无效: ${flags['felt-shoe-style']}，可选 shell-toe、aj1-low、puma-suede、retro-runner`);
    if (flags.char === 'next03') throw new Error('--felt-shoe-style 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-shoe-style'] = norm;
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-shoe-color'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-shoe-color 只用于 apply、patch、animate 和 mocap run');
    const raw = String(flags['felt-shoe-color']).trim().toLowerCase();
    const hex = raw.replace(/^#/, '');
    if (shoeColorPresets.has(raw)) {
      flags['felt-shoe-color'] = raw;
    } else if (/^[0-9a-f]{6}$/.test(hex) || /^[0-9a-f]{3}$/.test(hex)) {
      flags['felt-shoe-color'] = '#' + (hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex);
    } else {
      throw new Error(`--felt-shoe-color 无效: ${flags['felt-shoe-color']}，请传配色 ID（如 chicago、panda、classic-wb、crimson-white）或十六进制色如 #c8242b`);
    }
    if (flags.char === 'next03') throw new Error('--felt-shoe-color 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-hair'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-hair 只用于 apply、patch、animate 和 mocap run');
    const fh = String(flags['felt-hair']).toLowerCase();
    const hAlias = { bald:'none', off:'none', '0':'none', false:'none', crew:'buzz', short:'buzz', on:'buzz', '1':'buzz', true:'buzz' };
    const norm = hAlias[fh] || fh;
    if (!FELT04_HAIR_IDS.includes(norm)) throw new Error(`--felt-hair 无效: ${flags['felt-hair']}，可选 ${FELT04_HAIR_IDS.join('、')}`);
    if (flags.char === 'next03') throw new Error('--felt-hair 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-hair'] = norm;
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-hair-color'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-hair-color 只用于 apply、patch、animate 和 mocap run');
    const raw = String(flags['felt-hair-color']).trim().toLowerCase();
    const hairNamed = { black:'#2b2833', brown:'#593b2c', blonde:'#cfa963', silver:'#cfd4de', navy:'#283b61', wine:'#6d2c3b', ashgreen:'#49685f', pink:'#cf7d94' };
    const hex = raw.replace(/^#/, '');
    if (hairNamed[raw]) flags['felt-hair-color'] = hairNamed[raw];
    else if (/^[0-9a-f]{6}$/.test(hex) || /^[0-9a-f]{3}$/.test(hex)) flags['felt-hair-color'] = '#' + (hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex);
    else throw new Error(`--felt-hair-color 无效: ${flags['felt-hair-color']}，请传颜色名（black/brown/blonde/silver/navy/wine/ashgreen/pink）或十六进制色如 #2b2833`);
    if (flags.char === 'next03') throw new Error('--felt-hair-color 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags['felt-face'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--felt-face 只用于 apply、patch、animate 和 mocap run');
    const ff = String(flags['felt-face']).toLowerCase();
    const fAlias = { dot:'bead', eyes:'bead', simple:'bead', on:'bead', '1':'bead', true:'bead', off:'none', '0':'none', false:'none' };
    const norm = fAlias[ff] || ff;
    if (!['none','bead'].includes(norm)) throw new Error(`--felt-face 无效: ${flags['felt-face']}，可选 none、bead`);
    if (flags.char === 'next03') throw new Error('--felt-face 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-face'] = norm;
    if (!flags.char && cmd !== 'patch') flags.char = 'felt04';
  }
  if (flags.face !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--face 只用于 apply、patch、animate 和 mocap run');
    const faceId = String(flags.face).toLowerCase();
    const validFaces = ['classic','smile','laugh','cool','effort','wink','surprise','blank','pout','furious','sob','cry'];
    if (!validFaces.includes(faceId)) {
      throw new Error(`--face 无效: ${flags.face}，可选 ${validFaces.join('、')}`);
    }
    flags.face = faceId;
  }
  if (flags.hair !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--hair 只用于 apply、patch、animate 和 mocap run');
    const hid = String(flags.hair).toLowerCase();
    const validHairs = ['spiky','buzz','mid','wolf','slick','curly','dreads','ekko','afro','bun','cap','beanie','none'];
    if (!validHairs.includes(hid)) throw new Error(`--hair 无效: ${flags.hair}，可选 ${validHairs.join('、')}`);
    flags.hair = hid;
  }
  if (flags['hair-color'] !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--hair-color 只用于 apply、patch、animate 和 mocap run');
    const hcid = String(flags['hair-color']).toLowerCase();
    const validHairCols = ['black','brown','blonde','silver','navy','wine','ashgreen','pink'];
    if (!validHairCols.includes(hcid)) throw new Error(`--hair-color 无效: ${flags['hair-color']}，可选 ${validHairCols.join('、')}`);
    flags['hair-color'] = hcid;
  }
  if (flags.cap !== undefined) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--cap 只用于 apply、patch、animate 和 mocap run');
    const raw = String(flags.cap).trim().toLowerCase();
    const validCaps = ['red','charcoal','navy','khaki','cream','forest'];
    if (validCaps.includes(raw)) flags.cap = raw;
    else if (/^#?[0-9a-f]{6}$/.test(raw)) flags.cap = '#' + raw.replace(/^#/, '');
    else throw new Error(`--cap 无效: ${flags.cap}，可选 ${validCaps.join('、')} 或六位十六进制色`);
  }
  if (flags.outfit || flags.top || flags.bottom || flags.footwear) {
    if (!['apply','patch','animate'].includes(cmd)) throw new Error('--outfit、--top、--bottom 和 --footwear 只用于 apply、patch 和 animate');
  }
  if (flags.quality || flags.blur || flags.fx || flags['no-shadow']) {
    if (!['apply','patch','animate','render','inspect'].includes(cmd) || (flags.mode && flags.mode !== 'photo')) {
      throw new Error('质量、景深、特效和阴影仅适用于 --mode photo');
    }
    if (flags.quality && !['2k','4k'].includes(flags.quality)) throw new Error('--quality 可用 2k、4k');
    if (flags.blur && !['auto','off','soft','cinema','burst'].includes(flags.blur)) throw new Error('--blur 可用 auto、off、soft、cinema、burst');
    if (flags.fx && !['none','cinema','poster','neon'].includes(flags.fx)) throw new Error('--fx 可用 none、cinema、poster、neon');
    flags.photo = true;
  }
  if (flags['keep-frame'] && flags['no-frame']) throw new Error('不能同时使用 --keep-frame 和 --no-frame');
  if (pos.length > 1 || (pos.length && flags.json)) throw new Error('请只传入一份 JSON，使用文件、- 或 --json');
  if (pos.length && !['apply','patch','animate','import-glb'].includes(cmd)) throw new Error('此命令不需要文件参数');
  if (flags.world && !['apply','patch','animate'].includes(cmd)) throw new Error('--world 只用于 apply、patch 和 animate');
  if (flags.lens && !['standard','wide','fisheye','panoramic','dof','impact'].includes(flags.lens)) {
    throw new Error('--lens 可用 standard、wide、fisheye、panoramic、dof、impact');
  }
  if (flags.roll != null && (!Number.isFinite(+flags.roll) || Math.abs(+flags.roll) > 28)) {
    throw new Error('--roll 须为 -28 到 28 之间的度数');
  }
  if (flags.ground && !['apply','patch'].includes(cmd)) throw new Error('--ground 只用于 apply 或 patch。动画请在着地的关键帧使用 ground:true');
  if (flags.floor && !['apply','patch','animate'].includes(cmd)) throw new Error('--floor 只用于 apply、patch 和 animate');
  if (flags.ratio && !['3:4','1:1','16:9'].includes(flags.ratio)) throw new Error('--ratio 可用 3:4、1:1、16:9');
  if (flags['code-file'] && !['apply','patch'].includes(cmd)) throw new Error('--code-file 只用于 apply 或 patch');
  if (flags.recipe && !['apply','patch'].includes(cmd)) throw new Error('--recipe 只用于 apply 或 patch');
  if (cmd === 'animate' && flags.out) throw new Error('animate 请指定 --strip、--frames-dir、--gif、--mp4 或 --spec-out');
  for (const key of ['inspect','code-out']) if (flags[key] && !['apply','patch'].includes(cmd)) {
    throw new Error('--'+key+' 只用于 apply 或 patch');
  }
  for (const key of ['spec-out','world','json']) if (flags[key] && !['apply','patch','animate'].includes(cmd)) {
    throw new Error('--'+key+' 只用于 apply、patch 或 animate');
  }
  for (const key of ['strip','mp4','gif','frames-dir','fps','hold-start','hold-end','cols','audit-out','reference','intent','repair-out']) if (flags[key] && cmd !== 'animate') {
    throw new Error('--'+key+' 只用于 animate');
  }
  if (flags['repair-out'] && !flags.reference) throw new Error('--repair-out 需要 --reference 逐帧目标');
  if (cmd === 'animate' && ['inspect','sheet'].includes(flags.mode)) throw new Error('动画请用 photo 或 view 模式，分步图使用 --strip');
  if (cmd === 'animate' && flags.view) throw new Error('动画机位请写在序列 camera 或 cameraTrack 中');
  if (cmd === 'export' && flags.format && !['spec','asset','share','world','kp2d'].includes(flags.format)) throw new Error('--format 可用 share、asset、spec、world、kp2d');
  // Keep source poses and editable exports distinct, including relative paths.
  const used = new Map();
  const keyFor = file => {
    // The installed skill may be a junction into this checkout. Resolve existing
    // aliases and hard links before comparing input/output paths.
    let abs = path.resolve(file);
    if (fs.existsSync(abs)) {
      const {dev,ino} = fs.statSync(abs,{bigint:true});
      if (ino) return dev + ':' + ino;
      abs = fs.realpathSync.native(abs);
    } else if (fs.existsSync(path.dirname(abs))) {
      abs = path.join(fs.realpathSync.native(path.dirname(abs)),path.basename(abs));
    }
    return process.platform === 'win32' ? abs.toLowerCase() : abs;
  };
  for (const file of [pos[0], flags['code-file'], flags.world, flags.reference, flags.intent, NEXT06_INDEX]) {
    if (file && file !== '-') used.set(keyFor(file),'输入文件');
  }
  for (const key of ['out','inspect','spec-out','code-out','strip','mp4','gif','audit-out','repair-out']) if (flags[key]) {
    const target = keyFor(flags[key]);
    if (used.has(target)) throw new Error('--'+key+' 与'+used.get(target)+' 指向同一文件，请另选输出路径');
    used.set(target,' --'+key);
  }
  for (const key of ['repair-out','audit-out']) {
    if (flags[key] && fs.existsSync(flags[key])) throw new Error('--'+key+' 需要新文件，不能覆盖已有文件');
  }
  return { cmd, pos, flags };
}

function loadRecipesFile() {
  if (!fs.existsSync(RECIPES_PATH)) return [];
  const raw = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  return Array.isArray(raw?.recipes) ? raw.recipes : [];
}

function mergeSpec(baseSpec, patchSpec) {
  const object = x => x && typeof x === 'object' && !Array.isArray(x);
  if (!object(patchSpec)) throw new Error('动作需要 JSON 对象');
  if (!object(baseSpec)) return patchSpec;
  const out = { ...baseSpec, ...patchSpec };
  for (const key of ['pose','poseDelta','hands','look','camera','rom','ik']) {
    if (object(patchSpec[key])) out[key] = { ...baseSpec[key], ...patchSpec[key] };
  }
  // A new preset replaces that side's recipe angles before per-digit edits.
  if (object(baseSpec.fingers) && (patchSpec.fingers === undefined || object(patchSpec.fingers))) {
    const fingers = { ...baseSpec.fingers, ...patchSpec.fingers };
    for (const side of ['left','right']) {
      if (Object.hasOwn(patchSpec.hands ?? {}, side)) {
        if (!Object.hasOwn(patchSpec.fingers ?? {}, side)) delete fingers[side];
      } else if (object(patchSpec.fingers?.[side])) {
        fingers[side] = { ...baseSpec.fingers[side], ...patchSpec.fingers[side] };
      }
    }
    if (Object.keys(fingers).length) out.fingers = fingers;
    else delete out.fingers;
  }
  const look = patchSpec.look, prev = baseSpec.look;
  if (object(look?.bodyShape)) {
    const shape = look.bodyShape;
    out.look.bodyShape = { ...(shape.preset === undefined ? prev?.bodyShape : {}), ...shape };
  }
  if (object(look?.hair)) out.look.hair = { ...prev?.hair, ...look.hair };
  if (object(look?.wardrobe)) {
    const w = look.wardrobe, old = w.look ? {} : prev?.wardrobe;
    out.look.wardrobe = { ...old, ...w };
    if (object(w.colors)) out.look.wardrobe.colors = { ...old?.colors, ...w.colors };
  }
  return out;
}

function next06Conflict(flags) {
  const other = ['head-size','body-preset','hair','hair-color','cap','face','outfit','top','bottom','footwear'];
  return Object.keys(flags).find(k => k.startsWith('felt-') || other.includes(k));
}

function checkNext06Flags(flags, variant = flags.variant) {
  const other = next06Conflict(flags);
  if (other) throw new Error('--'+other+' 不适用于 Next 06，运动黄人请用 --next06-look');
  if (variant === 'black' && (flags.art || flags['next06-look'])) throw new Error('黑衣战神为固定造型，不支持 --art 或 --next06-look');
  if (flags.art && !['original','court-ink'].includes(flags.art)) throw new Error('运动黄人的 --art 可选 original、court-ink');
}

function readNext06Clip(name) {
  if (!fs.existsSync(NEXT06_INDEX)) throw new Error('未找到本机 Next 06 素材索引，请恢复 next06.json 和对应 GLB，或运行 node tools/prepare-next06.mjs');
  const clip = JSON.parse(fs.readFileSync(NEXT06_INDEX,'utf8').replace(/^\uFEFF/,''))?.clips?.[name];
  if (!Array.isArray(clip?.keyframes) || !clip.keyframes.length || !clip.camera || !clip.fps) {
    throw new Error('本机 Next 06 素材索引缺少完整的 '+name+' 动作，请重新生成 next06.json');
  }
  // Keep the editable keys and the source timing. The renderer verifies them
  // against the local take before it uses any fitted animation channels.
  return {...clip, rom:clip.rom ?? {on:false,profile:'guard'}, next06Clip:name, camera:{state:clip.camera}};
}

function next06Spec(spec, flags, activeId) {
  const source = spec.look ?? {};
  const id = flags.variant ?? source.next06Id ?? activeId ?? 'yellow';
  checkNext06Flags(flags, id);
  // A recipe's scene travels with the motion. Its 03/04 wardrobe does not.
  const look = source.character === 'next06' ? {...source,next06Id:id} : {character:'next06',next06Id:id};
  if (source.scene !== undefined) look.scene = source.scene;
  if (flags.variant === 'black' && source.next06Id !== 'black') delete look.next06Look;
  else if (source.next06Look !== undefined) look.next06Look = source.next06Look;
  if (flags['next06-look'] || flags.art) {
    look.next06Look = {...look.next06Look, ...flags['next06-look'], ...(flags.art ? {style:flags.art} : {})};
  }
  return {...spec,look};
}

function addBodyFlags(spec, flags) {
  if ((flags.char ?? spec.look?.character) === 'next06') return next06Spec(spec,flags);
  if (flags['next06-look'] && spec.look?.character) throw new Error('--next06-look 仅用于运动黄人');
  let out = spec;
  if (flags.char && spec.look?.character === 'next06') {
    out = {...spec, look:{scene:spec.look.scene}};
    delete out.next06Clip;
  }
  if (flags.char) {
    out = mergeSpec(out, { look: { character: flags.char } });
  }
  if (flags['felt-mat']) {
    out = mergeSpec(out, { look: { feltMaterial: flags['felt-mat'] } });
  }
  if (flags['felt-suit']) {
    out = mergeSpec(out, { look: { feltSuit: flags['felt-suit'] } });
  }
  if (flags['felt-top']) {
    out = mergeSpec(out, { look: { feltTop: flags['felt-top'] } });
  }
  if (flags['felt-bottom']) {
    out = mergeSpec(out, { look: { feltBottom: flags['felt-bottom'] } });
  }
  if (flags['felt-top-color']) {
    out = mergeSpec(out, { look: { feltTopColor: flags['felt-top-color'] } });
  }
  if (flags['felt-bottom-color']) {
    out = mergeSpec(out, { look: { feltBottomColor: flags['felt-bottom-color'] } });
  }
  if (flags['felt-shoes'] !== undefined) {
    out = mergeSpec(out, { look: { feltShoes: flags['felt-shoes'] } });
  }
  if (flags['felt-shoe-style']) {
    out = mergeSpec(out, { look: { feltShoeStyle: flags['felt-shoe-style'] } });
  }
  if (flags['felt-shoe-color']) {
    out = mergeSpec(out, { look: { feltShoeColor: flags['felt-shoe-color'] } });
  }
  if (flags['felt-hair']) {
    out = mergeSpec(out, { look: { feltHair: flags['felt-hair'] } });
  }
  if (flags['felt-hair-color']) {
    out = mergeSpec(out, { look: { feltHairColor: flags['felt-hair-color'] } });
  }
  if (flags['felt-face']) {
    out = mergeSpec(out, { look: { feltFace: flags['felt-face'] } });
  }
  if (flags.face) {
    out = mergeSpec(out, { look: { face: flags.face } });
  }
  if (flags.hair || flags['hair-color'] || flags.cap) {
    if (flags.char === 'felt04') {
      if (FELT04_HAIR_IDS.includes(flags.hair)) out = mergeSpec(out, { look: { feltHair: flags.hair } });
      if (flags['hair-color']) out = mergeSpec(out, { look: { feltHairColor: flags['hair-color'] } });
    } else {
      out = mergeSpec(out, { look: { hair: {
        ...(flags.hair ? { style: flags.hair } : {}),
        ...(flags['hair-color'] ? { color: flags['hair-color'] } : {}),
        ...(flags.cap ? { cap: flags.cap } : {}),
      } } });
    }
  }
  const preset = flags['body-preset'], head = flags['head-size'];
  if (preset || head !== undefined) {
    out = mergeSpec(out, {look:{bodyShape:{
      ...(preset ? {preset} : {}), ...(head !== undefined ? {headSize:Number(head)} : {}),
    }}});
  }
  const wardrobe = {};
  if (flags.outfit) wardrobe.look = flags.outfit;
  if (flags.top) wardrobe.top = flags.top;
  if (flags.bottom) wardrobe.bottom = flags.bottom;
  if (flags.footwear) wardrobe.footwear = flags.footwear;
  if (Object.keys(wardrobe).length) {
    out = mergeSpec(out, { look: { wardrobe } });
  }
  return out;
}

function readJsonInput(pos, flags, purpose) {
  const raw = flags.json ?? fs.readFileSync(pos[0] === '-' ? 0 : path.resolve(pos[0]), 'utf8');
  return readStudioFile(raw, purpose);
}

function addWorld(spec,flags) {
  if (!flags.world) return;
  if (spec.world!==undefined) throw new Error('--world 与 JSON 中的 world 只能选一个');
  const input=readStudioFile(fs.readFileSync(path.resolve(flags.world),'utf8'), 'world');
  if (input && Object.hasOwn(input,'world')) {
    spec.world=input.world;
    if (input.look?.scene) spec.look={scene:input.look.scene,...spec.look};
  } else spec.world=input;
}

async function importProp(file) {
  if (!file || !/\.glb$/i.test(file)) throw new Error('import-glb 需要本地 .glb 文件');
  const {validateGLB,MAX_GLB_BYTES}=await import('../site/world-objects.js');
  const stat=fs.statSync(file);
  if (!stat.isFile() || stat.size>MAX_GLB_BYTES) throw new Error('仅限 32 MiB 以内的 GLB 文件');
  const data=fs.readFileSync(file);
  validateGLB(data);
  const sha256=crypto.createHash('sha256').update(data).digest('hex');
  const src='props/'+sha256+'.glb';
  const target=path.join(PROP_DIR,sha256+'.glb');
  fs.mkdirSync(path.dirname(target),{recursive:true});
  if (fs.existsSync(target)) {
    if (!fs.readFileSync(target).equals(data)) throw new Error('资源文件已存在且内容不符，未覆盖');
  } else fs.writeFileSync(target,data,{flag:'wx'});
  return {src,sha256,bytes:data.length,object:{id:'prop',type:'glb',src}};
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
  const overrideSpec = flags.json || pos[0] ? readJsonInput(pos,flags,'apply') : {};
  if (baseSpec && overrideSpec.code) throw new Error('含分享码的输入不能与 --recipe 并用');
  if (flags['code-file']) {
    if (baseSpec || overrideSpec?.code) throw new Error('--code-file 与配方或 spec.code 不能并用');
    overrideSpec.code = studioCode(fs.readFileSync(path.resolve(flags['code-file']), 'utf8'));
  }
  const merged = addBodyFlags(mergeSpec(baseSpec, overrideSpec), flags);
  if (flags.ground) merged.ground = true;
  addWorld(merged,flags);
  // Overrides on an authoring command must survive into the share code and
  // inspection sheet. Alpha is an output property, never a live scene.
  if (flags.art || (flags.theme && flags.theme !== 'transparent')) {
    merged.look ??= {};
    if (flags.art && merged.look.character !== 'next06') merged.look.art = flags.art;
    if (flags.theme && flags.theme !== 'transparent') merged.look.scene = flags.theme;
  }
  if (flags.view || flags.lens || flags.roll != null || flags.floor) {
    merged.camera = { ...(merged.camera && typeof merged.camera === 'object' ? merged.camera : {}) };
    if (flags.view) {
      delete merged.camera.state;
      delete merged.camera.position;
      delete merged.camera.target;
      delete merged.camera.focus;
      merged.camera.view = flags.view;
    }
    if (flags.lens) merged.camera.lens = flags.lens;
    if (flags.roll != null) merged.camera.roll = Number(flags.roll);
    if (flags.floor) merged.camera.floor = merged.camera.floor ?? true;
  }
  return { spec: merged, recipeMeta };
}

function saveSpec(file, spec, kind = 'spec') {
  const abs = path.resolve(file);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(spec, null, 2) + '\n', {flag:kind === 'spec' ? 'w' : 'wx'});
  return { kind, path: abs };
}

function writePngFromDataUrl(outPath, dataUrl) {
  const m = String(dataUrl || '').match(/^data:image\/png;base64,(.+)$/);
  if (!m) throw new Error('渲染结果不是有效 PNG DataURL');
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.from(m[1], 'base64'));
  return abs;
}

function buildRenderOptions(flags, recipeMeta = null, defaultMode = null, look = null) {
  const mode = flags.mode || (flags.photo ? 'photo' : (defaultMode || 'view'));
  const opts = { mode };
  if (flags.transparent && mode === 'photo') opts.theme = 'transparent';
  else if (flags.theme) opts.theme = flags.theme;
  if (flags.ratio) opts.ratio = flags.ratio;
  else if (recipeMeta?.photo?.ratio && mode === 'photo') opts.ratio = recipeMeta.photo.ratio;
  if (flags.art && look?.character !== 'next06') opts.art = flags.art;
  if (flags.lens) opts.lens = flags.lens;
  if (flags.roll != null) opts.roll = Number(flags.roll);
  if (flags.title) opts.title = flags.title;
  else if (recipeMeta?.title && (mode === 'photo' || mode === 'sheet')) opts.title = recipeMeta.title;
  if (flags.view) opts.view = flags.view;
  if (flags.w) opts.w = Number(flags.w);
  if (flags.h) opts.h = Number(flags.h);
  if (flags.hires || flags.quality) opts.hiRes = true;
  for (const key of ['quality','blur','fx']) if (flags[key]) opts[key] = flags[key];
  if (flags['no-shadow']) opts.shadow = false;
  if (flags['keep-cam']) opts.keepCam = true;
  if (flags['no-frame']) opts.frame = false;
  else if (flags['keep-frame'] || flags.title) opts.frame = true;
  if (flags.transparent) opts.transparent = true;
  if (flags.anno) opts.anno = true;
  return opts;
}

function summarizeSchema(desc, section = 'summary') {
  if (!['summary','look','body','bases','joints','fingers','world','camera'].includes(section)) throw new Error('--section 可用 summary、joints、fingers、world、camera、bases、look、body、audit、all');
  if (section === 'body') return { body: desc.body, bodyShape: desc.bodyShape };
  if (section==='world' || section==='camera') return {coordinateSystem:desc.coordinateSystem,
    ...(section==='world'?{world:desc.world}:{camera:desc.camera,cameraTrack:desc.cameraTrack}),
    joints:desc.joints.map(j=>j.id)};
  if (section === 'fingers') return { hands: desc.hands, fingers: desc.fingers };
  if (section === 'joints') return { coordinateSystem: desc.coordinateSystem, joints: desc.joints, hands: desc.hands, fingers: desc.fingers, ik: desc.ik, romProfiles: desc.romProfiles };
  if (section === 'bases') return { bases: desc.bases, views: desc.views };
  if (section === 'look') {
    return {
      defaults: desc.defaults.look,
      characters: desc.characters,
      feltMaterials: desc.feltMaterials,
      feltSuits: desc.feltSuits,
      feltTops: desc.feltTops,
      feltBottoms: desc.feltBottoms,
      feltHairs: desc.feltHairs,
      feltShoeStyles: desc.feltShoeStyles,
      feltFaces: desc.feltFaces,
      bodyShape: desc.bodyShape, photo: desc.photo,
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
    studio: desc.studio, body: desc.body, character: desc.character, characters: desc.characters?.map(c => `${c.id}(${c.name})`), feltMaterials: desc.feltMaterials?.map(m => `${m.id}(${m.name})`), feltSuits: desc.feltSuits?.map(u => `${u.id}(${u.name})`), feltTops: desc.feltTops?.map(t => `${t.id}(${t.name})`), feltBottoms: desc.feltBottoms?.map(b => `${b.id}(${b.name})`), feltShoeStyles: desc.feltShoeStyles?.map(sh => `${sh.id}(${sh.name})`), feltFaces: desc.feltFaces, defaults: desc.defaults, ik: desc.ik,
    coordinateSystem: desc.coordinateSystem,
    bases: desc.bases.map(b => `${b.id}(${b.name})`),
    joints: desc.joints.map(j => ({ id: j.id, name: j.name, axes: j.axes, hinge: j.hinge || undefined })),
    handPresets: Object.keys(desc.hands.presets),
    bodyPresets: desc.bodyShape?.presets?.map(({id,name}) => ({id,name})),
    world:desc.world?.objects?.types, camera:desc.camera, cameraTrack:!!desc.cameraTrack,
    lenses: desc.camera?.lenses?.map(l => `${l.id}(${l.name})`),
    fingers: desc.fingers,
    artStyles: desc.art.map(a => `${a.id}(${a.name})`),
    scenes: desc.scenes.map(s => `${s.id}(${s.name})`),
    photoThemes: desc.photoThemes.map(t => `${t.id}(${t.name})`),
    photoRatios: desc.photoRatios,
    wardrobe: desc.wardrobe.available ? Object.fromEntries(Object.entries(desc.wardrobe.slots).map(([k, list]) => [k, list.map(i => `${i.id}(${i.name})`)])) : false,
    outfits: desc.wardrobe.palettes.looks.map(({id,name}) => ({id,name})),
    hair: { styles: desc.hair.styles.map(s => s.id), colors: desc.hair.colors.map(c => c.id) },
    facePresets: desc.face.presets.map(p => `${p.id}(${p.name})`),
    views: desc.views,
    romProfiles: desc.romProfiles,
  };
}

const compression = FELT04_BOTTOM_MAP.compression;
const compressionHelp = `${compression.name}，默认深青黑 ${compression.defaultColor}。${compression.sub}`;

function printHelp() {
  console.log(`Pose Studio V4 · Next 03 / Next 04 / Next 06   node tools/pose-cli.mjs <命令> [选项]

  --version                     显示工作台与 CLI 的包版本
  hub help                      探索、搜索、获取 Pose Hub 的动作参考和可编辑素材
  doctor [--offline]            检查安装、渲染器、编码器及素材目录
  studio [--author] [--port N]  启动仅本机工作台，--author 需要本机签名授权
  recipes                       列出配方
  schema [--section summary|joints|fingers|world|camera|bases|look|body|audit|all]
  import-glb 模型.glb           校验并复制到本机道具目录，返回可用于 world.objects 的 src
  --world 场地.json             apply / patch / animate 共用场地，patch 按 id 合并
  apply [spec.json|-]           使用新版默认值，可加 --recipe ID 或 --code-file 文件
  --ground                      只沿竖直方向移动静态姿势到地面，腾空动作请省略
  --char next03|felt04|next06   apply、patch、animate 可切换人物，默认 next03。Next 06 依赖本机 next06.json 和两份 GLB
  --variant yellow|black        Next 06 运动黄人（默认）或黑衣战神（固定造型）
  --next06-look JSON对象        黄人配色 body、shorts、accent、shoes 用 #RRGGBB，眼神 eyes 可选 focus、calm、sharp、closed、none
                                tilt 为 -15..15，openness 为 0.35..1.45，style 也可用 --art original|court-ink 设置
  --felt-mat <ID>               Next 04 专属 4 种零接缝融接材质：wool-felt（默认，米白针毡羊毛+卷曲飞毛）| flocked-suede | sculpt-clay | soft-wax
  --felt-suit <bare|bruce-lee|short-set|long-set>   Next 04 快捷套装（bare 素体，bruce-lee 功夫连体，short-set 短袖短裤，long-set 长袖长裤）
  --felt-top <none|short-sleeve|long-sleeve|mock-neck|cropped-jacket|wrap-top> --felt-bottom <${FELT04_BOTTOM_IDS.join('|')}>   Next 04 贴身及修身时装混搭
  --felt-bottom compression     ${compressionHelp}
  --felt-top-color <#RRGGBB> --felt-bottom-color <#RRGGBB>   Next 04 上装/下装主色
  --felt-hair <none|buzz|spiky|dreads|quiff|curls|topknot|twin-buns> [--felt-hair-color <#RRGGBB|颜色名>] Next 04 光头、圆寸及立体发型，四种人体材质下发型均为毛毡
  --felt-shoes <on|off|鞋款ID>  Next 04 外置 3D 球鞋开关（也可直接传 shell-toe|aj1-low|puma-suede|retro-runner）
  --felt-shoe-style <ID>        Next 04 经典球鞋款式（材质随本体自动同步）：shell-toe（贝壳头）| aj1-low（AJ1低帮）| puma-suede（PUMA Suede）| retro-runner（功夫跑鞋）
  --felt-shoe-color <ID|#HEX>   Next 04 球鞋多配色预设（如 classic-wb/chicago/panda/unc/bred/black-white/crimson-white/mocha-gum）或任意 #RRGGBB 改色
  --felt-face <none|bead>       Next 04 五官开关（none 素面 / bead 豆豆眼漫画表情；传 --face 或 look.face 会自动开启五官）
  --face <preset>               快捷设置 12 套漫画表情（Next 03 与 Next 04 通用）：classic|smile|laugh|cool|effort|wink|surprise|blank|pout|furious|sob|cry
  --hair <style> [--hair-color <ID>] [--cap <ID|#HEX>]   Next 03 12 款 3D 发型与帽子快捷设置（spiky|buzz|mid|wolf|slick|curly|dreads|ekko|afro|bun|cap|beanie|none）
  --body-preset ID --head-size -8    Next 03 体型预设与头部百分比。完整参数见 schema --section body
  --outfit 套装ID --top 上衣ID --bottom 下装ID --footwear 鞋ID    Next 03 快速指定穿搭（如 flow-dragon / puffer-jacket / court-af）
  patch [delta.json|-]          微调同一会话的造型和姿势（也支持 --json）
  inspect [--out 四视图.png]    检查角度、姿势、触地、重心、造型
  render --out 图.png           导出当前姿势，--mode view|photo|inspect|sheet
  export --format share|asset|spec|world|kp2d [--out 文件] [--name 标题]
  animate 序列.json             --strip 图.png [--cols N] --mp4 文件 --gif 文件
  animate --clip SixStep|Flare  读取 Next 06 本机校准六步或托马斯，保留源关键帧和机位
                                --frames-dir 目录 --fps 8..60（06 可到 120） --hold-start N --hold-end N
                                --spec-out 可编辑序列.json（含命令行覆盖的造型、机位与时间设置）
                                --audit-out 报告.json  逐帧回读关节、镜头、接地和限位
                                --intent 约束.json  --reference 目标序列.json  可分别使用，超差返回 2
                                --repair-out 新序列.json  根据逐帧 reference 自动补帧，复检通过才另存
                                schema --section audit 查看角度、离地、趋势、转向、接地顺序规则
                                约束格式见 skills/pose-studio/references/animation-audit.md
  mocap inspect <目录>          识别 MotionLab / SAM MHR127 动捕目录与已有产出
  mocap run <目录> [选项]       一键动捕重定向→真网格/ROM/QP精修→成片（支持 --out-dir、--versions a,b,c、
                                --camera dynamic|fixed、--ray-align 0..1、--auto-grab、--sequence-only、--qa-only、--hires、
                                --char next03|felt04、--felt-mat/--felt-suit/--felt-top/--felt-bottom/--felt-top-color/--felt-bottom-color/--felt-shoes/--felt-shoe-style/--felt-shoe-color/--felt-face、
                                --face、--look-json 与 --art/--scene/--outfit/--top/--bottom/--footwear）
  status | stop                 查看或停止指定的后台会话

  --session 任务名              多个 Agent 分开制作，默认读取 POSE_CLI_SESSION 或 default
  --no-daemon                   独立运行一次，不保留现场
  --out 图.png --inspect 四视图.png --code-out 分享码.txt --spec-out 复用.json  (apply/patch)
  --photo --theme dancehall|rooftop|court|stage|battle-stage|graffiti-cypher|neon-block|felt-stage|suede-dohyo|transparent
  --art 画风ID                  Next 03 共 18 种画风（含 vinyl-toy 潮玩搪胶、wool-felt 手工毛毡等，见 schema --section look）
  --lens standard|wide|fisheye|panoramic|dof|impact --roll -28..28 --floor
  --ratio 3:4|1:1|16:9 --hires --keep-cam --no-frame|--keep-frame --title 标题
  --quality 2k|4k --blur auto|off|soft|cinema|burst --fx none|cinema|poster|neon --no-shadow
  --view front|right|back|left|top|q34|video --w 宽 --h 高 --transparent --anno  (view)
  --web-url 工作台地址          网页链接前缀，默认 ${WEB_BASE}
  --json JSON对象               也可将 UTF-8 文件路径或 - 传给 apply、patch、animate
  apply / patch 可直接读取工作台下载的姿势、静态工程或包含分享码的 V5 JSON。
  动画需要序列 JSON 或 --clip。MP4 和 GIF 需要 ffmpeg。静态图与分步图不需要 ffmpeg。

  node tools/pose-cli.mjs apply --recipe studio-stand --head-size -8 --no-daemon --out out/stand.png --inspect out/check.png
  node tools/pose-cli.mjs apply --char next06 --art court-ink --next06-look '{"eyes":"sharp"}' --out out/athlete.png
  node tools/pose-cli.mjs animate --clip SixStep --variant yellow --art court-ink --strip out/step.png --spec-out out/step.json
  node tools/pose-cli.mjs animate --clip Flare --variant black --mp4 out/flare.mp4
  node tools/pose-cli.mjs apply --recipe vinyl-toy-puffer --art vinyl-toy --no-daemon --out out/toy.png
  node tools/pose-cli.mjs apply --recipe studio-stand --char felt04 --felt-mat soft-wax --felt-top none --felt-bottom compression --felt-hair spiky --face smile --ground --no-daemon --out out/felt04/compression.png --spec-out out/felt04/compression.json
  node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat wool-felt --felt-top short-sleeve --felt-top-color "#c2483c" --felt-bottom shorts --felt-bottom-color "#282e38" --face laugh --theme felt-stage --ground --no-daemon --out out/felt04-solid.png
  node tools/pose-cli.mjs apply --recipe stage-airchair --char felt04 --felt-mat flocked-suede --felt-suit bruce-lee --face effort --theme felt-stage --ground --no-daemon --out out/felt04-bruce.png
  node tools/pose-cli.mjs animate skills/pose-studio/references/webster-flip.json --char felt04 --felt-mat wool-felt --felt-suit long-set --felt-top-color "#2f598a" --felt-bottom-color "#1d222b" --face cool --theme felt-stage --no-daemon --strip out/felt04-flip.png
  node tools/pose-cli.mjs mocap inspect "F:/path/to/delivery"
  node tools/pose-cli.mjs mocap run "F:/path/to/delivery" --out-dir out/mocap/clip --char felt04 --felt-mat wool-felt --felt-suit short-set --face smile --scene felt-stage --qa-only`);
}

function printMocapHelp() {
  console.log(`Pose Studio V4 · RGB MoCap → Next 03 / Next 04 通用动捕管线

  node tools/pose-cli.mjs mocap inspect <目录>
    扫描 MotionLab (motion.json + 可选 camera.json / mhr127-camera.json / full52.json / keypoints70.json)
    或 SAM 3D Body (native/mhr127.json) 目录与已有输出目录，返回结构化 JSON。

  node tools/pose-cli.mjs mocap run <源目录> [选项]
    自动识别动捕格式，完成体型比例拟合、30 指与动态焦距/运镜重定向、真网格/IK/ROM/QP 精修及可选成片渲染。
    常用选项：
      --out-dir <目录>        输出目录（默认同级 <名称>-next03 或 <名称>-felt04，保留原始数据不动）
      --versions <a,b,c>      MotionLab 版本列表（默认有 camera.json 时仅 c；填 a,b,c 生成三版与四宫格对比 MP4）
      --camera <dynamic|fixed> 版本 C 跟随原片机位（默认，有固定构图则保留）或使用固定全景；无 camera.json 时回退全景
      --ray-align <0..1>      运动镜头构图纠偏权重，默认 1.0（设为 0 可关闭）
      --auto-grab             启用手抓脚防穿模 IK（定格抓脚动作按需开启）
      --sequence-only         仅输出可编辑序列 JSON（跳过 Pass 3 MP4 渲染，便于立即进工作台或 animate）
      --qa-only               输出序列 JSON + 质检拼图（跳过完整 MP4 渲染）
      --hires                 高清 MP4 渲染
      --look-json <文件>      传入完整 look JSON 覆盖默认造型
      --char <next03|felt04>  指定渲染人物模型（默认 next03；felt04 为独立 Next 04 融接素体）
                              ${NEXT06_MOCAP}
      --felt-mat <ID>         Next 04 专属融接材质（wool-felt|flocked-suede|sculpt-clay|soft-wax）
      --felt-suit <ID>        Next 04 快捷套装（bare|bruce-lee|short-set|long-set）
      --felt-top <ID>         Next 04 上装（none|short-sleeve|long-sleeve|mock-neck|cropped-jacket|wrap-top）
      --felt-bottom <ID>      Next 04 下装（${FELT04_BOTTOM_IDS.join('|')}）
      --felt-bottom compression  ${compressionHelp}
      --felt-top-color <HEX> / --felt-bottom-color <HEX>   Next 04 上装/下装主色（如 #c2483c）
      --felt-hair <none|buzz|spiky|dreads|quiff|curls|topknot|twin-buns> / --felt-hair-color <HEX|ID> Next 04 光头、圆寸及立体发型，四种人体材质下发型均为毛毡
      --felt-shoes <on|off|ID> Next 04 外置 3D 球鞋开关（或直接传 shell-toe|aj1-low|puma-suede|retro-runner）
      --felt-shoe-style <ID>  Next 04 经典球鞋款式（材质随本体自动同步）：shell-toe|aj1-low|puma-suede|retro-runner
      --felt-shoe-color <ID>  Next 04 球鞋配色预设（如 classic-wb/chicago/panda/crimson-white）或 #RRGGBB 改色
      --felt-face <none|bead> Next 04 五官开关（传 --face 会自动开启）
      --face <preset>         快捷设置 12 套漫画表情（Next 03 / Next 04 通用，如 smile|laugh|cool|effort）
      --hair <style> / --hair-color <ID> / --cap <ID|#HEX>   Next 03 12 款 3D 发型与帽子快捷设置
      --art <ID>              Next 03 18 种画风之一（如 wool-felt、vinyl-toy、court-ink）
      --scene / --theme <ID>  指定 9 个 3D 实景之一（如 suede-dohyo、felt-stage、stage、dancehall）
      --outfit <套装ID>       Next 03 穿搭预设（如 flow-dragon、flow-03、flow-sprint、flow-warmup）
      --top / --bottom / --footwear <单品ID>   Next 03 单件覆盖穿搭`);
}

async function runMocapCommand(argv) {
  const t0 = Date.now();
  const sub = argv[0];
  if (!sub || sub === 'help' || sub === '--help' || sub === '-h') {
    printMocapHelp();
    return;
  }
  const { inspectDirectory, checkMocapOutput, mocapRig } = await import('./mocap/server-api.mjs');
  if (sub === 'inspect') {
    const dir = argv[1];
    if (!dir) throw new Error('mocap inspect 需要提供动捕数据目录路径');
    const info = inspectDirectory(dir);
    console.log(JSON.stringify({ ...info, elapsedMs: Date.now() - t0 }, null, 2));
    return;
  }
  const rest = sub === 'run' ? argv.slice(1) : argv;
  const valFlags = new Set(['out-dir', 'versions', 'camera', 'camera-mode', 'ray-align', 'look-json', 'char', 'character', 'felt-mat', 'felt-material', 'felt-suit', 'felt-top', 'felt-bottom', 'felt-top-color', 'felt-bottom-color', 'felt-hair', 'felt-hair-color', 'felt-shoes', 'felt-shoe-style', 'felt-shoe-color', 'felt-face', 'face', 'hair', 'hair-color', 'cap', 'art', 'scene', 'theme', 'outfit', 'top', 'bottom', 'footwear']);
  const boolFlags = new Set(['auto-grab', 'sequence-only', 'qa-only', 'hires', 'help']);
  const flags = {};
  const pos = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '-h') { flags.help = true; continue; }
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (boolFlags.has(k)) { flags[k] = true; continue; }
      if (valFlags.has(k)) {
        if (i + 1 >= rest.length) throw new Error(`选项 --${k} 缺少参数值`);
        flags[k] = rest[++i];
        continue;
      }
      throw new Error(`mocap 未知选项: ${a}（运行 node tools/pose-cli.mjs mocap help 查看用法）`);
    }
    pos.push(a);
  }
  if (flags.help) {
    printMocapHelp();
    return;
  }
  if (!pos[0]) throw new Error('mocap run 需要提供动捕源目录路径');
  if (flags.camera !== undefined && flags['camera-mode'] !== undefined) throw new Error('--camera 和 --camera-mode 只需传一个');
  const camera = flags.camera ?? flags['camera-mode'] ?? 'dynamic';
  if (!['dynamic', 'fixed'].includes(camera)) throw new Error('--camera 仅支持 dynamic 或 fixed');
  if (flags['ray-align'] !== undefined) {
    const rv = Number(flags['ray-align']);
    if (!Number.isFinite(rv) || rv < 0 || rv > 1) throw new Error('--ray-align 必须是 0 到 1 之间的数值');
  }
  if (flags.versions !== undefined) {
    const vs = flags.versions.toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    if (!vs.length || vs.some(v => !['a', 'b', 'c'].includes(v))) throw new Error('--versions 仅支持 a、b、c 的逗号组合');
  }
  if (flags.char && flags.character) throw new Error('--char 和 --character 只需传一个');
  if (flags.character) flags.char = flags.character;
  if (flags.char !== undefined) {
    const c = String(flags.char).toLowerCase();
    if (['next06','next6'].includes(c)) throw new Error(NEXT06_MOCAP);
    flags.char = mocapRig(c);
    if (!flags.char) throw new Error(`--char 无效: ${c}，可选 next03、felt04`);
  }
  if (flags['felt-mat'] && flags['felt-material']) throw new Error('--felt-mat 和 --felt-material 只需传一个');
  if (flags['felt-material']) flags['felt-mat'] = flags['felt-material'];
  if (flags['felt-mat'] !== undefined) {
    const fm = String(flags['felt-mat']).toLowerCase();
    const alias = { felt:'wool-felt', wool:'wool-felt', suede:'flocked-suede', velvet:'flocked-suede', flocked:'flocked-suede', clay:'sculpt-clay', bisque:'sculpt-clay', wax:'soft-wax', silicone:'soft-wax' };
    const norm = alias[fm] || fm;
    if (!['wool-felt', 'flocked-suede', 'sculpt-clay', 'soft-wax'].includes(norm)) {
      throw new Error(`--felt-mat 无效: ${flags['felt-mat']}，可选 wool-felt、flocked-suede、sculpt-clay、soft-wax`);
    }
    if (flags.char === 'next03') throw new Error('--felt-mat 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-mat'] = norm;
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-suit'] !== undefined) {
    const fsVal = String(flags['felt-suit']).toLowerCase();
    const sAlias = { none:'bare', dragon:'bruce-lee', jumpsuit:'bruce-lee', kungfu:'bruce-lee', 'flow-dragon':'bruce-lee', yellow:'bruce-lee', short:'short-set', shorts:'short-set', long:'long-set' };
    const norm = sAlias[fsVal] || fsVal;
    if (!['bare', 'bruce-lee', 'short-set', 'long-set'].includes(norm)) throw new Error(`--felt-suit 无效: ${flags['felt-suit']}，可选 bare、bruce-lee、short-set、long-set`);
    if (flags.char === 'next03') throw new Error('--felt-suit 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    if (norm === 'short-set') {
      flags['felt-suit'] = 'bare';
      flags['felt-top'] ??= 'short-sleeve';
      flags['felt-bottom'] ??= 'shorts';
    } else if (norm === 'long-set') {
      flags['felt-suit'] = 'bare';
      flags['felt-top'] ??= 'long-sleeve';
      flags['felt-bottom'] ??= 'long-pants';
    } else {
      flags['felt-suit'] = norm;
    }
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-top'] !== undefined) {
    const ft = String(flags['felt-top']).toLowerCase();
    const tAlias = { short:'short-sleeve', tee:'short-sleeve', tshirt:'short-sleeve', 't-shirt':'short-sleeve', ss:'short-sleeve', long:'long-sleeve', ls:'long-sleeve', off:'none', bare:'none' };
    const norm = tAlias[ft] || ft;
    if (!FELT04_TOP_IDS.includes(norm)) throw new Error(`--felt-top 无效: ${flags['felt-top']}，可选 ${FELT04_TOP_IDS.join('、')}`);
    if (flags.char === 'next03') throw new Error('--felt-top 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-top'] = norm;
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-bottom'] !== undefined) {
    const fb = String(flags['felt-bottom']).toLowerCase();
    const bAlias = { short:'shorts', half:'shorts', long:'long-pants', pants:'long-pants', trousers:'long-pants', off:'none', bare:'none' };
    const norm = bAlias[fb] || fb;
    if (!FELT04_BOTTOM_IDS.includes(norm)) throw new Error(`--felt-bottom 无效: ${flags['felt-bottom']}，可选 ${FELT04_BOTTOM_IDS.join('、')}`);
    if (flags.char === 'next03') throw new Error('--felt-bottom 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-bottom'] = norm;
    if (!flags.char) flags.char = 'felt04';
  }
  for (const ck of ['felt-top-color', 'felt-bottom-color']) {
    if (flags[ck] !== undefined) {
      const raw = String(flags[ck]).trim().replace(/^#/, '');
      if (!/^[0-9a-fA-F]{6}$/.test(raw) && !/^[0-9a-fA-F]{3}$/.test(raw)) {
        throw new Error(`--${ck} 无效: ${flags[ck]}，需要十六进制颜色如 #355c87`);
      }
      if (flags.char === 'next03') throw new Error(`--${ck} 仅用于 Next 04（--char felt04），不能与 --char next03 同用`);
      flags[ck] = '#' + (raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw).toLowerCase();
      if (!flags.char) flags.char = 'felt04';
    }
  }
  const shoeStyleAlias = {
    'shell-toe':'shell-toe', superstar:'shell-toe', adidas:'shell-toe', shell:'shell-toe', shelltoe:'shell-toe',
    'aj1-low':'aj1-low', aj1:'aj1-low', jordan:'aj1-low', jordan1:'aj1-low', aj1low:'aj1-low', dunk:'aj1-low',
    'puma-suede':'puma-suede', puma:'puma-suede', suede:'puma-suede', pumasuede:'puma-suede', studio:'puma-suede', bboy:'puma-suede',
    'retro-runner':'retro-runner', runner:'retro-runner', bruce:'retro-runner', 'bruce-lee':'retro-runner', onitsuka:'retro-runner', kungfu:'retro-runner',
  };
  const shoeColorPresets = new Set([
    'classic-wb','white-red','black-gold','cream-green','white-royal','triple-white',
    'chicago','panda','unc','bred','shadow','mocha',
    'black-white','crimson-white','royal-white','forest-white','mocha-gum','sakura-cream',
    'bruce-yellow','classic-wr','navy-cream','stealth-black',
  ]);
  if (flags['felt-shoes'] !== undefined) {
    const fv = String(flags['felt-shoes']).toLowerCase();
    if (shoeStyleAlias[fv]) {
      if (flags.char === 'next03') throw new Error('--felt-shoes 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
      flags['felt-shoes'] = true;
      flags['felt-shoe-style'] ??= shoeStyleAlias[fv];
    } else if (['on','off','1','0','true','false','yes','no'].includes(fv)) {
      if (flags.char === 'next03') throw new Error('--felt-shoes 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
      flags['felt-shoes'] = ['on','1','true','yes'].includes(fv);
    } else {
      throw new Error(`--felt-shoes 无效: ${flags['felt-shoes']}，可选 on、off 或鞋款 shell-toe、aj1-low、puma-suede、retro-runner`);
    }
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-shoe-style'] !== undefined) {
    const norm = shoeStyleAlias[String(flags['felt-shoe-style']).toLowerCase()];
    if (!norm) throw new Error(`--felt-shoe-style 无效: ${flags['felt-shoe-style']}，可选 shell-toe、aj1-low、puma-suede、retro-runner`);
    if (flags.char === 'next03') throw new Error('--felt-shoe-style 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-shoe-style'] = norm;
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-shoe-color'] !== undefined) {
    const raw = String(flags['felt-shoe-color']).trim().toLowerCase();
    const hex = raw.replace(/^#/, '');
    if (shoeColorPresets.has(raw)) {
      flags['felt-shoe-color'] = raw;
    } else if (/^[0-9a-f]{6}$/.test(hex) || /^[0-9a-f]{3}$/.test(hex)) {
      flags['felt-shoe-color'] = '#' + (hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex);
    } else {
      throw new Error(`--felt-shoe-color 无效: ${flags['felt-shoe-color']}，请传配色 ID 或十六进制色如 #c8242b`);
    }
    if (flags.char === 'next03') throw new Error('--felt-shoe-color 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-hair'] !== undefined) {
    const fh = String(flags['felt-hair']).toLowerCase();
    const hAlias = { bald:'none', off:'none', '0':'none', false:'none', crew:'buzz', short:'buzz', on:'buzz', '1':'buzz', true:'buzz' };
    const norm = hAlias[fh] || fh;
    if (!FELT04_HAIR_IDS.includes(norm)) throw new Error(`--felt-hair 无效: ${flags['felt-hair']}，可选 ${FELT04_HAIR_IDS.join('、')}`);
    if (flags.char === 'next03') throw new Error('--felt-hair 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-hair'] = norm;
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-hair-color'] !== undefined) {
    const raw = String(flags['felt-hair-color']).trim().toLowerCase();
    const hairNamed = { black:'#2b2833', brown:'#593b2c', blonde:'#cfa963', silver:'#cfd4de', navy:'#283b61', wine:'#6d2c3b', ashgreen:'#49685f', pink:'#cf7d94' };
    const hex = raw.replace(/^#/, '');
    if (hairNamed[raw]) flags['felt-hair-color'] = hairNamed[raw];
    else if (/^[0-9a-f]{6}$/.test(hex) || /^[0-9a-f]{3}$/.test(hex)) flags['felt-hair-color'] = '#' + (hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex);
    else throw new Error(`--felt-hair-color 无效: ${flags['felt-hair-color']}，请传颜色名或十六进制色如 #2b2833`);
    if (flags.char === 'next03') throw new Error('--felt-hair-color 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags['felt-face'] !== undefined) {
    const ff = String(flags['felt-face']).toLowerCase();
    const fAlias = { dot:'bead', eyes:'bead', simple:'bead', on:'bead', '1':'bead', true:'bead', off:'none', '0':'none', false:'none' };
    const norm = fAlias[ff] || ff;
    if (!['none', 'bead'].includes(norm)) throw new Error(`--felt-face 无效: ${flags['felt-face']}，可选 none、bead`);
    if (flags.char === 'next03') throw new Error('--felt-face 仅用于 Next 04（--char felt04），不能与 --char next03 同用');
    flags['felt-face'] = norm;
    if (!flags.char) flags.char = 'felt04';
  }
  if (flags.face !== undefined) {
    const faceId = String(flags.face).toLowerCase();
    const validFaces = ['classic','smile','laugh','cool','effort','wink','surprise','blank','pout','furious','sob','cry'];
    if (!validFaces.includes(faceId)) {
      throw new Error(`--face 无效: ${flags.face}，可选 ${validFaces.join('、')}`);
    }
    flags.face = faceId;
  }
  if (flags.hair !== undefined) {
    const hid = String(flags.hair).toLowerCase();
    const validHairs = ['spiky','buzz','mid','wolf','slick','curly','dreads','ekko','afro','bun','cap','beanie','none'];
    if (!validHairs.includes(hid)) throw new Error(`--hair 无效: ${flags.hair}，可选 ${validHairs.join('、')}`);
    flags.hair = hid;
  }
  if (flags['hair-color'] !== undefined) {
    const hcid = String(flags['hair-color']).toLowerCase();
    const validHairCols = ['black','brown','blonde','silver','navy','wine','ashgreen','pink'];
    if (!validHairCols.includes(hcid)) throw new Error(`--hair-color 无效: ${flags['hair-color']}，可选 ${validHairCols.join('、')}`);
    flags['hair-color'] = hcid;
  }
  if (flags.cap !== undefined) {
    const raw = String(flags.cap).trim().toLowerCase();
    const validCaps = ['red','charcoal','navy','khaki','cream','forest'];
    if (validCaps.includes(raw)) flags.cap = raw;
    else if (/^#?[0-9a-f]{6}$/.test(raw)) flags.cap = '#' + raw.replace(/^#/, '');
    else throw new Error(`--cap 无效: ${flags.cap}，可选 ${validCaps.join('、')} 或六位十六进制色`);
  }
  let lookFile = flags['look-json'] ? path.resolve(flags['look-json']) : null;
  const parsedLook = lookFile ? JSON.parse(fs.readFileSync(lookFile, 'utf8')) : {};
  const baseLook = parsedLook?.look ?? parsedLook;
  if (['next06','next6'].includes(baseLook?.character)) throw new Error(NEXT06_MOCAP);
  const character = flags.char || mocapRig(baseLook?.character) || 'next03';
  const inspected = inspectDirectory(pos[0], character);
  if (!inspected.sourceDir) {
    throw new Error(inspected.message || `未在目录中找到可处理的动捕源文件：${path.resolve(pos[0])}`);
  }
  const sourceDir = inspected.sourceDir;
  const outDir = path.resolve(flags['out-dir'] || inspected.outDir);
  checkMocapOutput(sourceDir, outDir, character);
  let tmpLookFile = null;
  const hasLookOverrides = !!(flags.char || flags['felt-mat'] || flags['felt-suit'] || flags['felt-top'] || flags['felt-bottom'] || flags['felt-top-color'] || flags['felt-bottom-color'] || flags['felt-hair'] || flags['felt-hair-color'] || flags['felt-shoes'] !== undefined || flags['felt-shoe-style'] || flags['felt-shoe-color'] || flags['felt-face'] || flags.face || flags.hair || flags['hair-color'] || flags.cap || flags.art || flags.scene || flags.theme || flags.outfit || flags.top || flags.bottom || flags.footwear);
  if (hasLookOverrides) {
    const mergedLook = { ...baseLook };
    if (flags.char) mergedLook.character = flags.char;
    if (flags['felt-mat']) mergedLook.feltMaterial = flags['felt-mat'];
    if (flags['felt-suit']) mergedLook.feltSuit = flags['felt-suit'];
    if (flags['felt-top']) mergedLook.feltTop = flags['felt-top'];
    if (flags['felt-bottom']) mergedLook.feltBottom = flags['felt-bottom'];
    if (flags['felt-top-color']) mergedLook.feltTopColor = flags['felt-top-color'];
    if (flags['felt-bottom-color']) mergedLook.feltBottomColor = flags['felt-bottom-color'];
    if (flags['felt-shoes'] !== undefined) mergedLook.feltShoes = flags['felt-shoes'];
    if (flags['felt-shoe-style']) mergedLook.feltShoeStyle = flags['felt-shoe-style'];
    if (flags['felt-shoe-color']) mergedLook.feltShoeColor = flags['felt-shoe-color'];
    if (flags['felt-hair']) mergedLook.feltHair = flags['felt-hair'];
    if (flags['felt-hair-color']) mergedLook.feltHairColor = flags['felt-hair-color'];
    if (flags['felt-face']) mergedLook.feltFace = flags['felt-face'];
    if (flags.face) mergedLook.face = flags.face;
    if (flags.hair || flags['hair-color'] || flags.cap) {
      if (flags.char === 'felt04') {
        if (FELT04_HAIR_IDS.includes(flags.hair)) mergedLook.feltHair = flags.hair;
        if (flags['hair-color']) mergedLook.feltHairColor = flags['hair-color'];
      } else {
        mergedLook.hair = {
          ...(mergedLook.hair || {}),
          ...(flags.hair ? { style: flags.hair } : {}),
          ...(flags['hair-color'] ? { color: flags['hair-color'] } : {}),
          ...(flags.cap ? { cap: flags.cap } : {}),
        };
      }
    }
    if (flags.art) mergedLook.art = flags.art;
    const sc = flags.scene || flags.theme;
    if (sc && sc !== 'transparent') mergedLook.scene = sc;
    if (flags.outfit || flags.top || flags.bottom || flags.footwear) {
      mergedLook.wardrobe = { ...(mergedLook.wardrobe || {}) };
      if (flags.outfit) mergedLook.wardrobe.look = flags.outfit;
      if (flags.top) mergedLook.wardrobe.top = flags.top;
      if (flags.bottom) mergedLook.wardrobe.bottom = flags.bottom;
      if (flags.footwear) mergedLook.wardrobe.footwear = flags.footwear;
    }
    fs.mkdirSync(outDir, { recursive: true });
    tmpLookFile = path.join(outDir, `.mocap-look-${process.pid}-${Date.now()}.json`);
    fs.writeFileSync(tmpLookFile, JSON.stringify(mergedLook, null, 2) + '\n', 'utf8');
    lookFile = tmpLookFile;
  }

  const pipeArgs = [
    path.join(ROOT, 'tools', 'mocap', 'run_pipeline.mjs'),
    sourceDir,
    '--out-dir', outDir,
    '--camera', camera,
    ...(flags.versions ? ['--versions', flags.versions] : []),
    ...(flags['ray-align'] !== undefined ? ['--ray-align', String(flags['ray-align'])] : []),
    ...(flags['auto-grab'] ? ['--auto-grab'] : []),
    ...(flags['sequence-only'] ? ['--sequence-only'] : []),
    ...(flags['qa-only'] ? ['--qa-only'] : []),
    ...(flags.hires ? ['--hires'] : []),
    ...(flags.char ? ['--char', flags.char] : []),
    ...(lookFile ? ['--look-json', lookFile] : []),
  ];
  try {
    const r = spawnSync(process.execPath, pipeArgs, {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'inherit'],
      windowsHide: true,
    });
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`mocap 管线退出 ${r.status}`);
  } finally {
    if (tmpLookFile) {
      try { fs.unlinkSync(tmpLookFile); } catch {}
    }
  }
  const after = inspectDirectory(outDir, character);
  console.log(JSON.stringify({
    ok: true,
    kind: inspected.kind,
    sourceDir,
    outDir,
    sequences: after.sequences || [],
    videos: after.videos || [],
    elapsedMs: Date.now() - t0,
  }, null, 2));
}

async function runWithBackend(flags, fn) {
  if (flags['no-daemon']) {
    const { server: staticSrv, port: staticPort } = await startStaticServer();
    let browser;
    try {
      const opened = await openBrowserPage(staticPort);
      browser = opened.browser;
      const { page, glMode } = opened;
      const rpc = (method, params) => execRpcAction(page, method, params);
      return await fn(rpc, { glMode, daemon: false });
    } finally {
      try { await browser?.close(); } catch {}
      try { staticSrv.close(); } catch {}
    }
  }
  const st = await ensureDaemon();
  if ((flags['audit-out'] || flags.intent || flags.reference) && !(st.health.animationAudit >= 2)) {
    // Leave an older editing session untouched when the CLI was just upgraded.
    return runWithBackend({...flags,'no-daemon':true}, fn);
  }
  const rpc = async (method, params) => (await httpJson(st.port, st.token, 'POST', '/rpc', { method, params }, method==='renderSequenceStrip' ? 180000 : 60000)).result;
  return await fn(rpc, { glMode: st.glMode, pid: st.pid, daemon: true });
}

function summarizeReport(report, webBaseUrl) {
  const url = new URL(webBaseUrl || WEB_BASE);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('工作台地址需要 http 或 https');
  // Keep the public host/subdirectory, never leak the daemon's temporary port.
  const target = new URL(report.previewUrl);
  url.search = target.search;
  url.hash = target.hash;
  return {
    base: report.base,
    baseName: report.baseName,
    rom: report.rom,
    analysis: report.analysis,
    moved: report.moved,
    hands: report.hands,
    fingers: report.fingers,
    fingerTips: report.fingerTips,
    scapula03: report.scapula03,
    camera: report.camera,
    world: report.world,
    jointPositions: report.jointPositions,
    pelvisOffset: report.pelvisOffset,
    look: report.look,
    calibratedClip: report.calibratedClip,
    bodyShape: report.bodyShape,
    ...(report.warnings ? { warnings: report.warnings } : {}),
    shareCode: report.shareCode,
    webUrl: url.href,
  };
}

async function main() {
  if (process.argv[2] === 'studio') {
    const {parseArgs}=await import('node:util');
    const {values}=parseArgs({args:process.argv.slice(3),options:{port:{type:'string'},author:{type:'boolean'}}});
    const port=Number(values.port??8991);
    if(!Number.isInteger(port)||port<1024||port>65535)throw Error('端口应在 1024–65535 范围内');
    const {authorServer}=await import('./hub-service/author.mjs');
    const srv=authorServer({svc:values.author?undefined:null,props:PROP_DIR});
    await new Promise((ok,fail)=>srv.once('error',fail).listen(port,'127.0.0.1',ok));
    console.log(JSON.stringify({ok:true,author:!!values.author,url:'http://127.0.0.1:'+port+'/?studio=next'}));
    return;
  }
  if (process.argv[2] === 'doctor') {
    const {runHub}=await import('./pose-hub.mjs');
    const flags=process.argv.slice(3);
    if(flags.some(x=>x!=='--offline'))throw Error('doctor 只支持 --offline');
    const checks={
      browser:fs.existsSync(process.env.CHROMIUM_PATH||chromium.executablePath()),
      body:fs.existsSync(path.join(SITE_DIR,'model/wardrobe/body-next3.glb')),
      skill:fs.existsSync(RECIPES_PATH),
      ffmpeg:spawnSync('ffmpeg',['-version'],{windowsHide:true}).status===0,
    };
    let catalog;
    try {
      const h=await runHub(['overview',...flags]);
      catalog={total:h.total,sha256:h.catalogSha256,mode:h.sourceMode,warning:h.warning};
      checks.catalog=true;
    }catch(e){checks.catalog=false;catalog={error:e.message};}
    const ok=Object.values(checks).every(Boolean);
    console.log(JSON.stringify({ok,checks,catalog,arch:process.arch,platform:process.platform},null,2));
    if(!ok)process.exitCode=1;
    return;
  }
  if (process.argv[2] === 'hub') {
    const { runHub } = await import('./pose-hub.mjs');
    console.log(JSON.stringify(await runHub(process.argv.slice(3)), null, 2));
    return;
  }
  if (process.argv[2] === 'mocap') {
    await runMocapCommand(process.argv.slice(3));
    return;
  }
  if (process.argv[2] === '__daemon') {
    selectSession(process.env.POSE_CLI_SESSION);
    await runDaemon();
    return;
  }

  const t0 = Date.now();
  const { cmd, pos, flags } = parseCliArgs(process.argv);
  if (cmd === '--version') {
    console.log(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version);
    return;
  }
  selectSession(flags.session || process.env.POSE_CLI_SESSION || 'default');
  if (flags.help || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'import-glb') {
    console.log(JSON.stringify({ok:true,...await importProp(pos[0])},null,2));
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
      ...WORKBENCH, session,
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

  if (!['schema','apply','patch','inspect','render','animate','export'].includes(cmd)) throw new Error('未知命令 ' + cmd + '，请查看 help');
  // Reject malformed or mismatched files before starting a renderer.
  const stillInput = cmd === 'apply' || cmd === 'patch' ? readInputSpec(pos, flags) : null;
  let sequence;
  if (cmd === 'animate') {
    if (!flags.json && !pos[0] && !flags.clip) throw new Error('animate 命令需要序列 JSON 文件路径、--json 或 --clip');
    const input = flags.clip ? readNext06Clip(flags.clip) : readJsonInput(pos,flags,'animate');
    const {look,world,camera} = input;
    sequence = addBodyFlags(input.sequence ? {look,world,camera,...input.sequence} : input, flags);
    addWorld(sequence,flags);
  }
  const backendInfo = { studio: WORKBENCH.studio, body: WORKBENCH.body, session: flags['no-daemon'] ? null : session };
  const out = await runWithBackend(flags, async (rpc, backend) => {
    if (cmd === 'schema') {
      const desc = await rpc('describe', {});
      if (flags.section === 'audit' || flags.section === 'all') {
        const { auditSchema } = await import('./animation-audit.mjs');
        const audit = auditSchema(desc.joints.map(j => j.id));
        return {backend, schema:flags.section === 'audit' ? audit : {...desc,audit}};
      }
      return { backend, schema: summarizeSchema(desc, flags.section || 'summary') };
    }

    if (cmd === 'inspect') {
      const report = await rpc('inspect', {});
      const outputs = [];
      if (flags.out) {
        const rendered = await rpc('render', { options: buildRenderOptions({ ...flags, mode: flags.mode || (flags.photo ? 'photo' : 'inspect') }) });
        outputs.push({ kind: rendered.mode, path: writePngFromDataUrl(flags.out, rendered.dataUrl), width: rendered.width, height: rendered.height });
      }
      return { backend, ...summarizeReport(report, flags['web-url']), ...(outputs.length ? { outputs } : {}) };
    }

    if (cmd === 'apply' || cmd === 'patch') {
      let { spec, recipeMeta } = stillInput;
      if (cmd === 'patch' && !spec.look?.character && (flags.art || flags['next06-look'] || next06Conflict(flags))) {
        const {look} = await rpc('inspect',{});
        if (look.character === 'next06') spec = next06Spec(spec,flags,look.next06Id);
        else if (flags['next06-look']) throw new Error('--next06-look 仅用于运动黄人，请先指定 --char next06');
      }
      const report = await rpc('applySpec', { spec, reset: cmd === 'apply' });
      const options = buildRenderOptions(flags, recipeMeta, 'photo', report.look);
      const floorOn = spec.camera?.floor === true || (spec.camera?.floor && typeof spec.camera.floor === 'object' && spec.camera.floor.active !== false);
      if (spec.camera?.position || spec.camera?.target || spec.camera?.focus || spec.camera?.fov || floorOn) options.keepCam=true;
      const outputs = [];
      if (flags.out) {
        const rendered = await rpc('render', { options });
        outputs.push({ kind: rendered.mode, path: writePngFromDataUrl(flags.out, rendered.dataUrl), width: rendered.width, height: rendered.height });
      }
      if (flags.inspect) {
        const sheet = await rpc('render', { options: { mode: 'inspect', preview: options, title: flags.title || recipeMeta?.title || undefined } });
        outputs.push({ kind: 'inspect', path: writePngFromDataUrl(flags.inspect, sheet.dataUrl), width: sheet.width, height: sheet.height });
      }
      if (flags['spec-out']) outputs.push(saveSpec(flags['spec-out'],report.spec));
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
      let seqRaw = sequence;

      const loadOpts = {};
      if (flags.fps) loadOpts.fps = Number(flags.fps);
      if (flags['hold-start'] != null) loadOpts.holdStartFrames = Number(flags['hold-start']);
      if (flags['hold-end'] != null) loadOpts.holdEndFrames = Number(flags['hold-end']);

      if (flags.art || (flags.theme && flags.theme !== 'transparent')) {
        seqRaw.look ??= {};
        if (flags.art && seqRaw.look.character !== 'next06') seqRaw.look.art = flags.art;
        if (flags.theme && flags.theme !== 'transparent') seqRaw.look.scene = flags.theme;
      }
      if (flags.lens || flags.roll != null || flags.floor) {
        seqRaw.camera = { ...(seqRaw.camera && typeof seqRaw.camera === 'object' ? seqRaw.camera : {}) };
        if (flags.lens) seqRaw.camera.lens = flags.lens;
        if (flags.roll != null) seqRaw.camera.roll = Number(flags.roll);
        if (flags.floor) seqRaw.camera.floor = seqRaw.camera.floor ?? true;
      }
      const outputs = [];
      let seqInfo, audit;
      if (flags['audit-out'] || flags.intent || flags.reference) {
        const { auditAnimation } = await import('./animation-audit.mjs');
        const intent = flags.intent ? JSON.parse(fs.readFileSync(flags.intent,'utf8').replace(/^\uFEFF/,'')) : undefined;
        let reference;
        if (flags.reference) {
          const input = readJsonInput([flags.reference], {}, 'animate');
          const {look,world,camera} = input;
          reference = addBodyFlags(input.sequence ? {look,world,camera,...input.sequence} : input, flags);
        }
        const result = await auditAnimation(rpc, seqRaw, loadOpts, {intent,reference,repair:!!flags['repair-out']});
        ({seq:seqRaw, info:seqInfo, audit} = result);
        if (flags['audit-out']) {
          outputs.push(saveSpec(flags['audit-out'], {...audit,frames:result.frames}, 'audit'));
        }
        if (flags['repair-out']) {
          if (audit.status !== 'pass') return { backend,...seqInfo,audit,outputs };
          outputs.push(saveSpec(flags['repair-out'], {...seqRaw,...loadOpts}, 'repair'));
        }
      } else {
        seqInfo = await rpc('loadSequence', { seq: seqRaw, opts: loadOpts });
      }
      const baseOpts = buildRenderOptions(flags, null, 'photo', seqRaw.look);
      baseOpts.frame = !!flags['keep-frame'];

      if (flags.strip) {
        const strip = await rpc('renderSequenceStrip', {
          opts: { ...baseOpts, cols: flags.cols ? Number(flags.cols) : undefined },
        });
        outputs.push({ kind: 'strip', path: writePngFromDataUrl(flags.strip, strip.dataUrl), width: strip.width, height: strip.height });
      }

      if (flags.gif || flags.mp4 || flags['frames-dir']) {
        const keepFrames = !!flags['frames-dir'];
        const fDir = keepFrames ? path.resolve(flags['frames-dir']) : fs.mkdtempSync(path.join(os.tmpdir(), 'pose-seq-'));
        fs.mkdirSync(fDir, { recursive: true });
        if (keepFrames && fs.readdirSync(fDir).some(name => /^frame_\d+\.png$/i.test(name))) {
          throw new Error('--frames-dir 已有输出帧，请指定新的目录以免混入或覆盖上一批素材');
        }
        try {
          let frameW = 0, frameH = 0;
          for (let i = 0; i < seqInfo.totalFrames; i++) {
            const fr = await rpc('renderSequenceFrame', {
              frameIdx: i,
              opts: baseOpts,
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
            const width = frameW + frameW % 2, height = frameH + frameH % 2;
            runFfmpeg(['-y', '-framerate', String(seqInfo.fps), '-i', pat, '-vf', `pad=${width}:${height}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', '-movflags', '+faststart', mp4Out]);
            outputs.push({ kind: 'mp4', path: mp4Out, width, height, fps: seqInfo.fps, bytes: fs.statSync(mp4Out).size });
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

      // Keep editable keys (including IK, contacts and easing) instead of
      // replacing them with the sampled diagnostic angles in seqInfo.
      if (flags['spec-out']) outputs.push(saveSpec(flags['spec-out'],{ ...seqRaw, ...loadOpts }));
      return { backend, ...seqInfo, audit, outputs };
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

  const failed = out.audit?.status === 'fail';
  console.log(JSON.stringify({ ok: !failed, elapsedMs: Date.now() - t0, ...backendInfo, ...out }, null, 2));
  if (failed) process.exitCode = 2;
}

main().catch(err => {
  if (process.connected) process.send({error:String(err?.message || err)});
  console.error(JSON.stringify({ ok: false, error: String(err?.message || err) }, null, 2));
  process.exit(1);
});

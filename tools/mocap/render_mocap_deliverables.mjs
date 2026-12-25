#!/usr/bin/env node
/**
 * Universal Multi-View, Dynamic-Camera & Side-by-Side Video Renderer for Pose Studio Next 03 MoCap Sequences.
 *
 * Works generally for ANY video duration, FPS, and aspect ratio (9:16 portrait, 3:4, 1:1, 16:9 landscape):
 *   - `--camera-mode fixed` : Auto-framed Front + orthogonal Side views showing world-space travel & contacts.
 *   - `--camera-mode track` : Native Pose Studio `cameraTrack` playback matching `camera.json` (worldToCamera +
 *                             flowIntrinsics exact vertical/horizontal FOV crop & perspective!).
 *   - Automatic 12-frame QA contact sheet sampling evenly across the clip + key dynamic events from `--report`.
 *   - Aspect-agnostic synchronized side-by-side comparisons against `--input-mp4` (using `scale=-2:960`).
 *
 * Usage:
 *   node tools/mocap/render_mocap_deliverables.mjs <sequence.json> --out-dir <dir>
 *     [--input-mp4 <input.mp4>] [--camera-mode fixed|track] [--camera-json <camera.json>]
 *     [--report <pass1-or-pass2-report.json>] [--prefix <name>] [--label <title>]
 *     [--no-side] [--qa-only] [--hires]
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE_DIR = path.join(ROOT, 'site');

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
        if (!fs.existsSync(fp) || !fs.statSync(fp).isFile()) { res.writeHead(404); res.end('Not Found'); return; }
        const ext = path.extname(fp).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(fp).pipe(res);
      } catch (e) { res.writeHead(500); res.end(String(e?.message || e)); }
    });
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => resolve({ server: srv, port: srv.address().port }));
  });
}

function defaultChromePath() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  const winChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  if (process.platform === 'win32' && fs.existsSync(winChrome)) return winChrome;
  return undefined;
}

async function openStudioPage(port) {
  const attempts = process.platform === 'win32'
    ? [
        { name: 'angle-d3d11', args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist'] },
        { name: 'angle-swiftshader', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
      ]
    : [
        { name: 'angle-swiftshader', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
      ];
  const exe = defaultChromePath();
  let lastErr;
  for (const mode of attempts) {
    let browser;
    try {
      browser = await chromium.launch({ headless: true, ...(exe ? { executablePath: exe } : {}), args: mode.args });
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(`http://127.0.0.1:${port}/?studio=next&clean=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => !!(window.__poseStudio?.ready && window.__poseStudio?.bodyShape && window.__poseStudio?.agent), null, { timeout: 60000 });
      return { browser, page, glMode: mode.name };
    } catch (err) {
      lastErr = err;
      try { await browser?.close(); } catch {}
    }
  }
  throw lastErr;
}

function runFfmpeg(args) {
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8', windowsHide: true });
  if (r.error) throw new Error(`ffmpeg failed: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg exit ${r.status}: ${(r.stderr || '').slice(-800)}`);
}

function writeDataUrl(fp, dataUrl) {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  fs.writeFileSync(fp, Buffer.from(base64, 'base64'));
}

function computeAutoCameras(seq) {
  const kfs = seq.keyframes;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const kf of kfs) {
    const p = kf.pelvisOffset || [0, 0, 0];
    if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
    if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(1.3, (maxX - minX) + 1.05);
  const spanZ = Math.max(1.3, (maxZ - minZ) + 1.05);
  const fovDeg = 36;
  const tanHalfY = Math.tan((fovDeg * Math.PI / 180) * 0.5);
  const tanHalfX = tanHalfY * 0.75;
  const distFront = Math.max(4.45, Math.min(5.60, (spanX * 0.54) / tanHalfX + (maxZ - cz) * 0.55 + 0.35));
  const distSide = Math.max(4.65, Math.min(5.80, (spanZ * 0.56) / tanHalfX + (maxX - cx) * 0.55 + 0.50));
  return {
    front: {
      position: [+cx.toFixed(3), 1.16, +(cz + distFront).toFixed(3)],
      target: [+cx.toFixed(3), 0.80, +cz.toFixed(3)],
      fov: fovDeg,
    },
    side: {
      position: [+(cx + distSide).toFixed(3), 1.02, +cz.toFixed(3)],
      target: [+cx.toFixed(3), 0.80, +cz.toFixed(3)],
      fov: fovDeg,
    },
  };
}

/**
 * Universal automatic 12-frame QA sampler (ZERO hardcoded clip frame indices!):
 * Generates 12 evenly distributed timestamps across [0..N-1], snapping nearby slots
 * onto detected airborne peaks, self-contact midpoints, or uncertain frames from report.
 */
function selectUniversalQaFrames(N, report = null, count = 12) {
  if (N <= count) return Array.from({ length: N }, (_, i) => i);
  const slots = Array.from({ length: count }, (_, i) => Math.round((i * (N - 1)) / (count - 1)));
  const interest = [];
  if (report) {
    for (const w of (report.airborneWindows || [])) {
      const a = Array.isArray(w) ? w[0] : w.startFrame;
      const b = Array.isArray(w) ? w[1] : w.endFrame;
      if (Number.isInteger(a) && Number.isInteger(b)) interest.push(Math.round((a + b) * 0.5));
    }
    for (const sc of (report.selfContacts || [])) {
      if (Number.isInteger(sc.startFrame) && Number.isInteger(sc.endFrame)) {
        interest.push(Math.round((sc.startFrame + sc.endFrame) * 0.5));
      }
    }
    for (const u of (report.uncertainFrames || []).slice(0, 3)) {
      if (Number.isInteger(u) && u > 0 && u < N - 1) interest.push(u);
    }
  }
  const usedSlots = new Set([0, count - 1]);
  for (const f of interest) {
    let bestK = -1, bestDist = Infinity;
    for (let k = 1; k < count - 1; k++) {
      if (usedSlots.has(k)) continue;
      const d = Math.abs(slots[k] - f);
      if (d < bestDist) { bestDist = d; bestK = k; }
    }
    if (bestK >= 0 && bestDist <= Math.max(12, Math.round(N / count))) {
      slots[bestK] = f;
      usedSlots.add(bestK);
    }
  }
  return [...new Set(slots)].sort((a, b) => a - b);
}

/**
 * Compute exact Pose Studio render ratio & FFmpeg crop+scale filter matching `camera.json` flowIntrinsics!
 * Preserves exact vertical & horizontal FOV (fx, fy, W, H) regardless of portrait/landscape/square input.
 */
function computeProjectionSpec(camJson, hiRes) {
  if (!camJson || !Array.isArray(camJson.resolution) || !Array.isArray(camJson.flowIntrinsics)) {
    return {
      studioRatio: '3:4',
      outW: 720,
      outH: 960,
      vf: 'scale=720:960:flags=lanczos',
      sheetW: 420,
      sheetH: 560,
      cropNorm: null,
    };
  }
  const [W, H] = camJson.resolution;
  const fx = Number(camJson.flowIntrinsics[0][0]);
  const fy = Number(camJson.flowIntrinsics[1][1]);
  const portrait = H >= W;
  const studioRatio = portrait ? '3:4' : '16:9';
  const rawW = portrait ? (hiRes ? 1440 : 600) : (hiRes ? 1920 : 800);
  const rawH = portrait ? (hiRes ? 1920 : 800) : (hiRes ? 1080 : 450);

  // Studio renders square pixels with vertical FOV = 2*atan((H/2)/fy).
  // Exact horizontal angular span matching (W, fx) is rawH * (W/fx) / (H/fy) pixels!
  const desiredCropW = rawH * ((W / fx) / (H / fy));
  let cw = Math.min(rawW, Math.max(64, Math.round(desiredCropW / 2) * 2));
  let ch = rawH;
  if (desiredCropW > rawW) {
    // Wider than studio canvas: crop height instead
    cw = rawW;
    ch = Math.min(rawH, Math.max(64, Math.round((rawW * ((H / fy) / (W / fx))) / 2) * 2));
  }
  const cx = Math.floor((rawW - cw) / 2);
  const cy = Math.floor((rawH - ch) / 2);
  const outH = portrait ? 960 : 720;
  const outW = Math.round((outH * (W / H)) / 2) * 2;
  const sheetH = 560;
  const sheetW = Math.round(sheetH * (W / H));
  return {
    studioRatio,
    outW,
    outH,
    vf: `crop=${cw}:${ch}:${cx}:${cy},scale=${outW}:${outH}:flags=lanczos`,
    sheetW,
    sheetH,
    cropNorm: { x: cx / rawW, y: cy / rawH, w: cw / rawW, h: ch / rawH },
  };
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const cfg = {
    seqPath: null, outDir: null, inputMp4: null, cameraJson: null, reportPath: null,
    cameraMode: 'auto', prefix: '', label: '', charId: null, feltMat: null, noSide: false, qaOnly: false, hiRes: false,
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--out-dir') cfg.outDir = args[++i];
    else if (a === '--input-mp4') cfg.inputMp4 = args[++i];
    else if (a === '--camera-json') cfg.cameraJson = args[++i];
    else if (a === '--report') cfg.reportPath = args[++i];
    else if (a === '--camera-mode') cfg.cameraMode = args[++i];
    else if (a === '--prefix') cfg.prefix = args[++i];
    else if (a === '--label') cfg.label = args[++i];
    else if (a === '--char' || a === '--character') cfg.charId = args[++i];
    else if (a === '--felt-mat' || a === '--felt-material') cfg.feltMat = args[++i];
    else if (a === '--no-side') cfg.noSide = true;
    else if (a === '--qa-only') cfg.qaOnly = true;
    else if (a === '--hires') cfg.hiRes = true;
    else if (!cfg.seqPath) cfg.seqPath = a;
  }
  if (!cfg.seqPath || !cfg.outDir) {
    console.error('Usage: node tools/mocap/render_mocap_deliverables.mjs <sequence.json> --out-dir <dir> [--input-mp4 <mp4>] [--camera-mode auto|fixed|track] [--camera-json <camera.json>] [--report <report.json>] [--prefix <name>] [--label <title>] [--no-side] [--qa-only] [--hires]');
    process.exit(1);
  }
  cfg.seqPath = path.resolve(cfg.seqPath);
  cfg.outDir = path.resolve(cfg.outDir);
  if (cfg.inputMp4) cfg.inputMp4 = path.resolve(cfg.inputMp4);
  if (cfg.cameraJson) cfg.cameraJson = path.resolve(cfg.cameraJson);
  if (cfg.reportPath) cfg.reportPath = path.resolve(cfg.reportPath);
  return cfg;
}

const cfg = parseArgs(process.argv);
fs.mkdirSync(cfg.outDir, { recursive: true });
const seq = JSON.parse(fs.readFileSync(cfg.seqPath, 'utf8'));
const camJson = cfg.cameraJson && fs.existsSync(cfg.cameraJson) ? JSON.parse(fs.readFileSync(cfg.cameraJson, 'utf8')) : null;
const reportObj = cfg.reportPath && fs.existsSync(cfg.reportPath) ? JSON.parse(fs.readFileSync(cfg.reportPath, 'utf8')) : null;

const hasTrack = !!(seq.cameraTrack && Array.isArray(seq.cameraTrack.keys) && seq.cameraTrack.keys.length > 0);
const useTrack = cfg.cameraMode === 'track' || (cfg.cameraMode === 'auto' && hasTrack);
const cams = computeAutoCameras(seq);
const proj = useTrack ? computeProjectionSpec(camJson, cfg.hiRes) : computeProjectionSpec(null, cfg.hiRes);
const N = seq.keyframes.length;
const fps = seq.fps || 30;
const qaFrames = selectUniversalQaFrames(N, reportObj, 12);
const isFelt04 = (cfg.charId || seq.look?.character) === 'felt04' || (cfg.charId || seq.look?.character) === 'next04';
const charTag = isFelt04 ? 'felt04' : 'next03';
const charLabel = isFelt04 ? 'Pose Studio Next 04 Felt' : 'Pose Studio Next 03';
const pre = cfg.prefix ? `${cfg.prefix}-` : '';
const titleLabel = cfg.label || (useTrack ? `${charLabel} · Dynamic Camera` : `${charLabel} · Front View`);
const t0 = Date.now();

const { server, port } = await startStaticServer();
const { browser, page, glMode } = await openStudioPage(port);

try {
  console.error(`[render] Loaded Studio (${glMode}) mode=${useTrack ? 'track' : 'fixed'} ratio=${proj.studioRatio} vf="${proj.vf}"`);

  const { cameraTrack: _dropTrack, ...seqNoTrack } = seq;
  const seqBase = useTrack ? seq : { ...seqNoTrack, camera: cams.front };
  const seqToLoad = isFelt04
    ? { ...seqBase, look: { ...(seqBase.look || {}), character: 'felt04', ...(cfg.feltMat ? { feltMaterial: cfg.feltMat } : {}) } }
    : seqBase;
  if (!useTrack && !hasTrack && !cfg.qaOnly) {
    fs.writeFileSync(cfg.seqPath, JSON.stringify(seqToLoad), 'utf8');
  }
  await page.evaluate(async s => {
    const ps = window.__poseStudio;
    const prevCloth = ps.garmentFit?.enabled ?? true;
    const prevAo = ps.layerAO?.enabled ?? true;
    const prevTissue = ps.tissue?.enabled ?? true;
    ps.garmentFit?.setEnabled?.(false);
    ps.layerAO?.setEnabled?.(false);
    ps.tissue?.setEnabled?.(false);
    await ps.agent.loadSequence(s);
    ps.tissue?.setEnabled?.(prevTissue);
    ps.garmentFit?.setEnabled?.(prevCloth);
    ps.layerAO?.setEnabled?.(prevAo);
  }, seqToLoad);

  // 1. Render Primary QA Contact Sheet (Front or Dynamic Camera Track)
  const qaPrimaryDataUrl = await page.evaluate(async ({ qaFrames, cams, fps, useTrack, proj, titleLabel }) => {
    const ps = window.__poseStudio;
    const CW = proj.sheetW, CH = proj.sheetH, PAD = 14, HEAD = 58, LAB = 24;
    const cols = 4, rows = Math.ceil(qaFrames.length / cols);
    const W = PAD + cols * (CW + PAD), H = HEAD + rows * (CH + LAB + PAD) + 12;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#f8f5ef'; g.fillRect(0, 0, W, H);
    const F = s => `${s}px "PingFang SC","Microsoft YaHei",sans-serif`;
    g.fillStyle = '#1d1924'; g.font = 'bold ' + F(22); g.textBaseline = 'top';
    g.fillText(`${titleLabel} · QA Sheet (${qaFrames.length} Keyframes)`, PAD, 14);
    g.fillStyle = '#6f6777'; g.font = F(13);
    if (ps.character?.isFelt04) {
      g.fillText('Next 04 毛毡素体 · 9 闭合部件 · 51 骨点 · 真实绒毛', PAD, 40);
    } else {
      const bs = ps.bodyShape.measurements();
      g.fillText(`Stature ${bs.statureCm}cm · Leg ${bs.legCm}cm · Arm ${bs.armCm}cm · Shoulder ${bs.shoulderCm}cm · HeadRatio ${bs.headRatio}`, PAD, 40);
    }

    if (!useTrack) {
      ps.applyCamState({ p: cams.front.position, t: cams.front.target, f: cams.front.fov, o: false });
    }
    for (let i = 0; i < qaFrames.length; i++) {
      const f = qaFrames[i];
      const res = ps.agent.renderSequenceFrame(f, { mode: 'photo', ratio: proj.studioRatio, frame: false, keepCam: true, hiRes: false });
      const ana = ps.analyze();
      const over = ps.rom.over();
      const img = await new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = res.dataUrl; });
      const col = i % cols, row = Math.floor(i / cols);
      const x = PAD + col * (CW + PAD), y = HEAD + row * (CH + LAB + PAD);
      if (proj.cropNorm) {
        const sx = proj.cropNorm.x * img.width, sy = proj.cropNorm.y * img.height;
        const sw = proj.cropNorm.w * img.width, sh = proj.cropNorm.h * img.height;
        g.drawImage(img, sx, sy, sw, sh, x, y, CW, CH);
      } else {
        g.drawImage(img, x, y, CW, CH);
      }
      g.strokeStyle = '#dfd6c8'; g.lineWidth = 1.5; g.strokeRect(x, y, CW, CH);
      g.fillStyle = 'rgba(20,20,24,0.82)'; g.fillRect(x + 8, y + 8, 96, 22);
      g.fillStyle = '#fff'; g.font = '600 ' + F(12); g.textBaseline = 'middle';
      g.fillText(`f=${f} (${(f / fps).toFixed(2)}s)`, x + 14, y + 19);
      const minYcm = +(ana.minY * 100).toFixed(1);
      const tag = over.length ? `ROM:${over.length}` : (minYcm > 2.5 ? `AIR +${minYcm}cm` : `GND ${minYcm >= 0 ? '+' : ''}${minYcm}cm`);
      g.fillStyle = over.length ? 'rgba(201,52,59,0.9)' : (minYcm > 2.5 ? 'rgba(37,99,235,0.88)' : 'rgba(22,130,74,0.88)');
      g.fillRect(x + CW - 102, y + 8, 94, 22);
      g.fillStyle = '#fff'; g.fillText(tag, x + CW - 96, y + 19);
      g.fillStyle = '#2b2633'; g.font = '500 ' + F(12); g.textBaseline = 'top';
      const conStr = (ana.contacts || []).slice(0, 3).join('、') || (minYcm > 2.5 ? '腾空' : '接触');
      g.fillText(conStr, x + 4, y + CH + 5, CW - 8);
    }
    return cv.toDataURL('image/png');
  }, { qaFrames, cams, fps, useTrack, proj, titleLabel });

  const qaPrimaryPath = path.join(cfg.outDir, `${pre}qa-keyframes-${useTrack ? 'dynamic' : 'front'}.png`);
  writeDataUrl(qaPrimaryPath, qaPrimaryDataUrl);

  let qaSidePath = null;
  if (!cfg.noSide && !useTrack) {
    const qaSideDataUrl = await page.evaluate(async ({ qaFrames, cams, fps }) => {
      const ps = window.__poseStudio;
      const CW = 420, CH = 560, PAD = 14, HEAD = 58, LAB = 24;
      const cols = 4, rows = Math.ceil(qaFrames.length / cols);
      const W = PAD + cols * (CW + PAD), H = HEAD + rows * (CH + LAB + PAD) + 12;
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d');
      g.fillStyle = '#f8f5ef'; g.fillRect(0, 0, W, H);
      const F = s => `${s}px "PingFang SC","Microsoft YaHei",sans-serif`;
      g.fillStyle = '#1d1924'; g.font = 'bold ' + F(22); g.textBaseline = 'top';
      g.fillText((ps.character?.isFelt04 ? 'Next 04 Felt' : 'Next 03') + ' Retargeted QA Sheet (Side View · Depth & Ground Contact)', PAD, 14);
      g.fillStyle = '#6f6777'; g.font = F(13);
      g.fillText('Right-side orthogonal view (+Z dancer front -> viewer right)', PAD, 40);

      ps.applyCamState({ p: cams.side.position, t: cams.side.target, f: cams.side.fov, o: false });
      for (let i = 0; i < qaFrames.length; i++) {
        const f = qaFrames[i];
        const res = ps.agent.renderSequenceFrame(f, { mode: 'photo', ratio: '3:4', frame: false, keepCam: true, hiRes: false });
        const ana = ps.analyze();
        const img = await new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = fail; im.src = res.dataUrl; });
        const col = i % cols, row = Math.floor(i / cols);
        const x = PAD + col * (CW + PAD), y = HEAD + row * (CH + LAB + PAD);
        g.drawImage(img, x, y, CW, CH);
        g.strokeStyle = '#dfd6c8'; g.lineWidth = 1.5; g.strokeRect(x, y, CW, CH);
        g.fillStyle = 'rgba(20,20,24,0.82)'; g.fillRect(x + 8, y + 8, 96, 22);
        g.fillStyle = '#fff'; g.font = '600 ' + F(12); g.textBaseline = 'middle';
        g.fillText(`f=${f} (${(f / fps).toFixed(2)}s)`, x + 14, y + 19);
        const minYcm = +(ana.minY * 100).toFixed(1);
        g.fillStyle = minYcm < -0.5 ? 'rgba(201,52,59,0.9)' : (minYcm > 2.5 ? 'rgba(37,99,235,0.88)' : 'rgba(22,130,74,0.88)');
        g.fillRect(x + CW - 92, y + 8, 84, 22);
        g.fillStyle = '#fff'; g.fillText(`${minYcm >= 0 ? '+' : ''}${minYcm}cm`, x + CW - 84, y + 19);
        g.fillStyle = '#2b2633'; g.font = '500 ' + F(12); g.textBaseline = 'top';
        g.fillText((ana.contacts || []).slice(0, 3).join('、') || (minYcm > 2.5 ? '腾空' : '接触'), x + 4, y + CH + 5, CW - 8);
      }
      return cv.toDataURL('image/png');
    }, { qaFrames, cams, fps });
    qaSidePath = path.join(cfg.outDir, `${pre}qa-keyframes-side.png`);
    writeDataUrl(qaSidePath, qaSideDataUrl);
  }

  if (cfg.qaOnly) {
    console.log(JSON.stringify({ ok: true, qaOnly: true, elapsedMs: Date.now() - t0, useTrack, qaFrames, qaPrimaryPath, qaSidePath, proj }, null, 2));
    process.exit(0);
  }

  // 2. Render full N-frame primary (Front or Dynamic Track) + optional Side view
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pose-mocap-render-'));
  const primDir = path.join(tmpDir, 'primary');
  const sideDir = path.join(tmpDir, 'side');
  fs.mkdirSync(primDir, { recursive: true });
  fs.mkdirSync(sideDir, { recursive: true });

  try {
    console.error(`[render] Rendering ${N} ${useTrack ? 'Dynamic-Camera' : 'Front'} frames...`);
    if (!useTrack) {
      await page.evaluate(c => window.__poseStudio.applyCamState({ p: c.position, t: c.target, f: c.fov, o: false }), cams.front);
    }
    for (let f = 0; f < N; f++) {
      const res = await page.evaluate(({ f, hiRes, ratio }) => {
        return window.__poseStudio.agent.renderSequenceFrame(f, { mode: 'photo', ratio, frame: false, keepCam: true, hiRes });
      }, { f, hiRes: cfg.hiRes, ratio: proj.studioRatio });
      writeDataUrl(path.join(primDir, `frame_${String(f).padStart(4, '0')}.png`), res.dataUrl);
      if ((f + 1) % 30 === 0 || f === N - 1) console.error(`  primary ${f + 1}/${N}`);
    }

    const primPat = path.join(primDir, 'frame_%04d.png');
    const primMp4 = path.join(cfg.outDir, `${pre}${charTag}-${useTrack ? 'dynamic' : 'front'}.mp4`);
    runFfmpeg([
      '-y', '-framerate', String(fps), '-i', primPat,
      '-vf', proj.vf,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart',
      primMp4,
    ]);

    const outputs = { qaPrimaryPath, primaryMp4: primMp4 };
    let sideMp4 = null, sidePat = null;

    if (!cfg.noSide && !useTrack) {
      console.error(`[render] Rendering ${N} Side frames...`);
      await page.evaluate(c => window.__poseStudio.applyCamState({ p: c.position, t: c.target, f: c.fov, o: false }), cams.side);
      for (let f = 0; f < N; f++) {
        const res = await page.evaluate(({ f, hiRes }) => {
          return window.__poseStudio.agent.renderSequenceFrame(f, { mode: 'photo', ratio: '3:4', frame: false, keepCam: true, hiRes });
        }, { f, hiRes: cfg.hiRes });
        writeDataUrl(path.join(sideDir, `frame_${String(f).padStart(4, '0')}.png`), res.dataUrl);
        if ((f + 1) % 30 === 0 || f === N - 1) console.error(`  side    ${f + 1}/${N}`);
      }
      sidePat = path.join(sideDir, 'frame_%04d.png');
      sideMp4 = path.join(cfg.outDir, `${pre}${charTag}-side.mp4`);
      runFfmpeg([
        '-y', '-framerate', String(fps), '-i', sidePat,
        '-vf', 'scale=720:960:flags=lanczos',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart',
        sideMp4,
      ]);
      outputs.qaSidePath = qaSidePath;
      outputs.sideMp4 = sideMp4;
    }

    // 3. Aspect-agnostic Synchronized Side-by-Side Comparison Videos against input.mp4
    if (cfg.inputMp4 && fs.existsSync(cfg.inputMp4)) {
      const cmpH = proj.outH;
      const safeLabel = titleLabel.replace(/[':]/g, ' ');
      const cmp2Mp4 = path.join(cfg.outDir, `${pre}comparison-input-vs-${useTrack ? 'dynamic' : 'front'}.mp4`);
      runFfmpeg([
        '-y',
        '-i', cfg.inputMp4,
        '-framerate', String(fps), '-i', primPat,
        '-filter_complex', [
          `[0:v]scale=-2:${cmpH}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='Original  |  f=%{n} (%{pts\\:flt}s)':x=14:y=11:fontsize=18:fontcolor=white[v0]`,
          `[1:v]${proj.vf},drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='${safeLabel}':x=14:y=11:fontsize=18:fontcolor=white[v1]`,
          '[v0][v1]hstack=inputs=2[out]',
        ].join(';'),
        '-map', '[out]',
        '-r', String(fps), '-frames:v', String(N),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart',
        cmp2Mp4,
      ]);
      outputs.comparison2PanelMp4 = cmp2Mp4;

      if (sidePat) {
        const cmp3Mp4 = path.join(cfg.outDir, `${pre}comparison-input-front-side.mp4`);
        runFfmpeg([
          '-y',
          '-i', cfg.inputMp4,
          '-framerate', String(fps), '-i', primPat,
          '-framerate', String(fps), '-i', sidePat,
          '-filter_complex', [
            `[0:v]scale=-2:${cmpH}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='Original Video  |  f=%{n}  (%{pts\\:flt}s)':x=14:y=11:fontsize=18:fontcolor=white[v0]`,
            `[1:v]${proj.vf},drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='${safeLabel}':x=14:y=11:fontsize=18:fontcolor=white[v1]`,
            `[2:v]scale=720:${cmpH}:flags=lanczos,drawbox=x=0:y=0:w=iw:h=40:color=black@0.65:t=fill,drawtext=text='${charLabel} · Side View':x=14:y=11:fontsize=18:fontcolor=white[v2]`,
            '[v0][v1][v2]hstack=inputs=3[out]',
          ].join(';'),
          '-map', '[out]',
          '-r', String(fps), '-frames:v', String(N),
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart',
          cmp3Mp4,
        ]);
        outputs.comparison3PanelMp4 = cmp3Mp4;
      }
    }

    console.log(JSON.stringify({ ok: true, elapsedMs: Date.now() - t0, glMode, frames: N, fps, useTrack, proj, outputs }, null, 2));
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
} finally {
  try { await browser.close(); } catch {}
  try { server.close(); } catch {}
}

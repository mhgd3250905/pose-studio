// 本地静态服务 + 无头 Chromium（Playwright）。
// 模型替换：serve(root, port, { '/model/coach-v6j.glb': '<本地 glb 路径>' }) 把站点里的 v6j 模型换成被测模型。
// 环境变量：CHROME=<chromium 可执行文件>（不设则用 playwright 自带）；GL=gpu（默认，用本机显卡）| swiftshader（无显卡机器）
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { chromium } from 'playwright';
const CT = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json', png: 'image/png', txt: 'text/plain' };
export async function serve(root, port = 8960, override = {}) {
  root = path.resolve(root);
  const srv = http.createServer((req, res) => { let u = decodeURIComponent(req.url.split('?')[0].split('#')[0]); if (u.endsWith('/')) u += 'index.html';
    const f = override[u] ? path.resolve(override[u]) : path.join(root, u);
    if ((!override[u] && !f.startsWith(root)) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': CT[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res); });
  await new Promise(r => srv.listen(port, '127.0.0.1', r)); return srv;
}
export async function browser() {
  const gl = process.env.GL || 'gpu';
  const args = gl === 'swiftshader' ? ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--no-sandbox'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=default', '--no-sandbox'];
  return chromium.launch({ executablePath: process.env.CHROME || undefined, headless: process.env.HEADED ? false : true, args });
}
export async function open(b, url, vp = { width: 1366, height: 768 }) {
  const c = await b.newContext({ viewport: vp }); const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url, { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 });
  await p.waitForTimeout(800); return { p, c, errs };
}
// 被测模型：'v5'（站点自带 V5，body=v5）或 'name=path/to.glb'（替换成 body=v6j 槽位）
export function parseModel(spec) { if (!spec.includes('=')) return { name: spec, body: spec, override: {} }; const [name, f] = spec.split('='); return { name, body: 'v6j', override: { '/model/coach-v6j.glb': f } }; }

// 共用：本地静态服务（端口 8960–8969）+ 一个无头 Chromium
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(`${process.env.PS_NODE_MODULES}/playwright/index.mjs`).href);
const CT = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json', png: 'image/png', txt: 'text/plain' };
export async function serve(root, port = 8960) {
  const srv = http.createServer((req, res) => { let u = decodeURIComponent(req.url.split('?')[0].split('#')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(root, u);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': CT[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
  await new Promise(r => srv.listen(port, '127.0.0.1', r)); return srv;
}
export async function browser() { return chromium.launch({ executablePath: `${process.env.PS_CHROME}`, args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--no-sandbox'] }); }
export async function open(b, url, vp = { width: 1366, height: 768 }, ctx) {
  const c = ctx || await b.newContext({ viewport: vp, acceptDownloads: true }); const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url, { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 });
  await p.waitForTimeout(800); return { p, c, errs };
}

// 共用：本地静态服务（端口 8960–8969）+ 一个无头 Chromium
// Playwright 从本仓库 node_modules 读（npm install）。浏览器默认用 Playwright 自带 Chromium（npx playwright install chromium），
// 也可用环境变量 CHROMIUM_PATH 指定一个 Chromium 可执行文件。
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { chromium } from 'playwright';
const CT = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', bin: 'application/octet-stream', txt: 'text/plain' };
export async function serve(root, port = 8960) {
  root = path.resolve(root);
  const srv = http.createServer((req, res) => { let u = decodeURIComponent(req.url.split('?')[0].split('#')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(root, u);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': CT[f.split('.').pop()] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
  await new Promise(r => srv.listen(port, '127.0.0.1', r)); return srv;
}
// WebGL 走 SwiftShader 软件渲染，无 GPU 的机器/CI 也能跑；截图与像素比对依赖这一点。
export async function browser() { return chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--no-sandbox'] }); }
export async function open(b, url, vp = { width: 1366, height: 768 }, ctx) {
  const c = ctx || await b.newContext({ viewport: vp, acceptDownloads: true }); const p = await c.newPage(); const errs = [];
  p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url, { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 });
  await p.waitForTimeout(800); return { p, c, errs };
}

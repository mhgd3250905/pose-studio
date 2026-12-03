// 复查 T1–T3（悬停提示时序）：node t2.mjs <URL> <等待毫秒>
import { execFileSync } from 'node:child_process'; import { browser } from './harness.mjs';
const [ROOT, WAIT = '400'] = process.argv.slice(2); const b = await browser();
try { for (let run = 1; run <= 2; run++) { const c = await b.newContext({ viewport: { width: 1366, height: 768 } });
  await c.route('**/*', async route => { const u = route.request().url(); try { const body = execFileSync('curl', ['-sS', '--fail', '--max-time', '60', u], { maxBuffer: 64 << 20 }); const ext = u.split('?')[0].split('.').pop(); const ct = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', glb: 'model/gltf-binary', json: 'application/json' }[ext] || (u.split('?')[0].endsWith('/') ? 'text/html; charset=utf-8' : 'application/octet-stream'); await route.fulfill({ status: 200, body, contentType: ct }); } catch (e) { await route.fulfill({ status: 404, body: '' }); } });
  const p = await c.newPage(); await p.goto(ROOT, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(600);
  const pk = await p.evaluate(() => { const S = window.__poseStudio, cam = S.camera, cv = document.querySelector('#stage canvas'), r = cv.getBoundingClientRect(); const a = S.wp('rightThigh'), b = S.wp('rightShin'); const m = a.map((v, i) => (v + b[i]) / 2); const V = S.bones.pelvis.position.constructor; const v = new V(...m).project(cam); const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height; return { x, y, id: S.gpuPick(x, y) }; });
  await p.mouse.move(pk.x, pk.y); await p.waitForTimeout(+WAIT); const tip = await p.evaluate(() => !document.getElementById('hoverTip').hidden && document.getElementById('hoverTip').textContent);
  console.log(`run${run} T1 ${pk.id === 'rightThigh' ? 'PASS' : 'FAIL'} T2(${WAIT}ms) ${tip === '右髋' ? 'PASS' : 'FAIL'} ${tip}`); await c.close(); } }
finally { await b.close(); }

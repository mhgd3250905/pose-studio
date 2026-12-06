// 诊断：默认页加载后 8 s 内 rAF 帧间隔（中位/p90/最大），及 D3 同路径「删除→toast 出现到可点」耗时外的主线程忙碌度
// node fps.mjs <site> <port> <label>
import { serve, browser } from '../../../../../tests/harness.mjs';
const [site, port0, label] = process.argv.slice(2); const port = +port0;
const srv = await serve(site, port); const b = await browser();
try {
  const c = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
  await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 }); await p.waitForTimeout(2000);
  const r = await p.evaluate(() => new Promise(res => { const ts = []; const t0 = performance.now(); const f = t => { ts.push(t); if (t - t0 < 8000) requestAnimationFrame(f); else { const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b); res({ frames: d.length, med: +d[d.length >> 1].toFixed(1), p90: +d[Math.floor(d.length * 0.9)].toFixed(1), max: +d[d.length - 1].toFixed(1) }); } }; requestAnimationFrame(f); }));
  const t1 = Date.now(); await p.evaluate(() => 1); const evalMs = Date.now() - t1;
  console.log(JSON.stringify({ label, load: Number((await p.evaluate(() => performance.now() / 1000)).toFixed(1)), rafMs: r, evalMs, la: (await import('fs')).readFileSync('/proc/loadavg', 'utf8').split(' ')[0] }));
  await c.close();
} finally { await b.close(); srv.close(); }

// 页面加载 JS 堆峰值 + morph 数 + 各模型参数控制台错误：node heapcheck.mjs <site> <port> <label>
// 一个浏览器，顺序打开各 URL；每个 URL 新 context；CDP Performance.getMetrics 每 200 ms 采样 JSHeapUsedSize。
import { serve, browser } from '../../../../../tests/harness.mjs';
const [site, port0, label] = process.argv.slice(2); const port = +port0;
const URLS = ['/', '/?model=v5', '/?model=v3r3', '/?ssol=0'];
const srv = await serve(site, port); const b = await browser();
try {
  for (const u of URLS) {
    const c = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage(); const errs = [];
    p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const cdp = await c.newCDPSession(p); await cdp.send('Performance.enable');
    let peak = 0, stop = false; const samp = (async () => { while (!stop) { try { const { metrics } = await cdp.send('Performance.getMetrics'); const h = metrics.find(m => m.name === 'JSHeapUsedSize')?.value || 0; if (h > peak) peak = h; } catch {} await new Promise(r => setTimeout(r, 200)); } })();
    const t0 = Date.now();
    await p.goto(`http://127.0.0.1:${port}${u}`, { waitUntil: 'load', timeout: 120000 });
    await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 180000 }); const tl = ((Date.now() - t0) / 1000).toFixed(1);
    await p.waitForTimeout(3000); stop = true; await samp;
    const { metrics } = await cdp.send('Performance.getMetrics'); const fin = metrics.find(m => m.name === 'JSHeapUsedSize')?.value || 0;
    const mi = await p.evaluate(() => { const S = window.__poseStudio; let R = S.bones?.pelvis; if (!R) return null; while (R.parent) R = R.parent; const per = []; let tot = 0, inf = 0;
      R.traverse(o => { if (!o.isSkinnedMesh || o.userData.__outline) return; const n = o.geometry.morphAttributes?.position?.length || 0; if (n) { per.push((o.material?.name || o.name) + ':' + n + '/' + (o.morphTargetInfluences?.length ?? '-')); tot += n; inf += o.morphTargetInfluences?.length || 0; } });
      let jf = null; try { jf = window.__jointFix?.info ? JSON.parse(JSON.stringify(window.__jointFix.info)) : null; } catch {}
      return { morphTotal: tot, influencesTotal: inf, per, jointfix: jf ? { version: jf.version, helpers: jf.helpers, corr: jf.corr, corrE: jf.corrE, corrK: jf.corrK } : null }; });
    console.log(JSON.stringify({ label, url: u, loadS: +tl, heapPeakMB: +(peak / 1048576).toFixed(1), heapFinalMB: +(fin / 1048576).toFixed(1), ...mi, errs }));
    await c.close();
  }
} finally { await b.close(); srv.close(); }

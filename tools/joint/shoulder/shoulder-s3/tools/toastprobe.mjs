// D3 toast 时间线（页面内记录，与 Playwright 可操作性检查无关）：node tools/toastprobe.mjs <port> label=site ...
//   D1–D3 同 full.mjs；点「确认删除」用页面内 el.click()（不等 Playwright 稳定检查），页面内 rAF 每帧记：时间、toast.show、按钮中心 elementFromPoint 是否命中按钮；setInterval 100 ms 同记（主线程空闲才跑）
//   报：click 处理同步耗时、show 起点、可命中窗口 [首次命中, 最后命中]、窗口内帧间隔
import { serve, browser } from '../../../../../tests/harness.mjs'; import fs from 'node:fs';
const [port0, ...specs] = process.argv.slice(2); const port = +port0; const b = await browser();
try { for (const sp of specs) { const [label, site] = sp.split('='); const srv = await serve(site, port);
  try { const c = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage();
    await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); await p.waitForTimeout(1500);
    await p.waitForFunction(() => document.querySelector('#libGrid .card img'), null, { timeout: 60000 }).catch(() => { });
    await p.click('#libGrid .card[data-id="seed-kaige-airchair-a-01"]'); await p.waitForTimeout(800);
    await p.hover('#libGrid .card[data-id="seed-kaige-airchair-a-01"]'); await p.click('#libGrid .card[data-id="seed-kaige-airchair-a-01"] .more'); await p.click('.cardmenu button:has-text("复制一份")');
    await p.waitForFunction(() => [...document.querySelectorAll('#libGrid .card .nm')].some(n => n.textContent.endsWith('副本')), null, { timeout: 30000 });
    const dupId = await p.evaluate(() => [...document.querySelectorAll('#libGrid .card')].find(c => c.querySelector('.nm').textContent.endsWith('副本')).dataset.id);
    await p.hover(`#libGrid .card[data-id="${dupId}"]`); await p.click(`#libGrid .card[data-id="${dupId}"] .more`); await p.click('.cardmenu button:has-text("删除")'); await p.waitForSelector('#modalBtns button.danger', { state: 'visible' });
    const r = await p.evaluate(() => new Promise(res => { const L = []; const t = document.getElementById('toast'), btn = t.querySelector('button'); const hit = () => { if (btn.hidden) return 0; const q = btn.getBoundingClientRect(); return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === btn ? 1 : 0; };
      const rec = k => L.push([k, Math.round(performance.now() - t0), t.classList.contains('show') ? 1 : 0, hit()]); let t0 = performance.now(); let done = false;
      const f = () => { rec('f'); if (!done) requestAnimationFrame(f); }; const iv = setInterval(() => rec('i'), 100);
      const d = document.querySelector('#modalBtns button.danger'); t0 = performance.now(); d.click(); const sync = Math.round(performance.now() - t0); requestAnimationFrame(f);
      setTimeout(() => { done = true; clearInterval(iv); res({ sync, L }); }, 12000); }));
    const L = r.L; const sh = L.find(x => x[2]); const hits = L.filter(x => x[3]); const fr = L.filter(x => x[0] === 'f').map(x => x[1]); const dfr = fr.slice(1).map((v, i) => v - fr[i]).sort((a, b) => a - b);
    const res = { label, syncClickMs: r.sync, showAt: sh ? sh[1] : null, hitFirst: hits[0]?.[1] ?? null, hitLast: hits.at(-1)?.[1] ?? null, hitSamples: hits.length, frames: fr.length, frameMed: dfr[dfr.length >> 1], frameMax: dfr.at(-1), firstFrameAt: fr[0] };
    console.log(JSON.stringify(res)); fs.appendFileSync('qa/toastprobe.jsonl', JSON.stringify(res) + '\n'); await c.close();
  } catch (e) { console.log(JSON.stringify({ label, error: String(e).slice(0, 300) })); } finally { srv.close(); } } } finally { await b.close(); }

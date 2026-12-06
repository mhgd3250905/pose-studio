// 帧时与 D3→toast 可点耗时（软件渲染）：node tools/perf.mjs <port> <label=site> ...  每站点：默认页加载、空闲 6 s rAF 帧间隔、prim1 morph 法线槽数、
//   full.mjs 同路径 D1–D3（打开种子→复制→删除→确认），量 点「确认删除」→ #toast button 可见 → 可点（trial click 成功）的毫秒，及该窗口内 rAF 帧间隔
import { serve, browser } from '../../../../../tests/harness.mjs';
const [port0, ...specs] = process.argv.slice(2); const port = +port0; const b = await browser(); const fs = await import('node:fs');
try { for (const sp of specs) { const [label, site] = sp.split('='); const srv = await serve(site, port);
  try { const c = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const t0 = Date.now(); await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 150000 }); await p.waitForFunction(() => window.__poseStudio?.ready, null, { timeout: 200000 }); const loadS = (Date.now() - t0) / 1000; await p.waitForTimeout(1500);
    const raf = ms => p.evaluate(ms => new Promise(res => { const ts = []; const t0 = performance.now(); const f = t => { ts.push(t); if (t - t0 < ms) requestAnimationFrame(f); else { const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b); res({ n: d.length, med: Math.round(d[d.length >> 1]), p90: Math.round(d[Math.floor(d.length * 0.9)]), max: Math.round(d[d.length - 1]) }); } }; requestAnimationFrame(f); }), ms);
    const idle = await raf(6000);
    const morph = await p.evaluate(() => { const o = []; window.__poseStudio.bones.pelvis.parent?.parent && 0; let R0 = window.__poseStudio.bones.pelvis; while (R0.parent) R0 = R0.parent; R0.traverse(m => { if (m.isSkinnedMesh && m.geometry.morphAttributes.position?.length) o.push({ mat: m.material?.name, n: m.geometry.morphAttributes.position.length, nrm: m.geometry.morphAttributes.normal?.length || 0, nz: (m.morphTargetInfluences || []).filter(x => x).length }); }); return o; });
    await p.waitForFunction(() => document.querySelector('#libGrid .card img'), null, { timeout: 60000 }).catch(() => { });
    await p.click('#libGrid .card[data-id="seed-kaige-airchair-a-01"]'); await p.waitForTimeout(800);
    const posed = await raf(4000);
    await p.hover('#libGrid .card[data-id="seed-kaige-airchair-a-01"]'); await p.click('#libGrid .card[data-id="seed-kaige-airchair-a-01"] .more'); await p.click('.cardmenu button:has-text("复制一份")');
    await p.waitForFunction(() => document.querySelectorAll('#libGrid .card').length >= 2 && [...document.querySelectorAll('#libGrid .card .nm')].some(n => n.textContent.endsWith('副本')), null, { timeout: 30000 });
    const dupId = await p.evaluate(() => [...document.querySelectorAll('#libGrid .card')].find(c => c.querySelector('.nm').textContent.endsWith('副本')).dataset.id);
    await p.hover(`#libGrid .card[data-id="${dupId}"]`); await p.click(`#libGrid .card[data-id="${dupId}"] .more`); await p.click('.cardmenu button:has-text("删除")');
    await p.waitForSelector('#modalBtns button.danger', { state: 'visible' });
    const rafP = raf(7000); const tc = Date.now(); await p.click('#modalBtns button.danger'); const tClick = Date.now() - tc;
    await p.waitForSelector('#toast button', { state: 'visible', timeout: 30000 }); const tVis = Date.now() - tc;
    let tOk = null; try { await p.click('#toast button', { trial: true, timeout: 15000 }); tOk = Date.now() - tc; } catch (e) { tOk = 'timeout'; }
    const win = await rafP; const res = { label, loadS, idle, posed, d3: { clickMs: tClick, toastVisibleMs: tVis, clickableMs: tOk, rafDuring: win }, morph, errs: errs.length, la: fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' ') };
    console.log(JSON.stringify(res)); fs.appendFileSync(process.env.OUT || 'qa/perf.jsonl', JSON.stringify(res) + '\n'); await c.close();
  } catch (e) { console.log(JSON.stringify({ label, error: String(e).slice(0, 300) })); fs.appendFileSync(process.env.OUT || 'qa/perf.jsonl', JSON.stringify({ label, error: String(e).slice(0, 300) }) + '\n'); } finally { srv.close(); } } } finally { await b.close(); }

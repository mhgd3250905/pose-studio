// v4r6 冒烟：390×844 选中关节截图、浮层展开截图、横屏展开截图
import fs from 'node:fs';
import { serve, browser } from './harness.mjs';
const [site, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const srv = await serve(site, 8963); const b = await browser();
try {
  for (const [w, h] of [[390, 844], [844, 390]]) {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto('http://127.0.0.1:8963/', { waitUntil: 'load', timeout: 120000 });
    await p.waitForFunction(() => window.__poseStudio?.ready && window.__psMobile?.on, null, { timeout: 180000 });
    await p.waitForTimeout(1500);
    if (await p.isVisible('#modal:not([hidden])')) { await p.click('#modalBtns button.primary'); await p.waitForTimeout(400); }
    await p.screenshot({ path: `${out}/${w}-start.png` });
    await p.evaluate(() => window.__psMobile.select('spineLower')); await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/${w}-sel.png` });
    const info = await p.evaluate(() => { const d = document.getElementById('mBody').getBoundingClientRect(); return { body: [d.top, d.bottom], rows: [...document.querySelectorAll('#mSl .m-sl')].map(r => { const b = r.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }) }; });
    await p.tap('#mJointFab'); await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/${w}-pop.png`, timeout: 60000 });
    console.log(w, JSON.stringify(info), errs);
    await c.close();
  }
} finally { await b.close(); srv.close(); }

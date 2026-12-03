import { serve, browser } from './harness.mjs';
const [site, out, ...vps] = process.argv.slice(2);
const srv = await serve(site, 8964); const b = await browser();
try {
  for (const v of (vps.length ? vps : ['390x844'])) {
    const [w, h] = v.split('x').map(Number);
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto('http://127.0.0.1:8964/', { waitUntil: 'load', timeout: 120000 });
    await p.waitForFunction(() => window.__poseStudio?.ready && window.__psMobile?.on, null, { timeout: 180000 });
    await p.waitForTimeout(1500);
    if (await p.isVisible('#modal:not([hidden])')) { await p.click('#modalBtns button.primary'); await p.waitForTimeout(400); }
    await p.screenshot({ path: `${out}/${v}.png` });
    console.log(v, 'errs', errs, await p.evaluate(() => window.__psMobile.state()));
    await c.close();
  }
} finally { await b.close(); srv.close(); }

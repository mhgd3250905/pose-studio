// jointfab 起步卡住复现：同 jointfab 的手机触屏 context（390×844、hasTouch、isMobile、DPR 2）打开默认页，
// ready 后试 evaluate；卡住时用 CDP Debugger.pause 取调用栈。node hangprobe.mjs <site> <out>
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const [site, out] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const H = await import(pathToFileURL(process.env.HARNESS).href);
const PORT = +(process.env.PORT || 8977); const srv = await H.serve(site, PORT); const b = await H.browser();
const log = (...a) => { const s = new Date().toISOString().slice(11, 19) + ' ' + a.join(' '); console.log(s); fs.appendFileSync(out + '/probe.log', s + '\n'); };
try {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const p = await c.newPage(); p.on('console', m => log('console', m.type(), m.text().slice(0, 300))); p.on('pageerror', e => log('pageerror', e.message));
  const cdp = await c.newCDPSession(p); await cdp.send('Debugger.enable');
  let paused = null; cdp.on('Debugger.paused', e => { paused = e.callFrames.slice(0, 25).map(f => `${f.functionName || '(anon)'} @ ${f.url.split('/').pop()}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1}`); });
  const t0 = Date.now(); await p.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 150000 }); log('loaded', (Date.now() - t0) / 1000);
  await p.waitForFunction(() => window.__poseStudio?.ready && window.__psMobile, null, { timeout: 200000 }); log('ready', (Date.now() - t0) / 1000);
  for (let k = 0; k < 6; k++) {
    const r = await Promise.race([p.evaluate(() => ({ t: performance.now(), sel: window.__poseStudio.mob.selected, modal: !document.getElementById('modal')?.hidden })), new Promise(r => setTimeout(() => r('TIMEOUT'), 8000))]);
    log('eval', k, JSON.stringify(r));
    if (r === 'TIMEOUT') { for (let j=0;j<4;j++){ paused=null; await cdp.send('Debugger.pause').catch(()=>0); await new Promise(r => setTimeout(r, 2500)); log('STACK', JSON.stringify(paused)); await cdp.send('Debugger.resume').catch(()=>0); await new Promise(r=>setTimeout(r,1500)); } break; }
    await new Promise(r => setTimeout(r, 1500));
  }
  try { await cdp.send('Debugger.resume'); } catch (e) { }
  await p.screenshot({ path: out + '/probe.png', timeout: 20000 }).catch(e => log('shot fail', e.message));
} finally { await b.close(); srv.close(); }
